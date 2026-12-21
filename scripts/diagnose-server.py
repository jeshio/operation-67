#!/usr/bin/env python3
"""Read-only operator snapshot, locally on the VPS or over verified SSH. No env/log dumping."""
import argparse
import datetime
import json
import math
import os
from pathlib import Path
import re
import shlex
import shutil
import statistics
import subprocess
import sys
import tempfile

KEYS = set('format type at release runtime rooms transport history ref stage round hostEpoch reason hostSlot wave checkpointAgeMs players slot connected foreground stale reportAgeMs rttMs stepP95Ms frameP95Ms fps links route directRttMs relayRttMs unansweredDirectProbes loopP95Ms loopP99Ms loopMaxMs cpuPercent rssBytes heapUsedBytes uptimeSeconds commit dirty connections bufferedBytes maxBufferedBytes hostRttMs hostStepP95Ms hostFrameP95Ms maxRttMs direct relay ok maxRooms draining version'.split())
KEYS.update('events event cause peerSlot closeCode leaseRemainingMs player capacityBps queuePeakBytes hostQueuePeakBytes frameBps checkpointBps'.split())
KEYS.update('timing beforeDrop timerGapMs frameGapMs workerGapMs workerDeliveryMs snapshotGapMs snapshotAgeMs healthGapMs receiptGapMs replyGapMs rttPeakMs upExcessMs downExcessMs wsQueueBytes loopWindowMaxMs'.split())
KEYS.update('probe httpResult wsResult httpMs wsMs elapsedMs'.split())
ENUMS = {'stage': set('waiting preparing running handoff recovering closed'.split()),
         'event': set('route disconnect leave return recovery handoff host-ready client-drop stall link-check'.split()),
         'httpResult': set('ok failed timeout pending'.split()),
         'wsResult': set('ok failed blocked timeout pending'.split()),
         'cause': set('ready channel send-pressure probe-timeout bandwidth degraded pong-timeout socket-closed'.split()),
         'route': {'relay', 'direct', 'unknown'}, 'type': {'operation67-diagnostics'},
         'reason': set('created host-disconnected host-background no-active-players new-round lease-expired host-stalled no-host candidate-timeout candidate-unavailable better-host other'.split())}


def sanitize(value, key='', depth=0):
    if depth > 12:
        return None
    if isinstance(value, dict):
        return {k: sanitize(v, k, depth + 1) for k, v in value.items() if k in KEYS}
    if isinstance(value, list):
        return [sanitize(v, key, depth + 1) for v in value[:64]]
    if value is None or isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return value if math.isfinite(value) and -1 <= value <= 2**63 else None
    if not isinstance(value, str):
        return None
    if key in ENUMS:
        return value if value in ENUMS[key] else 'unknown'
    if key == 'ref':
        return value if re.fullmatch(r'room-[0-9]{1,12}', value) else 'unknown'
    if key == 'commit':
        return value if value == 'development' or re.fullmatch(r'[a-f0-9]{40}', value) else 'unknown'
    if key == 'at':
        return value if re.fullmatch(r'[0-9TZ:.+\-]{20,35}', value) else None
    return None


def run(args, timeout=25):
    return subprocess.run(args, capture_output=True, timeout=timeout, check=True).stdout


def public_probe():
    fields = '%{http_code}\t%{time_namelookup}\t%{time_appconnect}\t%{time_starttransfer}\t%{time_total}\t%{ssl_verify_result}'
    try:
        value = run(['curl', '--silent', '--show-error', '--compressed', '--connect-timeout', '8', '--max-time', '12',
                     '-o', '/dev/null', '-w', fields, 'https://67.jeshio.ru/health'], timeout=15).decode().split('\t')
        return {'status': int(value[0]), 'dnsMs': float(value[1])*1000, 'tlsMs': float(value[2])*1000,
                'firstByteMs': float(value[3])*1000, 'totalMs': float(value[4])*1000, 'tlsVerified': int(value[5]) == 0}
    except (OSError, ValueError, subprocess.SubprocessError):
        return {'error': 'public_probe_unavailable; TLS verification was not disabled'}


def host_snapshot():
    values = {}
    for line in Path('/proc/meminfo').read_text().splitlines():
        name, raw = line.split(':', 1)
        if name in ['MemTotal', 'MemAvailable', 'SwapTotal', 'SwapFree']:
            values[name + 'Bytes'] = int(raw.split()[0]) * 1024
    disk = shutil.disk_usage('/')
    return {'cpuCount': os.cpu_count(), 'load': list(os.getloadavg()), 'memory': values,
            'diskTotalBytes': disk.total, 'diskFreeBytes': disk.free}


def diagnostic_logs(container):
    logs = []
    with tempfile.TemporaryFile() as output:
        subprocess.run(['docker', 'logs', '--tail', '200', container], stdout=output, stderr=output, timeout=10, check=True)
        output.seek(0, 2); size = output.tell(); output.seek(max(0, size - 1024 * 1024))
        for line in output.read(1024 * 1024).splitlines():
            try:
                value = json.loads(line)
                if value.get('type') == 'operation67-diagnostics' and value.get('format') == 1:
                    logs.append(sanitize(value))
            except (ValueError, AttributeError, TypeError, RecursionError):
                pass
    return logs[-60:]


def collect(container, samples):
    inspected = json.loads(run(['docker', 'inspect', container]))[0]
    state, limits = inspected['State'], inspected['HostConfig']
    runtime = {'running': state['Running'], 'startedAt': state['StartedAt'],
               'restarts': inspected['RestartCount'], 'oomKilled': state['OOMKilled'],
               'cpuLimit': limits.get('NanoCpus', 0) / 1e9,
               'memoryLimitBytes': limits.get('Memory'), 'pidsLimit': limits.get('PidsLimit')}
    if not state['Running']:
        return {'state': 'stopped', 'vps': host_snapshot(), 'container': runtime, 'recentLogs': diagnostic_logs(container)}
    script = r"""
const http=require('node:http'),fs=require('node:fs');
const read=path=>{try{return fs.readFileSync(path,'utf8')}catch{return null}};
const cpu=()=>{const x=read('/sys/fs/cgroup/cpu.stat');return x?Object.fromEntries(x.trim().split('\n').map(l=>{const [k,v]=l.split(/\s+/);return[k,Number(v)]})):null};
(async()=>{
 let detail=null,detailError=null;
 try{detail=await new Promise((resolve,reject)=>{const r=http.get({socketPath:'/tmp/operation67-diagnostics.sock',path:'/snapshot'},res=>{let body='';res.on('data',d=>{body+=d;if(body.length>2*1024*1024)r.destroy(Error('size'))});res.on('end',()=>{try{if(res.statusCode!==200)throw Error('status');resolve(JSON.parse(body))}catch{reject(Error('invalid'))}})});r.on('error',reject);r.setTimeout(1500,()=>r.destroy(Error('timeout')))})}catch{detailError='private_socket_unavailable'}
 await fetch('http://127.0.0.1:5179/api/ping',{signal:AbortSignal.timeout(3000)}).then(r=>r.arrayBuffer());
 const before=cpu(),series=[],started=performance.now();
 for(let i=0;i<SAMPLES;i++){const t=performance.now();const r=await fetch('http://127.0.0.1:5179/api/ping',{signal:AbortSignal.timeout(3000)});await r.arrayBuffer();series.push(performance.now()-t);await new Promise(x=>setTimeout(x,500))}
 const h=await fetch('http://127.0.0.1:5179/health',{signal:AbortSignal.timeout(3000)}).then(r=>r.json());
 const rows=await fetch('http://127.0.0.1:5179/api/rooms',{signal:AbortSignal.timeout(3000)}).then(r=>r.json());
 console.log(JSON.stringify({detail,detailError,series,sampleDurationMs:performance.now()-started,cpuBefore:before,cpuAfter:cpu(),
  health:{ok:h.ok,rooms:h.rooms,maxRooms:h.maxRooms,release:h.release,draining:h.draining},
  publicRooms:Array.isArray(rows)?rows.slice(0,64).map(r=>({players:r.players,wave:r.wave,hostRttMs:r.hostRtt})):[]}))
})().catch(()=>process.exitCode=1);
""".replace('SAMPLES', str(samples))
    payload = json.loads(run(['docker', 'exec', container, 'node', '-e', script], timeout=50))
    series = sorted(n for n in payload['series'] if isinstance(n, (int, float)) and math.isfinite(n))
    logs = diagnostic_logs(container)
    private = sanitize(payload['detail'])
    valid_private = isinstance(private, dict) and private.get('format') == 1 and all(isinstance(private.get(k), dict) for k in ['runtime', 'transport']) and all(isinstance(private.get(k), list) for k in ['rooms', 'history'])
    cpu_keys = ['usage_usec', 'user_usec', 'system_usec', 'nr_periods', 'nr_throttled', 'throttled_usec']
    def numbers(values):
        return {k: v for k, v in (values or {}).items() if k in cpu_keys and isinstance(v, (int, float)) and math.isfinite(v) and v >= 0}
    def number(value):
        return value if isinstance(value, (int, float)) and math.isfinite(value) and 0 <= value <= 1e12 else None
    return {'state': 'ready' if valid_private else 'partial', 'vps': host_snapshot(), 'container': runtime,
            'health': sanitize(payload['health']), 'pingMs': {'samples': len(series),
                'p50': statistics.median(series), 'p95': series[min(len(series)-1, int(len(series)*.95))], 'max': max(series)},
            'cgroup': {'before': numbers(payload['cpuBefore']), 'after': numbers(payload['cpuAfter']), 'sampleDurationMs': number(payload['sampleDurationMs'])},
            'publicRooms': [{k: number(r.get(k)) for k in ['players', 'wave', 'hostRttMs']} for r in payload['publicRooms']],
            'private': private if valid_private else None, 'privateError': None if valid_private else 'private_socket_unavailable_or_invalid', 'recentLogs': logs[-60:]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--ssh', help='Existing SSH destination, e.g. root@82.146.39.112')
    parser.add_argument('--identity'); parser.add_argument('--known-hosts')
    parser.add_argument('--local', action='store_true')
    parser.add_argument('--container', default='operation67-game')
    parser.add_argument('--samples', type=int, default=8)
    parser.add_argument('--out', help='New private JSON file; existing files are never overwritten')
    args = parser.parse_args()
    if not re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}', args.container) or not 1 <= args.samples <= 30:
        parser.error('Invalid container name or samples bound')
    os.umask(0o077)
    if args.ssh:
        if not re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9@.:-]{0,150}', args.ssh):
            parser.error('Invalid SSH destination')
        command = ['ssh', '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'ConnectTimeout=10']
        if args.identity: command += ['-o', 'IdentitiesOnly=yes', '-i', args.identity]
        if args.known_hosts: command += ['-o', 'UserKnownHostsFile=' + args.known_hosts]
        command += [args.ssh, shlex.join(['python3', '-', '--local', '--container', args.container, '--samples', str(args.samples)])]
        result = subprocess.run(command, input=Path(__file__).read_bytes(), capture_output=True, timeout=75)
        if result.returncode:
            raise RuntimeError('Remote read-only diagnosis failed; no raw output printed')
        receipt = json.loads(result.stdout)
        receipt['publicFromOperator'] = public_probe()
    elif args.local:
        receipt = {'format': 1, 'collectedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(), **collect(args.container, args.samples)}
    else:
        parser.error('Choose --ssh or --local; this command never starts/stops/deploys containers')
    text = json.dumps(receipt, indent=2) + '\n'
    if args.out:
        with open(args.out, 'x', encoding='utf8') as target: target.write(text)
        print(json.dumps({'saved': args.out, 'state': receipt['state']}))
    else:
        print(text, end='')


if __name__ == '__main__':
    try: main()
    except (RuntimeError, subprocess.SubprocessError, OSError, ValueError):
        print('{"state":"error","reason":"diagnosis_incomplete; no raw logs or secrets printed"}', file=sys.stderr)
        raise SystemExit(2)
