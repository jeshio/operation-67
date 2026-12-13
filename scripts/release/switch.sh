#!/bin/bash
# Sent over the operator's SSH session. No daemon, runner credentials or server installation.
set -euo pipefail
cd /opt/operation-67
expected=$1
checksum=$2
incoming=$3
old=$4
[[ $expected =~ ^[a-f0-9]{40}$ && $checksum =~ ^[a-f0-9]{64}$ && $old =~ ^[a-f0-9]{40}$ ]]
[[ $incoming =~ ^incoming-$expected\.[a-zA-Z0-9]{8}$ ]]
artifact=artifacts/$expected
rel=releases/$expected
exec 8>>operator/release.lock
flock -n 8
checkhash(){ printf '%s  %s\n' "$1" "$2" | sha256sum --status -c -; }
checkhash 6cac83c2bc888a3645a5d2791cc0f845cdcb10384a7234b1a512b5cb31643699 operator/archive.py
test "$(stat -c '%U:%G %a' operator/archive.py)" = 'root:root 644'
overlay=08c15f2526a9de8a01a062785000e2181eeb76b9c3bca2dbc620a31900ed5700
checkhash "$overlay" compose.override.yaml
prior=$(docker inspect --format '{{.Image}}' operation67-game)
[[ $prior =~ ^sha256:[0-9a-f]{64}$ ]]
test "$(docker compose config --images)" = "$prior"
test "$(docker inspect --format '{{.State.Health.Status}}' operation67-game)" = healthy
test "$(df -Pk . | awk 'END{print $4}')" -gt 1400000
umask 022
checkhash "$checksum" "artifacts/$incoming"
mkdir -p "$artifact"
archive=$artifact/roma67-vps.tar.gz
if [[ -f $archive ]]; then
  checkhash "$checksum" "$archive"
  unlink "artifacts/$incoming"
else
  mv "artifacts/$incoming" "$archive"
  printf '%s  roma67-vps.tar.gz\n' "$checksum" > "$archive.sha256"
fi

base=http://172.31.67.3:5179
origin=https://67.jeshio.ru
checkgame(){
  python3 -I - "$1" "$2" "$base" "$origin" <<'PY'
import urllib.request as req,json,sys,hashlib,pathlib
from urllib.error import HTTPError
sha,phase,local,public=sys.argv[1:]
def check(test,reason):
 if not test:raise SystemExit(reason)
def read(url,status=200):
 request=req.Request(url,headers={'X-67-Account':'1'} if url==public+'/api/account' else {})
 try: reply=req.urlopen(request,timeout=6)
 except HTTPError as exc:reply=exc
 with reply:
  check(reply.getcode()==status and reply.geturl()==url,'Unexpected HTTP response '+str(reply.getcode())+' '+url)
  return reply.read(16777216),reply.headers
def info(base,endpoint,status=200):
 d=json.loads(read(base+'/'+endpoint,status)[0])
 check(d.get("release",{}).get('commit')==sha and d['release'].get("dirty") is False,"Release mismatch")
 check(d.get('ok') is (status==200),"Wrong readiness")
 return d
def health(base,draining):
 h=info(base,'health')
 check(h.get('draining') is draining and h['maxRooms']==64 and h.get('version')==manifest['protocol'],'Unexpected health')
 print(base,'rooms',h['rooms'],'draining',draining,'commit',sha,flush=True)
 if phase in ('before','drained'):check(h['rooms']==0,'There are active game rooms')
manifest=json.loads((pathlib.Path('releases')/sha/'runtime/release.json').read_text())
check(manifest['commit']==sha and manifest['dirty'] is False,'Invalid release manifest')
if phase=='drained':
 health(local,True)
 info(local,'ready',503)
else:
 for b in (local,public):
  health(b,False)
  info(b,'ready')
 if phase in ('after','rollback'):
  root=pathlib.Path('releases')/sha/'runtime'/'dist'
  for path in [root/'index.html',*sorted((root/'assets').glob('*.js')),*sorted((root/'assets').glob('*.css'))]:
   suffix='/' if path.name=='index.html' else '/'+path.relative_to(root).as_posix()
   data,headers=read(public+suffix)
   check(hashlib.sha256(data).digest()==hashlib.sha256(path.read_bytes()).digest(),'Public client mismatch')
   if suffix=='/':
    check("script-src 'self'" in headers.get('Content-Security-Policy','') and headers.get('X-Content-Type-Options')=='nosniff','Unexpected security headers')
  profile=json.loads(read(public+'/api/account')[0])
  check(bool(profile.get('providers')),'No account providers')
  for path in ['/api/qa','/matchmake/join/battle','/qa-interface.html']:
   read(public+path,404)
  print('Verified public client, headers, blocked QA and matchmaking routes',flush=True)
PY
}

# Only root-owned operator code validates the archive. No program from the payload runs here.
test "$(python3 -I operator/archive.py verify "releases/$old/runtime")" = "$old"
checkgame "$old" rollback
if [[ $expected == "$old" ]]; then echo 'Already deployed'; exit 0; fi
checkgame "$old" before
stage=$(mktemp -d "releases/staging-$expected.XXXXXXXX")
mkdir "$stage/runtime"
test "$(python3 -I operator/archive.py extract "$archive" "$checksum" "$stage/runtime")" = "$expected"
if [[ -d $rel ]]; then
  # A retry after a busy room or a rollback must match the verified bytes.
  test "$(python3 -I operator/archive.py verify "$rel/runtime")" = "$expected"
  cmp "$stage/runtime/integrity.json" "$rel/runtime/integrity.json"
  python3 -I -c 'import shutil,sys; shutil.rmtree(sys.argv[1])' "$stage"
else
  mv "$stage" "$rel"
fi
cat > "$artifact/Dockerfile.runtime" <<'DOCKERFILE'
# DOCKERFILE_RUNTIME
DOCKERFILE
checkhash 00d28c89a3a9ab4df916dfad83555810274dc3a84e1843faf359c448ae8c0c76 "$artifact/Dockerfile.runtime"
docker build --pull=false --network=none --iidfile "$artifact/image.id" -f "$artifact/Dockerfile.runtime" \
  -t "operation67-game:$expected" "$rel" </dev/null
img=$(cat "$artifact/image.id")
[[ $img =~ ^sha256:[0-9a-f]{64}$ && $img != "$prior" ]]
test "$(docker image inspect -f '{{.Id}} {{.Config.User}} {{.Os}} {{.Architecture}}' "$img")" = "$img 1000:1000 linux amd64"
printf '%s\n' "$prior" > "$artifact/previous-image.id"
cp -p compose.yaml "$artifact/previous-compose.yaml"
sed "s|^    image: $prior$|    image: $img|" compose.yaml > "$artifact/next-compose.yaml"
test "$(docker compose -f "$PWD/$artifact/next-compose.yaml" -f "$PWD/compose.override.yaml" \
  --project-directory "$PWD" config --images)" = "$img"

setcompose(){
  local tmp
  tmp=$(mktemp ./compose.release.XXXXXXXX)
  install -m 0644 "$1" "$tmp" && mv -f "$tmp" compose.yaml
}
upgame(){
  docker compose up -d --force-recreate --no-deps --pull never --wait --wait-timeout 80 game </dev/null
}
restore(){
  local status=$?
  trap - EXIT INT TERM HUP
  set +e
  case "$phase" in
    switching)
      echo 'Verification failed. Restoring previous game version.' >&2
      setcompose "$artifact/previous-compose.yaml" && upgame &&
        test "$(docker inspect --format '{{.Image}}' operation67-game)" = "$prior" &&
        checkgame "$old" rollback && echo 'Previous release verified' || echo 'ROLLBACK NEEDS ATTENTION' >&2
      ;;
    draining)
      docker kill --signal=HUP operation67-game >/dev/null && sleep 0.4 &&
        checkgame "$old" cancelled && echo 'Drain cancelled' || echo 'DRAIN CANCELLATION NEEDS ATTENTION' >&2
      ;;
  esac
  exit "$status"
}
# Recheck after image preparation. Admit no new players between the final check and restart.
cmp compose.yaml "$artifact/previous-compose.yaml"
checkhash "$overlay" compose.override.yaml
test "$(docker inspect --format '{{.Image}}' operation67-game)" = "$prior"
checkgame "$old" before
phase=draining
trap restore EXIT
trap 'exit 1' INT TERM HUP
docker kill --signal=USR2 operation67-game >/dev/null
sleep 0.5
checkgame "$old" drained
phase=switching
setcompose "$artifact/next-compose.yaml"
upgame
test "$(docker inspect --format '{{.Image}} {{.Config.User}} {{.State.Health.Status}}' operation67-game)" = "$img 1000:1000 healthy"
checkhash "$overlay" compose.override.yaml
checkgame "$expected" after
trap - EXIT INT TERM HUP
echo 'Deployment verified'
