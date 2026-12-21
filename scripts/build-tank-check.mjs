// Local diagnostics only. Bundle the rendering fixture without the game entry,
// credentials, a web server, or an endpoint in the production application.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { relative } from 'node:path';

const before=process.argv.includes('--before');
const ref='c62b734e1b7e06c108996f06be6d9533a2e68763';
const label=before?'before':'after';
const original={name:'previous-tanks',setup(builder){
  // Only source modules imported by this fixture, from the pinned revision.
  builder.onLoad({filter:/\/src\/.*\.ts$/},({path})=>{
    const name=relative(process.cwd(),path);
    if(!/^src\/[a-zA-Z0-9_/-]+\.ts$/.test(name))return;
    const contents=execFileSync('git',['show',ref+':'+name],{encoding:'utf8'});
    return {contents,loader:'ts'};
  });
}};
const output=await build({
  entryPoints:['scripts/tank-device.mjs'],bundle:true,write:false,minify:true,platform:'browser',
  target:'es2022',format:'iife',plugins:before?[original]:[],
  define:{'import.meta.env.DEV':'false','import.meta.env.PROD':'false'},
});
const dir='test-artifacts/tank-device';
await mkdir(dir,{recursive:true});
const file=dir+'/'+label+'.html';
const title=before?'Исходная версия':'Танки с LOD';
const html=`<!doctype html><html lang="ru"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:">
<title>Операция 67 · ${title}</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#dbf0ff;color:#f1f9ff;font:15px system-ui}
main{position:fixed;inset:0}canvas{display:block}
section{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:min(414px,94vw);max-height:91vh;overflow:auto;background:#102e41f7;border-radius:22px;padding:22px}
h1{font-size:24px;margin:5px 0 10px}p{line-height:1.45;color:#c2dfef}
b{color:#ffd574;letter-spacing:1px;font-size:12px}
button,a{display:block;border:0;border-radius:12px;background:#ffc154;color:#102e41;width:100%;padding:12px;font:700 16px system-ui;margin-top:9px;text-align:center;text-decoration:none}
button+button,a{background:#a5edf5}
output{position:fixed;top:max(8px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);padding:7px 12px;background:#102e41df;border-radius:10px;font:600 13px system-ui;white-space:nowrap}
#end{position:fixed;width:auto;right:max(10px,env(safe-area-inset-right));bottom:max(10px,env(safe-area-inset-bottom));padding:8px 16px}
pre{font:13px/1.5 ui-monospace,monospace;white-space:pre-wrap}
[hidden]{display:none}
</style>
<main></main><output hidden></output><button id="end" hidden>Стоп</button>
<section><b>ОПЕРАЦИЯ 67 · 4 + 12</b><h1>${title}</h1>
<p>Две камеры по очереди. Для сравнения проведите оба замера на одном устройстве, в одинаковой ориентации и при одинаковой яркости. Не сворачивайте экран во время теста.</p>
<button data-duration="60">Быстрый замер · 1 мин</button>
<button data-duration="1200">Долгий замер · 20 мин</button>
<pre></pre><a hidden download="tank-${label}.json">Сохранить результат</a>
</section>
<script>${output.outputFiles[0].text.replace(/<\/script/gi,'<\\/script')}</script></html>`;
await writeFile(file,html);
console.log(file);
