import { once } from 'node:events';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Secp256k1Keypair } from '@atproto/crypto';
import * as plc from '@did-plc/lib';

interface PlcState {
  rotationKeys: string[];
  verificationMethods: Record<string, string>;
  alsoKnownAs: string[];
  services: Record<string, { type: string; endpoint: string }>;
}

function readJson(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const raw = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(raw) });
  res.end(raw);
}

function toDidDoc(did: string, state: PlcState) {
  return {
    '@context': [
      'https://www.w3.org/ns/did/v1',
      'https://w3id.org/security/multikey/v1',
      'https://w3id.org/security/suites/secp256k1-2019/v1',
    ],
    id: did,
    alsoKnownAs: state.alsoKnownAs,
    verificationMethod: Object.entries(state.verificationMethods).map(([key, didKey]) => ({
      id: `${did}#${key}`,
      type: 'Multikey',
      controller: did,
      publicKeyMultibase: didKey.replace(/^did:key:/, ''),
    })),
    service: Object.entries(state.services).map(([id, svc]) => ({
      id: `#${id}`,
      type: svc.type,
      serviceEndpoint: svc.endpoint,
    })),
  };
}

export interface LocalPlc {
  url: string;
  registerServiceDid(serviceId: string, endpoint: string, type?: string): Promise<{ did: string; serviceRef: string }>;
  getKemKey(did: string): string | undefined;
  close(): Promise<void>;
}

export async function startLocalPlc(): Promise<LocalPlc> {
  const states = new Map<string, PlcState>();

  const server: Server = createServer(async (req, res) => {
    try {
      const path = new URL(req.url ?? '/', 'http://127.0.0.1').pathname;
      const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
      if (parts.length === 0) return sendJson(res, 200, { ok: true });
      const did = parts[0]!;

      if (req.method === 'POST' && parts.length === 1) {
        const op = (await readJson(req)) as Partial<PlcState>;
        states.set(did, {
          rotationKeys: op.rotationKeys ?? [],
          verificationMethods: op.verificationMethods ?? {},
          alsoKnownAs: op.alsoKnownAs ?? [],
          services: op.services ?? {},
        });
        return sendJson(res, 200, {});
      }

      const state = states.get(did);
      if (!state) return sendJson(res, 404, { message: `DID not found: ${did}` });

      if (req.method === 'GET' && parts.length === 1) {
        return sendJson(res, 200, toDidDoc(did, state));
      }
      if (req.method === 'GET' && parts.length === 2 && parts[1] === 'data') {
        return sendJson(res, 200, { did, ...state });
      }
      return sendJson(res, 404, { message: 'Not found' });
    } catch (err) {
      return sendJson(res, 500, { message: err instanceof Error ? err.message : String(err) });
    }
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  const url = `http://127.0.0.1:${port}`;

  return {
    url,
    async registerServiceDid(serviceId: string, endpoint: string, type = 'KinshipBroker') {
      const keypair = await Secp256k1Keypair.create();
      const op = await plc.signOperation(
        {
          type: 'plc_operation',
          rotationKeys: [keypair.did()],
          alsoKnownAs: [],
          verificationMethods: { atproto: keypair.did() },
          services: {
            [serviceId]: { type, endpoint },
          },
          prev: null,
        },
        keypair,
      );
      const did = await plc.didForCreateOp(op);
      states.set(did, {
        rotationKeys: op.rotationKeys,
        verificationMethods: op.verificationMethods,
        alsoKnownAs: op.alsoKnownAs,
        services: op.services,
      });
      return { did, serviceRef: `${did}#${serviceId}` };
    },
    getKemKey(did: string) {
      return states.get(did)?.verificationMethods.atproto_kem;
    },
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.closeAllConnections?.();
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}
