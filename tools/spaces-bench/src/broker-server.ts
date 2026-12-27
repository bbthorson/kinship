import { once } from 'node:events';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { BROKER_SERVICE_ID, createApp } from '../../../apps/broker/src/app.ts';
import { createHttpDidResolver } from '../../../apps/broker/src/auth/did-resolver.ts';
import { createServiceAuthVerifier, MemoryReplayGuard } from '../../../apps/broker/src/auth/service-auth.ts';
import { MemoryStore } from '../../../apps/broker/src/store.ts';
import type { LocalPlc } from './local-plc.ts';

export interface NotifyEvent {
  space: string;
  token: string;
  updateType: string;
  status: number;
  at: number;
}

export interface BrokerMetrics {
  checkAccessMs: number[];
  checkAccessStatuses: Record<number, number>;
  confirmRegMs: number[];
  confirmRegStatuses: Record<number, number>;
  notifyEvents: NotifyEvent[];
  notifyMs: number[];
  notifyStatuses: Record<number, number>;
  reset(): void;
}

export interface RunningBroker {
  url: string;
  did: string;
  serviceRef: string;
  store: MemoryStore;
  metrics: BrokerMetrics;
  close(): Promise<void>;
}

function readBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function bump(map: Record<number, number>, status: number): void {
  map[status] = (map[status] ?? 0) + 1;
}

export async function startBrokerServer(plc: LocalPlc): Promise<RunningBroker> {
  const store = new MemoryStore();
  const resolver = createHttpDidResolver({ plcUrl: plc.url });
  const replay = new MemoryReplayGuard();

  const metrics: BrokerMetrics = {
    checkAccessMs: [],
    checkAccessStatuses: {},
    confirmRegMs: [],
    confirmRegStatuses: {},
    notifyEvents: [],
    notifyMs: [],
    notifyStatuses: {},
    reset() {
      metrics.checkAccessMs.length = 0;
      for (const k of Object.keys(metrics.checkAccessStatuses)) delete metrics.checkAccessStatuses[Number(k)];
      metrics.confirmRegMs.length = 0;
      for (const k of Object.keys(metrics.confirmRegStatuses)) delete metrics.confirmRegStatuses[Number(k)];
      metrics.notifyEvents.length = 0;
      metrics.notifyMs.length = 0;
      for (const k of Object.keys(metrics.notifyStatuses)) delete metrics.notifyStatuses[Number(k)];
    },
  };

  let publicBaseUrl = '';
  let brokerDid = '';
  let app: ReturnType<typeof createApp> | undefined;

  const server: Server = createServer(async (req, res: ServerResponse) => {
    try {
      const urlObj = new URL(req.url ?? '/', publicBaseUrl);
      const rawBody = req.method === 'GET' || req.method === 'HEAD' ? undefined : await readBody(req);
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (v === undefined) continue;
        if (Array.isArray(v)) {
          for (const item of v) headers.append(k, item);
        } else {
          headers.set(k, v);
        }
      }

      const webReq = new Request(urlObj.toString(), {
        method: req.method,
        headers,
        body: rawBody && rawBody.length > 0 ? new Uint8Array(rawBody) : undefined,
      });

      const t0 = performance.now();
      const webRes = await app!.fetch(webReq);
      const dt = performance.now() - t0;

      if (urlObj.pathname === '/xrpc/com.atproto.managedspace.checkAccess') {
        metrics.checkAccessMs.push(dt);
        bump(metrics.checkAccessStatuses, webRes.status);
      } else if (urlObj.pathname === '/xrpc/com.atproto.space.confirmRegistration') {
        metrics.confirmRegMs.push(dt);
        bump(metrics.confirmRegStatuses, webRes.status);
      } else if (urlObj.pathname === '/xrpc/com.atproto.space.notifySpaceUpdate') {
        metrics.notifyMs.push(dt);
        bump(metrics.notifyStatuses, webRes.status);
        let space = '';
        let token = '';
        let updateType = 'unknown';
        try {
          const parsed = JSON.parse(rawBody?.toString('utf8') ?? '{}') as {
            space?: string;
            token?: string;
            update?: { $type?: string };
          };
          space = parsed.space ?? '';
          token = parsed.token ?? '';
          updateType = parsed.update?.$type ?? 'unknown';
        } catch {
          // ignore
        }
        metrics.notifyEvents.push({ space, token, updateType, status: webRes.status, at: Date.now() });
      }

      const outHeaders: Record<string, string> = {};
      webRes.headers.forEach((v, k) => {
        outHeaders[k] = v;
      });
      const outBuf = Buffer.from(await webRes.arrayBuffer());
      res.writeHead(webRes.status, outHeaders);
      res.end(outBuf);
    } catch (err) {
      const msg = JSON.stringify({ error: 'InternalError', message: err instanceof Error ? err.message : String(err) });
      res.writeHead(500, { 'content-type': 'application/json' });
      res.end(msg);
    }
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  publicBaseUrl = `http://localhost:${port}`;

  const registered = await plc.registerServiceDid(BROKER_SERVICE_ID, publicBaseUrl, 'KinshipBroker');
  brokerDid = registered.did;

  const verify = createServiceAuthVerifier({
    audience: brokerDid,
    serviceId: BROKER_SERVICE_ID,
    resolver,
    replay,
  });

  app = createApp({
    store,
    publicBaseUrl,
    brokerDid,
    verifyCaller: async (r, lxm) => {
      const result = await verify(r.headers.get('authorization'), lxm);
      return result.ok ? result.did : null;
    },
  });

  return {
    url: publicBaseUrl,
    did: brokerDid,
    serviceRef: registered.serviceRef,
    store,
    metrics,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.closeAllConnections?.();
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}
