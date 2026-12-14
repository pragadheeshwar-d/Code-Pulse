import http from 'node:http';
import crypto from 'node:crypto';
import { URL } from 'node:url';
import { RaftConsensusEngine, ConsensusError } from './consensus.js';
import { MemoryStorage } from './storage.js';
import type { NodeConfig, PeerConfig, WriteMemoryRequest } from './types.js';

export interface MemoryNodeInstance {
  server: http.Server;
  engine: RaftConsensusEngine;
  storage: MemoryStorage;
  start: () => Promise<number>;
  stop: () => Promise<void>;
}

function constantTimeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function readJsonBody(req: http.IncomingMessage, maxBytes: number): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new ConsensusError(413, 'PAYLOAD_TOO_LARGE', 'Request body exceeds limit'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new ConsensusError(400, 'INVALID_JSON', 'Malformed JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res: http.ServerResponse, status: number, data: unknown): void {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(body),
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

export function createMemoryNodeServer(config: NodeConfig): MemoryNodeInstance {
  const storage = new MemoryStorage(config.dbPath);
  const engine = new RaftConsensusEngine(config, storage);
  const rateBuckets = new Map<string, { count: number; resetAt: number }>();
  const rateLimitMax = config.rateLimitMax ?? 120;
  const rateLimitWindowMs = config.rateLimitWindowMs ?? 60_000;

  function checkRateLimit(key: string): boolean {
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || now >= bucket.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + rateLimitWindowMs });
      return true;
    }
    bucket.count++;
    return bucket.count <= rateLimitMax;
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
      const pathname = url.pathname;
      const method = req.method ?? 'GET';

      // Public health check
      if (method === 'GET' && pathname === '/health') {
        const status = engine.getClusterStatus();
        return sendJson(res, 200, {
          ok: true,
          online: status.online,
          ready: status.ready,
          node_id: status.node_id,
          role: status.role,
          term: status.term,
          leader_id: status.leader_id,
          quorum_available: status.quorum_available,
          sync_state: status.sync_state,
          sync_progress_pct: status.sync_progress_pct,
          commit_index: status.commit_index,
          last_log_index: status.last_log_index,
          pending_sync_entries: status.pending_sync_entries,
          last_sync_at: status.last_sync_at,
          sync_retry_count: status.sync_retry_count,
          last_sync_error: status.last_sync_error,
        });
      }

      // Internal Raft endpoints (require x-cluster-secret)
      if (pathname.startsWith('/internal/')) {
        const secret = String(req.headers['x-cluster-secret'] ?? '');
        if (!constantTimeEqual(secret, config.clusterSecret)) {
          return sendJson(res, 401, { error: 'Unauthorized cluster secret' });
        }
        const body = (await readJsonBody(req, config.maxBodyBytes)) as Record<string, unknown>;
        if (method === 'POST' && pathname === '/internal/request-vote') {
          return sendJson(res, 200, engine.handleRequestVote(body as Parameters<typeof engine.handleRequestVote>[0]));
        }
        if (method === 'POST' && pathname === '/internal/append-entries') {
          return sendJson(
            res,
            200,
            engine.handleAppendEntries(body as Parameters<typeof engine.handleAppendEntries>[0])
          );
        }
        if (method === 'POST' && pathname === '/internal/sync-request') {
          const afterIndex = Number(body.afterIndex ?? 0);
          const entries = storage.getLogEntriesAfter(afterIndex, 500);
          return sendJson(res, 200, {
            entries,
            commitIndex: storage.getRaftState().commit_index,
          });
        }
        return sendJson(res, 404, { error: 'Not found' });
      }

      // Public API endpoints (require x-api-key)
      const apiKey = String(req.headers['x-api-key'] ?? '');
      if (!constantTimeEqual(apiKey, config.apiKey)) {
        return sendJson(res, 401, { error: 'Unauthorized API key' });
      }

      const clientIp = req.socket.remoteAddress ?? 'unknown';
      if (!checkRateLimit(`${clientIp}:${apiKey}`)) {
        return sendJson(res, 429, { error: 'Rate limit exceeded', code: 'RATE_LIMIT_EXCEEDED' });
      }

      if (method === 'GET' && pathname === '/monitor') {
        const status = engine.getClusterStatus();
        const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>InstaBox Memory Monitor - ${status.node_id}</title></head><body><h1>InstaBox Memory Monitor (${status.node_id})</h1><p>Role: ${status.role} | Term: ${status.term} | Leader: ${status.leader_id ?? 'None'} | Quorum: ${status.reachable_nodes}/${status.total_nodes}</p><p>Online: ${status.online} | Ready: ${status.ready} | Sync: ${status.sync_state} (${status.sync_progress_pct}%) | Pending: ${status.pending_sync_entries} | Retries: ${status.sync_retry_count} | Last Sync: ${status.last_sync_at ?? 'Never'}</p></body></html>`;
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
        return;
      }

      if (method === 'GET' && pathname === '/cluster/status') {
        return sendJson(res, 200, engine.getClusterStatus());
      }

      if (method === 'POST' && pathname === '/cluster/sync') {
        const result = await engine.triggerSync();
        return sendJson(res, 200, { ok: true, ...result });
      }

      if (method === 'POST' && pathname === '/memory/write') {
        const body = (await readJsonBody(req, config.maxBodyBytes)) as WriteMemoryRequest;
        const record = await engine.writeMemory(body);
        return sendJson(res, 200, { ok: true, record });
      }

      if (method === 'GET' && pathname === '/memory/read') {
        const start = Date.now();
        const allowStale = url.searchParams.get('allowStale') === 'true';
        if (!engine.quorumAvailable && !allowStale) {
          return sendJson(res, 503, {
            error: 'Quorum unavailable for linearizable read; pass allowStale=true for safe local read',
            code: 'QUORUM_UNAVAILABLE',
          });
        }
        const recordId = url.searchParams.get('record_id');
        if (recordId) {
          const record = storage.getRecord(recordId);
          engine.recordReadLatency(Date.now() - start);
          if (!record) return sendJson(res, 404, { error: 'Record not found' });
          return sendJson(res, 200, { ok: true, record, stale: !engine.quorumAvailable });
        }
        const result = storage.readRecords({
          user_id: url.searchParams.get('user_id') ?? undefined,
          session_id: url.searchParams.get('session_id') ?? undefined,
          namespace: url.searchParams.get('namespace') ?? undefined,
          include_deleted: url.searchParams.get('include_deleted') === 'true',
          limit: url.searchParams.has('limit') ? Number(url.searchParams.get('limit')) : undefined,
          offset: url.searchParams.has('offset') ? Number(url.searchParams.get('offset')) : undefined,
        });
        engine.recordReadLatency(Date.now() - start);
        return sendJson(res, 200, { ok: true, ...result, stale: !engine.quorumAvailable });
      }

      if (method === 'GET' && pathname === '/memory/search') {
        const start = Date.now();
        const query = url.searchParams.get('q') ?? '';
        const result = storage.searchRecords({
          query,
          user_id: url.searchParams.get('user_id') ?? undefined,
          session_id: url.searchParams.get('session_id') ?? undefined,
          limit: url.searchParams.has('limit') ? Number(url.searchParams.get('limit')) : undefined,
          offset: url.searchParams.has('offset') ? Number(url.searchParams.get('offset')) : undefined,
        });
        engine.recordReadLatency(Date.now() - start);
        return sendJson(res, 200, { ok: true, ...result });
      }

      if (method === 'GET' && pathname === '/memory/history') {
        const recordId = url.searchParams.get('record_id');
        if (!recordId) return sendJson(res, 400, { error: 'record_id is required' });
        const history = storage.getHistory(recordId);
        return sendJson(res, 200, { ok: true, record_id: recordId, history });
      }

      return sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      if (err instanceof ConsensusError) {
        return sendJson(res, err.statusCode, { error: err.message, code: err.code });
      }
      const message = err instanceof Error ? err.message : 'Internal server error';
      return sendJson(res, 500, { error: message });
    }
  });

  return {
    server,
    engine,
    storage,
    start: () =>
      new Promise<number>((resolve) => {
        server.listen(config.port, config.host, () => {
          engine.start();
          const addr = server.address();
          resolve(typeof addr === 'object' && addr ? addr.port : config.port);
        });
      }),
    stop: () =>
      new Promise<void>((resolve) => {
        engine.stop();
        if (!server.listening) {
          try {
            storage.close();
          } catch {
            // already closed
          }
          return resolve();
        }
        server.closeAllConnections?.();
        server.close(() => {
          try {
            storage.close();
          } catch {
            // already closed
          }
          resolve();
        });
      }),
  };
}

// CLI entrypoint
if (process.argv[1]?.endsWith('server.js') || process.argv[1]?.endsWith('server.ts')) {
  const peersRaw = process.env.MEMORY_PEERS ?? '';
  const peers: PeerConfig[] = peersRaw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((pair) => {
      const [id, ...rest] = pair.split('=');
      return { id, url: rest.join('=') };
    });

  const isDev = process.env.NODE_ENV === 'development';
  const apiKey = process.env.MEMORY_API_KEY ?? (isDev ? 'dev-memory-api-key' : '');
  const clusterSecret = process.env.CLUSTER_SECRET ?? (isDev ? 'dev-cluster-secret' : '');
  if (!apiKey || !clusterSecret) {
    console.error('FATAL: MEMORY_API_KEY and CLUSTER_SECRET must be set when NODE_ENV !== development');
    process.exit(1);
  }

  const config: NodeConfig = {
    nodeId: process.env.MEMORY_NODE_ID ?? 'node-a',
    port: Number(process.env.MEMORY_PORT ?? 5101),
    host: process.env.MEMORY_HOST ?? '127.0.0.1',
    dbPath: process.env.MEMORY_DB_PATH ?? './data/memory-node.sqlite',
    peers,
    apiKey,
    clusterSecret,
    heartbeatIntervalMs: Number(process.env.HEARTBEAT_INTERVAL_MS ?? 250),
    electionTimeoutMinMs: Number(process.env.ELECTION_TIMEOUT_MIN_MS ?? 600),
    electionTimeoutMaxMs: Number(process.env.ELECTION_TIMEOUT_MAX_MS ?? 1100),
    maxBodyBytes: Number(process.env.MAX_BODY_BYTES ?? 1024 * 1024),
  };

  const instance = createMemoryNodeServer(config);
  void instance.start().then((port) => {
    console.log(`[memory-node:${config.nodeId}] listening on http://${config.host}:${port}`);
  });
}
