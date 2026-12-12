# Run on macOS with the built-in Milena/Samantha voices and ffmpeg.
import subprocess
import sys
from pathlib import Path
phrases={'lastStand':'Вся надежда на тебя!', 'steel':'Стальная серия!', 'unstoppable':'Не остановить!', 'master':'Хозяин арены!', 'legend':'Легенда сектора шестьдесят семь!', 'six':'Шесть за семь!', 'boss':'Босс! В лом!', 'point':'Точка наша!', 'power':'Six! Seven!'}
radio={'radio-lost':'Рома... Мы же победили! Почему они всё ещё идут?', 'radio-echo':'Рома... А кто тогда едет нам навстречу?'}
radio['radio-whisper']='Рома... Не оборачивайся...'
phrases.update(radio)
for key, phrase in phrases.items():
    if len(sys.argv)>1 and key not in sys.argv[1:]: continue
    raw=Path('/tmp')/f'roma-{key}.aiff'
    if key=='radio-whisper':
        raw=Path('test-artifacts/ui-review/roma-radio-whisper.aiff')
        raw.parent.mkdir(parents=True,exist_ok=True)
    subprocess.run(['say','-v','Samantha' if key=='power' else 'Milena','-r','185','-o',str(raw),phrase],check=True)
    fx='atrim=start=0.03,highpass=f=100,acompressor=threshold=0.1:ratio=3,aecho=0.8:0.7:65:0.18,alimiter=limit=0.8'
    if key in radio:
        fx='aresample=24000,asetrate=18300,aresample=24000,atempo=1.27,highpass=f=310,lowpass=f=2650,volume=3,acrusher=bits=9:mix=0.55,aecho=0.8:0.7:78:0.23,alimiter=limit=0.78'
    if key=='radio-whisper':
        fx='aresample=24000,asetrate=17000,aresample=24000,atempo=1.07,highpass=f=420,lowpass=f=6300,acompressor=threshold=0.024:ratio=5:attack=4:release=65,volume=8.5,aecho=0.9:0.65:51|148|275:0.32|0.19|0.09,alimiter=limit=0.64:level=0'
    subprocess.run(['ffmpeg','-y','-loglevel','error','-i',str(raw),'-af',fx,'-ar','24000','-ac','1',f'public/audio/{key}.wav'],check=True)
    print(key,flush=True)
