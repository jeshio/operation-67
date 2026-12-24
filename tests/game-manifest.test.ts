import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createGameServer } from '../server/index';
import { CONFIG } from '../src/config';

test('home screen launch has a stable URL and the server delivers the manifest and full-size icons', async () => {
  const html = await readFile('index.html','utf8');
  assert.equal(CONFIG.title,'СЕКТОР 67');
  assert.equal(html.match(/<title>([^<]+)<\/title>/)?.[1],CONFIG.title);
  assert.equal(html.match(/name="apple-mobile-web-app-title" content="([^"]+)"/)?.[1],CONFIG.title);
  assert.doesNotMatch(html,/apple-mobile-web-app-status-bar-style[^>]*black-translucent/);
  const manifest = html.match(/rel="manifest" href="([^"]+)"/)?.[1];
  const apple = html.match(/rel="apple-touch-icon"[^>]+href="([^"]+)"/)?.[1];
  assert.ok(manifest && apple);
  const app = createGameServer({root:resolve('public'),origins:[],qa:false});
  await app.listen(0);
  try {
    const base = 'http://127.0.0.1:' + (app.http.address() as {port:number}).port;
    const response = await fetch(base + manifest);
    assert.equal(response.status,200);
    assert.match(response.headers.get('content-type')!,/^application\/manifest\+json/);
    const data = await response.json();
    assert.deepEqual([data.id,data.start_url,data.scope,data.display],['/','/','/','fullscreen']);
    assert.equal(data.name,CONFIG.title);
    assert.equal(data.short_name,CONFIG.title);
    for (const size of [192,512]) {
      assert.ok(data.icons.some(icon => icon.sizes === size+'x'+size && icon.purpose === 'any'));
    }
    const maskable = data.icons.find(icon => icon.purpose === 'maskable' && icon.sizes === '512x512');
    assert.ok(maskable);
    assert.ok(!data.icons.some(icon => icon.purpose === 'any' && icon.src === maskable.src));
    for (const {src,sizes} of [...data.icons,{src:apple,sizes:'180x180'}]) {
      const icon = await fetch(base + src);
      assert.equal(icon.status,200);
      assert.equal(icon.headers.get('content-type'),'image/png');
      const bytes = Buffer.from(await icon.arrayBuffer());
      assert.equal(bytes.toString('ascii',1,4),'PNG');
      assert.equal(`${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`,sizes);
    }
  } finally {
    await app.close();
  }
});
