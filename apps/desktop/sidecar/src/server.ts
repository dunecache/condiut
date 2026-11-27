import { createConduitCore } from '@conduit/api';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EMBEDDED_MIGRATIONS } from './migrations.generated.js';
import type { AddressInfo } from 'node:net';
import { createHandler, redactSecrets, serializeApiError, toApiError } from './handlers.js';
import {
  ApiError,
  type CallRequest,
  type ConduitApiLike,
  type ConduitEventEnvelope,
} from './types.js';

const VERSION = '0.1.0';
const MAX_BODY_BYTES = 1_000_000;
const STOP = Symbol('stop');

/** Injection-friendly options; `createCore` lets tests boot without a real core. */
export interface SidecarOptions {
  dataDir: string;
  createCore?: (opts: { dataDir: string }) => ConduitApiLike | Promise<ConduitApiLike>;
  logger?: (line: string) => void;
}

/** Live handle returned once the loopback server is listening. */
export interface SidecarHandle {
  port: number;
  close(): Promise<void>;
}

/** Write the bundled migrations to a temp folder so the packaged core needs no external files. */
function materializeMigrations(): string {
  const root = mkdtempSync(join(tmpdir(), 'conduit-migrations-'));
  for (const migration of EMBEDDED_MIGRATIONS) {
    const folder = join(root, migration.name);
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'migration.sql'), migration.sql, 'utf8');
  }
  return root;
}

function defaultCreateCore(opts: { dataDir: string }): ConduitApiLike {
  return createConduitCore({
    dataDir: opts.dataDir,
    migrationsDir: materializeMigrations(),
  }) as unknown as ConduitApiLike;
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  if (res.writableEnded || res.destroyed || res.headersSent) return;
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Buffer);
    size += buffer.byteLength;
    if (size > MAX_BODY_BYTES) throw new ApiError('validation', 'request body too large');
    chunks.push(buffer);
  }
  if (size === 0) throw new ApiError('validation', 'empty request body');
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
  } catch {
    throw new ApiError('validation', 'body is not valid JSON');
  }
}

function parseCallRequest(body: unknown): CallRequest {
  if (!isRecord(body)) throw new ApiError('validation', '/call body must be an object');
  if (typeof body.service !== 'string' || typeof body.method !== 'string') {
    throw new ApiError('validation', '/call requires service and method strings');
  }
  return {
    id: typeof body.id === 'string' && body.id.length > 0 ? body.id : undefined,
    service: body.service,
    method: body.method,
    args: body.args,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Boot the loopback HTTP/SSE bridge. The ready line is printed by main.ts, never here.
 */
export async function startSidecar(options: SidecarOptions): Promise<SidecarHandle> {
  const api = await (options.createCore ?? defaultCreateCore)({ dataDir: options.dataDir });
  const log = options.logger ?? (() => undefined);
  const handleCall = createHandler(api);
  const clients = new Set<ServerResponse>();
  let stopped = false;
  let iterator: AsyncIterator<ConduitEventEnvelope> | undefined;
  let resolveStop: () => void = () => undefined;
  const stopPromise = new Promise<typeof STOP>((resolve) => {
    resolveStop = () => resolve(STOP);
  });

  function broadcast(envelope: ConduitEventEnvelope): void {
    const line = `data: ${redactSecrets(JSON.stringify(envelope))}\n\n`;
    for (const res of clients) {
      if (res.writableEnded || res.destroyed) {
        clients.delete(res);
        continue;
      }
      try {
        res.write(line);
      } catch {
        clients.delete(res);
      }
    }
  }

  // Core exposes one event generator, so a single pump fans out to all SSE clients.
  async function pump(): Promise<void> {
    let it: AsyncIterator<ConduitEventEnvelope> | undefined;
    try {
      it = api.events[Symbol.asyncIterator]();
      iterator = it;
      while (!stopped) {
        const pending = it.next();
        pending.catch(() => undefined); // stop may win the race; keep rejection handled
        const result = await Promise.race([pending, stopPromise]);
        if (result === STOP || result.done) return;
        broadcast(result.value);
      }
    } catch (error) {
      if (!stopped) {
        log(
          `event stream failed: ${error instanceof Error ? redactSecrets(error.message) : 'unknown error'}`,
        );
      }
    }
  }

  async function route(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const path = new URL(req.url ?? '/', 'http://127.0.0.1').pathname;

    if (req.method === 'GET' && path === '/health') {
      sendJson(res, 200, { status: 'ok', version: VERSION, dataDir: options.dataDir });
      return;
    }

    if (req.method === 'POST' && path === '/call') {
      let request: CallRequest;
      try {
        request = parseCallRequest(await readJson(req));
      } catch (error) {
        sendJson(res, 400, {
          id: 'invalid',
          ok: false,
          error: serializeApiError(toApiError(error)),
        });
        return;
      }
      sendJson(
        res,
        200,
        await handleCall(request.service, request.method, request.args, request.id),
      );
      return;
    }

    if (req.method === 'POST' && path === '/cancel') {
      let body: unknown;
      try {
        body = await readJson(req);
      } catch (error) {
        sendJson(res, 400, { ok: false, error: serializeApiError(toApiError(error)) });
        return;
      }
      const requestId = isRecord(body) && typeof body.requestId === 'string' ? body.requestId : '';
      if (requestId.length === 0) {
        sendJson(res, 400, {
          ok: false,
          error: serializeApiError(new ApiError('validation', '/cancel requires requestId')),
        });
        return;
      }
      try {
        const chat = api.services.chat;
        const cancel = chat?.cancel;
        if (typeof cancel !== 'function')
          throw new ApiError('not_found', 'chat.cancel unavailable');
        const cancelled = await (cancel as (id: string) => unknown).call(chat, requestId);
        sendJson(res, 200, { ok: cancelled === true });
      } catch (error) {
        sendJson(res, 200, { ok: false, error: serializeApiError(toApiError(error, body)) });
      }
      return;
    }

    if (req.method === 'GET' && path === '/events') {
      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-cache',
        connection: 'keep-alive',
        'x-accel-buffering': 'no',
      });
      res.flushHeaders();
      clients.add(res);
      const detach = () => clients.delete(res);
      res.once('close', detach);
      res.once('error', detach);
      req.once('aborted', detach);
      return;
    }

    sendJson(res, 404, {
      ok: false,
      error: serializeApiError(new ApiError('not_found', 'unknown route')),
    });
  }

  const server: Server = createServer((req, res) => {
    void route(req, res).catch((error: unknown) => {
      sendJson(res, 500, { ok: false, error: serializeApiError(toApiError(error)) });
      log(
        `request failed: ${error instanceof Error ? redactSecrets(error.message) : 'unknown error'}`,
      );
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });
  const address = server.address() as AddressInfo | null;
  const port = address?.port ?? 0;
  void pump();

  let closing: Promise<void> | undefined;
  return {
    port,
    close(): Promise<void> {
      return (closing ??= (async () => {
        stopped = true;
        resolveStop();
        const it = iterator;
        // `pump()` may be parked on a pending `it.next()`; an async generator cannot process
        // `return()` until that read settles. Do not block shutdown on it — `api.close()` below
        // releases the core's event subscribers, which lets the generator unwind on its own.
        if (it?.return) void Promise.resolve(it.return()).catch(() => undefined);
        for (const res of clients) {
          try {
            res.end();
          } catch {
            // A disconnected client needs no cleanup.
          }
        }
        clients.clear();
        await new Promise<void>((resolve, reject) => {
          server.close((error) => (error ? reject(error) : resolve()));
          server.closeAllConnections();
        });
        await api.close();
      })());
    },
  };
}
