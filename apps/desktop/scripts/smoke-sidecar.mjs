#!/usr/bin/env node
/** Boot the bundled sidecar, verify its ready handshake and /health, then shut it down. */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const binary = join(root, 'src-tauri', 'binaries', 'conduit-core');
const dataDir = mkdtempSync(join(tmpdir(), 'conduit-sidecar-smoke-'));
// On this development container /usr/bin/env does not exist (Termux), so invoke the executable
// through the current Node binary. Packaged Linux builds use its shebang directly.
const child = spawn(process.execPath, [binary, '--data-dir', dataDir], {
  stdio: ['ignore', 'pipe', 'pipe'],
});
let output = '';
child.stdout.on('data', (chunk) => (output += String(chunk)));
child.stderr.on('data', (chunk) => (output += String(chunk)));

const deadline = Date.now() + 20_000;
try {
  while (!/CONDUIT_READY \d+/.test(output) && Date.now() < deadline) {
    await new Promise((done) => setTimeout(done, 100));
  }
  const match = /CONDUIT_READY (\d+)/.exec(output);
  if (match === null) throw new Error(`sidecar never became ready:\n${output}`);
  const port = Number(match[1]);
  const base = `http://127.0.0.1:${port}`;
  const health = await (await fetch(`${base}/health`)).json();
  if (health.status !== 'ok') throw new Error(`unexpected health payload: ${JSON.stringify(health)}`);

  async function call(service, method, args) {
    return (await fetch(`${base}/call`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: `${service}.${method}`, service, method, args }),
    })).json();
  }

  const created = await call('sessions', 'create', {
    agentId: 'agent_desktop',
    label: 'Smoke chat',
  });
  if (!created.ok || !String(created.result.id).startsWith('sess_')) {
    throw new Error(`session create failed: ${JSON.stringify(created)}`);
  }
  const listed = await call('sessions', 'list', {});
  if (!listed.ok || listed.result.length !== 1) {
    throw new Error(`session list failed: ${JSON.stringify(listed)}`);
  }
  const secret = 'sk-smoke-secret-1234';
  const stored = await call('secrets', 'put', { secret });
  if (!stored.ok || !String(stored.result.credentialRef).startsWith('cred_')) {
    throw new Error(`secret put failed: ${JSON.stringify(stored)}`);
  }
  if (JSON.stringify(stored).includes(secret)) throw new Error('secret leaked in RPC response');

  const forbidden = await call('approvals', 'execute', { agentId: 'agent_desktop', prompt: 'x' });
  if (forbidden.ok || forbidden.error.code !== 'forbidden') {
    throw new Error(`allowlist failed: ${JSON.stringify(forbidden)}`);
  }
  console.log(`sidecar smoke ok on port ${port} (migrations, sessions, vault, allowlist)`);
} catch (error) {
  console.error(`sidecar smoke failed: ${String(error)}`);
  console.error(`--- child output ---\n${output}\n--------------------`);
  process.exitCode = 1;
} finally {
  child.kill('SIGTERM');
  if (child.exitCode === null && child.signalCode === null) {
    await new Promise((done) => child.once('exit', done));
  }
  rmSync(dataDir, { recursive: true, force: true });
}
