import { createServer } from 'vite';
import { createGameServer } from '../server/index.ts';
import { NET } from '../src/net/config.ts';

const host = '127.0.0.1';
const client = await createServer({
  envFile: false,
  server: { host, port: 5177, strictPort: true, open: process.argv.includes('--open') },
});
// Reuse a separately started development server without taking ownership of it.
const existing = await fetch('http://127.0.0.1:5179/api/ping', {
  signal: AbortSignal.timeout(1000), redirect: 'error',
}).then(r => r.ok ? r.json() : null).catch(() => null);
const game = existing?.ok && existing.version === NET.version
  ? null : createGameServer({ origins: ['http://127.0.0.1:5177','http://localhost:5177'], qa: false });
try {
  await game?.listen(5179, host);
  await client.listen();
  client.printUrls();
} catch (error) {
  await Promise.allSettled([client.close(),game?.close()]);
  throw error;
}
for (const signal of ['SIGINT','SIGTERM']) process.once(signal, async () => {
  await Promise.all([client.close(),game?.close()]);
});
