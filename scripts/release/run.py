"""Operator command for operation-67. No deploy credentials in CI or on disk here."""
import argparse
import hashlib
import io
import json
from pathlib import Path
import re
import stat
import subprocess as sp
import sys
import tempfile
import time
import urllib.request
import zipfile

REPO = 'jeshio/operation-67'
SSH = ['ssh', '-oBatchMode=yes', '-oStrictHostKeyChecking=yes', '-oConnectTimeout=10',
       'root@82.146.39.112']
ROOT = Path(__file__).resolve().parents[2]
RUNTIME = 'roma67-vps.tar.gz'
SHA = re.compile('[0-9a-f]{40}')
DIGEST = re.compile('[0-9a-f]{64}')


def require(ok, message):
    if not ok:
        raise ValueError(message)


def output(*args, timeout=60):
    return sp.check_output(args, timeout=timeout, cwd=ROOT, text=True).strip()


def git(*args):
    return output('git', *args)


def api(path):
    return json.loads(output('gh', 'api', 'repos/'+REPO+'/'+path))


def revision(value):
    if not SHA.fullmatch(value):
        raise argparse.ArgumentTypeError('Нужен полный SHA коммита.')
    return value


def successful_run(sha, event, branch, timeout=1800):
    deadline = time.monotonic()+timeout
    while time.monotonic() < deadline:
        runs = api('actions/workflows/ci.yml/runs?event='+event+'&head_sha='+sha)['workflow_runs']
        if runs:
            run = runs[0]
            require(run['event']==event and run['head_sha']==sha and run['head_branch']==branch
                    and run['path']=='.github/workflows/ci.yml' and run['head_repository']['full_name']==REPO
                    and run['repository']['full_name']==REPO, 'Неожиданный источник CI.')
            if run['status']=='completed':
                number = int(run['id'])
                require(run['conclusion']=='success', f'CI не прошёл. https://github.com/{REPO}/actions/runs/{number}')
                jobs = api(f'actions/runs/{number}/jobs')['jobs']
                require(any(j['name']=='verify' and j['conclusion']=='success' for j in jobs),
                        'Нет успешной проверки verify.')
                print(f'CI {event} прошёл. https://github.com/{REPO}/actions/runs/{number}', flush=True)
                return number
        time.sleep(8)
    raise TimeoutError('Истекло время ожидания CI.')


def artifact(run, pattern):
    files = api(f'actions/runs/{run}/artifacts')['artifacts']
    matches = [a for a in files if re.fullmatch(pattern, a['name']) and not a['expired']]
    require(len(matches)==1, 'Нужен один действующий артефакт этого запуска.')
    return matches[0]


def download(meta):
    size = meta['size_in_bytes']
    require(0 < size <= 135*1024**2, 'Некорректный размер ZIP.')
    data = sp.check_output(['gh','api',f"repos/{REPO}/actions/artifacts/{int(meta['id'])}/zip"],
                           cwd=ROOT, timeout=180)
    require(len(data)==size and 'sha256:'+hashlib.sha256(data).hexdigest()==meta['digest'],
            'Контрольная сумма ZIP не совпала с GitHub.')
    return zipfile.ZipFile(io.BytesIO(data))


def inspect_report(run, event, sha, base=None):
    pattern = r'security-reports-([0-9a-f]{40})(?:-[0-9a-f]{64})?' if base else 'security-reports-'+sha
    report = artifact(run,pattern)
    if base:
        synthetic = re.fullmatch(pattern,report['name'])[1]
        tested = api('git/commits/'+synthetic)
        require([p['sha'] for p in tested['parents']]==[base,sha] and
                tested['tree']['sha']==git('rev-parse',sha+'^{tree}'), 'PR проверял другое дерево или базу.')
    with download(report) as z:
        def read(name):
            require(z.namelist().count(name)==1 and z.getinfo(name).file_size<4*1024**2,
                    'Отсутствует или повреждён отчёт '+name)
            return json.loads(z.read(name))
        audit = read('dependencies.json')
        require(audit['actions']=='checked' and audit['state'] in ('clean','vulnerable')
                and audit['errors']==[] and audit['lockSha256']==hashlib.sha256((ROOT/'pnpm-lock.yaml').read_bytes()).hexdigest(),
                'Неполная проверка зависимостей или другой lockfile.')
        for item in audit['findings']:
            require(item['severity'] in ('info','low','moderate') and item.get('applicability')!='unknown',
                    'Блокирующее замечание сканера.')
            print(event, item['severity'], item['id'], item['package'], item['version'])
        if base:
            review = read('dependency-review.json')
            require(review['base']==base and review['head']==sha, 'Не совпал диапазон проверки зависимостей.')
            print('Изменений версий зависимостей',len(review['added']))


def unpack_zip(z, dest, checksum):
    require(sorted(z.namelist())==[RUNTIME,RUNTIME+'.sha256'], 'Неожиданный состав ZIP.')
    for entry in z.infolist():
        require(not stat.S_ISLNK(entry.external_attr>>16) and
                0 < entry.file_size <= (128*1024**2 if entry.filename==RUNTIME else 1024),
                'Недопустимый элемент ZIP.')
    data = z.read(RUNTIME)
    require(DIGEST.fullmatch(checksum) and hashlib.sha256(data).hexdigest()==checksum
            and z.read(RUNTIME+'.sha256').decode('ascii').split()==[checksum,RUNTIME],
            'Архив не совпадает с SHA-256 в журнале CI.')
    (dest/RUNTIME).write_bytes(data)


def runtime(sha, dest):
    require(api('commits/main')['sha']==sha, 'В main уже другой коммит.')
    run = successful_run(sha,'push','main')
    inspect_report(run,'main',sha)
    logs = output('gh','run','view',str(run),'--repo',REPO,'--log',timeout=120)
    sums = re.findall(r'roma67-vps\.tar\.gz: \d+ runtime packages; sha256=([a-f0-9]{64}); dirty=false', logs)
    require(len(sums)==1 and f'Artifact checks passed: {sha}; dirty=false' in logs,
            'Нельзя подтвердить SHA-256 архива в журнале CI.')
    with download(artifact(run,'linux-runtime-'+sha)) as z:
        unpack_zip(z,dest,sums[0])
    # On a Mac the host architecture differs. Verify Linux/x64 explicitly after extraction.
    inspect = dest/'inspect'
    inspect.mkdir()
    require(output('python3','-I','scripts/security/archive.py','extract',str(dest/RUNTIME),sums[0],
                   str(inspect),'--allow-local')==sha,'Неверный SHA архива.')
    release = json.loads((inspect/'release.json').read_text())
    require(release['platform']=='linux' and release['arch']=='x64' and release['dirty'] is False
            and release['node']==(ROOT/'.nvmrc').read_text().strip(), 'Нужен чистый Linux x64 runtime.')
    print('Проверен архив',sha,sums[0],flush=True)
    return sums[0]


def check_source():
    require(git('remote','get-url','--push','origin') in
            (f'https://github.com/{REPO}.git',f'git@github.com:{REPO}.git'),'Неожиданный origin.')
    require(output('node','-v')=='v'+(ROOT/'.nvmrc').read_text().strip() and
            'pnpm@'+output('pnpm','-v')==json.loads((ROOT/'package.json').read_text())['packageManager'].split('+')[0],
            'Проверьте версии Node и pnpm.')


def publish(message):
    branch = git('branch','--show-current')
    require(re.fullmatch(r'codex/[\w./-]+',branch),'Для выпуска нужна отдельная ветка codex/.')
    git('fetch','origin','main')
    base = git('rev-parse','origin/main')
    git('merge-base','--is-ancestor',base,'HEAD')
    if message:
        require(not git('diff','--name-only') and not git('ls-files','--others','--exclude-standard'),
                'Сначала проверьте и добавьте в индекс все файлы релиза.')
        sp.run(['node','scripts/fix-ternaries.mjs','--staged'],cwd=ROOT,check=True)
        git('diff','--cached','--check')
        git('commit','-m',message)
    head = git('rev-parse','HEAD')
    require(head!=base and not git('status','--porcelain'),'Нужен чистый коммит с изменениями.')
    sp.run(['node','scripts/fix-ternaries.mjs','--check'],cwd=ROOT,check=True)
    git('diff','--check',base,head)
    print(git('diff','--stat',base,head),flush=True)
    git('push','-u','origin',branch)
    prs = json.loads(output('gh','pr','list','--repo',REPO,'--head',branch,'--base','main','--json','number'))
    if not prs:
        url = output('gh','pr','create','--repo',REPO,'--head',branch,'--base','main','--draft',
                     '--title',git('log','-1','--format=%s'),'--body','Выпуск игры из проверенной ветки '+branch+'.')
        number = int(url.split('/')[-1])
    else:
        require(len(prs)==1,'Ветка связана с несколькими PR.')
        number = prs[0]['number']
    print(f'https://github.com/{REPO}/pull/{number}',flush=True)
    # Local regression overlaps the PR run. No merge on a local failure.
    sp.run(['pnpm','verify'],cwd=ROOT,check=True)
    run = successful_run(head,'pull_request',branch)
    inspect_report(run,'PR',head,base)
    pr = api(f'pulls/{number}')
    require(pr['head']['repo']['full_name']==REPO and pr['head']['sha']==head and pr['base']['sha']==base
            and pr['base']['ref']=='main' and pr['state']=='open' and not git('status','--porcelain')
            and git('rev-parse','HEAD')==head,'PR или локальная ветка изменились.')
    if pr['draft']:
        output('gh','pr','ready',str(number),'--repo',REPO)
    # One explicit owner-initiated merge, with no background auto-merge rule or admin bypass.
    require(api('commits/main')['sha']==base,'Изменилась база PR.')
    output('gh','pr','merge',str(number),'--repo',REPO,'--merge','--match-head-commit',head)
    merged = api(f'pulls/{number}')
    require(merged['merged'],'Слияние не подтверждено.')
    sha = revision(merged['merge_commit_sha'])
    git('fetch','origin','main')
    require(git('show','-s','--format=%P',sha)==base+' '+head and
            git('rev-parse',sha+'^{tree}')==git('rev-parse',head+'^{tree}'),'Изменилось дерево после merge.')
    return sha


def deploy(sha, checksum, archive):
    require(api('commits/main')['sha']==sha and not git('status','--porcelain')
            and git('rev-parse','HEAD^{tree}')==git('rev-parse',sha+'^{tree}'),
            'Локальные файлы или main изменились перед установкой.')
    # Restrict interpolated SSH arguments to validated hex IDs and a generated staging name.
    require(SHA.fullmatch(sha) and DIGEST.fullmatch(checksum),'Недопустимый идентификатор.')
    with urllib.request.urlopen('https://67.jeshio.ru/health',timeout=10) as response:
        require(response.geturl()=='https://67.jeshio.ru/health','Неожиданный адрес игры.')
        health=json.load(response)
    old=revision(health['release']['commit'])
    require(health['ok'] is True and health['release']['dirty'] is False and health['draining'] is False,
            'Неизвестное состояние текущей версии.')
    require(old==sha or health['rooms']==0,'В игре есть комнаты. Повторите --deploy после их завершения.')
    git('merge-base','--is-ancestor',old,sha)
    upload = ('set -eu; cd /opt/operation-67/artifacts; umask 077; '
              f'f=$(mktemp incoming-{sha}.XXXXXXXX); cat > "$f"; '
              f'echo "{checksum}  $f" | sha256sum --status -c -; echo "$f"')
    with archive.open('rb') as data:
        name = sp.check_output([*SSH,upload],stdin=data,text=True,timeout=240).strip()
    require(re.fullmatch('incoming-'+sha+r'\.[a-zA-Z0-9]{8}',name),'Не подтверждена передача архива.')
    require(api('commits/main')['sha']==sha,'В main появился следующий релиз.')
    script = (ROOT/'scripts/release/switch.sh').read_text()
    recipe = (ROOT/'deploy/firstvds/Dockerfile.runtime').read_text()
    require(script.count('# DOCKERFILE_RUNTIME')==1,'Некорректный сценарий переключения.')
    sp.run([*SSH,f'bash -se -- {sha} {checksum} {name} {old}'],check=True,text=True,
           input=script.replace('# DOCKERFILE_RUNTIME',recipe.rstrip()))
    sp.run(['pnpm','smoke','https://67.jeshio.ru',sha],cwd=ROOT,check=True)


def main():
    parser = argparse.ArgumentParser(description='Выпуск «Операции 67»')
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--check',type=revision,metavar='SHA',help='проверить CI и архив main без SSH')
    mode.add_argument('--publish',action='store_true',help='отправить ветку, провести PR, установить релиз')
    mode.add_argument('--deploy',type=revision,metavar='SHA',help='повторить установку уже проверенного main')
    parser.add_argument('--commit',help='для --publish создать коммит только из подготовленного индекса')
    args = parser.parse_args()
    require(not args.commit or args.publish,'--commit применим только вместе с --publish.')
    started = time.monotonic()
    check_source()
    sha = publish(args.commit) if args.publish else args.deploy or args.check
    if args.deploy:
        prs = api('commits/'+sha+'/pulls')
        require(any(pr.get('merged_at') and pr.get('merge_commit_sha')==sha
                    and pr['base']['ref']=='main' and pr['base']['repo']['full_name']==REPO for pr in prs),
                'Повтор доступен только для принятого PR в main.')
    directory = ROOT/'test-artifacts/releases'
    directory.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=directory) as folder:
        dest = Path(folder)
        checksum = runtime(sha,dest)
        if not args.check:
            deploy(sha,checksum,dest/RUNTIME)
    print(f'Готово за {time.monotonic()-started:.1f} с. Версия {sha}.')


if __name__=='__main__':
    try:
        main()
    except (ValueError, KeyError, TimeoutError, sp.SubprocessError, OSError, zipfile.BadZipFile) as exc:
        sys.exit(f'Выпуск остановлен. {exc}')
