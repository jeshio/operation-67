"""Exercise the actual switch and verification logic inside check-release-container.sh."""
import hashlib
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
from pathlib import Path
import shutil
import subprocess
import threading

root = Path('/opt/operation-67')
source = Path('/work')
if not Path('/.dockerenv').exists() or root.exists():
    raise SystemExit('Only for the isolated release fixture.')
old, new = 'a'*40, 'b'*40
first, second = 'sha256:'+'1'*64, 'sha256:'+'2'*64
archive = Path('/tmp/release-new.tar.gz')
digest = hashlib.sha256(archive.read_bytes()).hexdigest()
(root/'artifacts').mkdir(parents=True)
(root/'operator').mkdir()
shutil.copy(source/'scripts/security/archive.py',root/'operator')
shutil.copy(source/'deploy/firstvds/game-accounts.yaml',root/'compose.override.yaml')
shutil.copytree('/tmp/release-old',root/'releases'/old/'runtime')
(root/'compose.yaml').write_text('    image: '+first+'\n')
(root/'live').write_text(first)
(root/'starts').touch()
stub = Path('/tmp/release-bin/docker')
stub.write_text(r"""#!/bin/bash
set -eu
image=$(cat live)
case "$*" in
 'compose config --images') awk '/image:/{print $2}' compose.yaml;;
 'compose -f '*) awk '/image:/{print $2}' "$3";;
 'inspect --format {{.Image}} operation67-game') echo "$image";;
 'inspect --format {{.State.Health.Status}} operation67-game') echo healthy;;
 'inspect --format {{.Image}} {{.Config.User}} {{.State.Health.Status}} operation67-game') echo "$image 1000:1000 healthy";;
 'image inspect '*) echo "$5 1000:1000 linux amd64";;
 'build '*) echo 'sha256:2222222222222222222222222222222222222222222222222222222222222222' > "$5";;
 'kill --signal=USR2 operation67-game') touch draining;;
 'kill --signal=HUP operation67-game') unlink draining;;
 'compose up '*)
   [[ $* == *'--no-deps'* && $* == *' game' ]]
   awk '/image:/{print $2}' compose.yaml > live
   echo start >> starts
   if [[ -f draining ]]; then unlink draining; fi;;
 *) echo "Unexpected container command: $1" >&2; exit 2;;
esac
""")
stub.chmod(0o755)


class Site(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def do_GET(self):
        sha = old if (root/'live').read_text().strip()==first else new
        drained = (root/'draining').exists()
        code = 200
        if self.path in ('/health','/ready'):
            if self.path=='/ready' and drained:
                code = 503
            rooms = int(case=='busy' or (case=='race' and drained))
            body = json.dumps(dict(release=dict(commit=sha,dirty=False),ok=code==200,
                                   draining=drained,rooms=rooms,version=39,maxRooms=64))
        elif self.path=='/':
            body = 'old' if sha==old else 'wrong' if case=='mismatch' else 'new'
        elif self.path=='/api/account':
            code = 200 if self.headers.get('X-67-Account')=='1' else 403
            body = '{"providers":["test"]}'
        else:
            body,code = '',404
        self.send_response(code)
        self.send_header('Content-Security-Policy',"script-src 'self'")
        self.send_header('X-Content-Type-Options','nosniff')
        self.end_headers()
        self.wfile.write(body.encode())


server = HTTPServer(('127.0.0.1',0),Site)
threading.Thread(target=server.serve_forever,daemon=True).start()
url = 'http://127.0.0.1:'+str(server.server_port)
script = (source/'scripts/release/switch.sh').read_text().replace(
    '# DOCKERFILE_RUNTIME',(source/'deploy/firstvds/Dockerfile.runtime').read_text().rstrip()
).replace('http://172.31.67.3:5179',url).replace('https://67.jeshio.ru',url)
for case,starts in [('checksum',0),('busy',0),('race',0),('mismatch',2),('success',3),('repeat',3)]:
    name = 'incoming-'+new+'.12345678'
    shutil.copy(archive,root/'artifacts'/name)
    attempt = subprocess.run(['bash','-se','--',new,'0'*64 if case=='checksum' else digest,
                              name,new if case=='repeat' else old],input=script,capture_output=True,text=True,timeout=40)
    good = case in ('success','repeat')
    if ((attempt.returncode==0)!=good or (root/'draining').exists() or
        len((root/'starts').read_text().splitlines())!=starts or
        (root/'live').read_text().strip()!=(second if good else first) or
        (case=='busy' and 'active game rooms' not in attempt.stderr) or
        (case=='race' and 'Drain cancelled' not in attempt.stdout) or
        (case=='mismatch' and 'Previous release verified' not in attempt.stdout)):
        raise SystemExit(f'Failed fixture {case}\n{attempt.stdout}\n{attempt.stderr}')
    print('PASS: FirstVDS',case)
server.shutdown()
