import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { P256Keypair, Secp256k1Keypair } from '@atproto/crypto';
import { PDS } from '@atproto/pds';
import {
  createSpaceSigHeaders,
  encapsulate,
  formatMacRequest,
  RECORD_MAC_PROFILE,
  verifyRecordMac,
} from '@atproto/space';
import type { AtUriString, DidString } from '@atproto/syntax';
import { parseCid } from '@atproto/lex-data';
import type { LocalPlc } from './local-plc.ts';

export interface RunningPds {
  url: string;
  port: number;
  pds: PDS;
  close(): Promise<void>;
}

export interface Actor {
  did: DidString;
  handle: string;
  accessJwt: string;
  pdsUrl: string;
  pds: PDS;
}

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      if (!addr || typeof addr === 'string') {
        srv.close();
        reject(new Error('failed to allocate free port'));
        return;
      }
      const { port } = addr;
      srv.close((err) => (err ? reject(err) : resolve(port)));
    });
    srv.on('error', reject);
  });
}

export async function startLocalPds(plc: LocalPlc, label: string): Promise<RunningPds> {
  const port = await getFreePort();
  const dataDirectory = mkdtempSync(join(tmpdir(), `kinship-bench-${label}-data-`));
  const blobstoreDiskLocation = mkdtempSync(join(tmpdir(), `kinship-bench-${label}-blob-`));
  const recoveryKey = await Secp256k1Keypair.create();
  const rotationKey = await Secp256k1Keypair.create({ exportable: true });
  const rotationHex = Buffer.from(await rotationKey.export()).toString('hex');

  const pds = await PDS.fromEnv({
    devMode: true,
    hostname: 'localhost',
    port,
    dataDirectory,
    blobstoreDiskLocation,
    didPlcUrl: plc.url,
    serviceHandleDomains: ['.test'],
    recoveryDidKey: recoveryKey.did(),
    plcRotationKeyK256PrivateKeyHex: rotationHex,
    jwtSecret: randomBytes(16).toString('hex'),
    adminPassword: randomBytes(16).toString('hex'),
    inviteRequired: false,
    disableSsrfProtection: true,
    rateLimitsEnabled: false,
    disableIpRateLimits: true,
    bskyAppViewUrl: 'https://appview.invalid',
    bskyAppViewDid: 'did:example:invalid',
    bskyAppViewCdnUrlPattern: 'http://cdn.appview.com/%s/%s/%s',
    modServiceUrl: 'https://moderator.invalid',
    modServiceDid: 'did:example:invalid',
    serviceName: `Bench PDS (${label})`,
  });
  await pds.start();

  return {
    url: `http://localhost:${port}`,
    port,
    pds,
    async close() {
      await pds.destroy();
      rmSync(dataDirectory, { recursive: true, force: true });
      rmSync(blobstoreDiskLocation, { recursive: true, force: true });
    },
  };
}

async function xrpcJson<T>(url: string, init?: RequestInit): Promise<{ status: number; headers: Headers; body: T }> {
  const res = await fetch(url, init);
  const text = await res.text();
  let body: unknown = {};
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }
  return { status: res.status, headers: res.headers, body: body as T };
}

export async function createAccount(running: RunningPds, handlePrefix: string): Promise<Actor> {
  const handle = `${handlePrefix}.test`;
  const res = await xrpcJson<{ did: DidString; handle: string; accessJwt: string; error?: string; message?: string }>(
    `${running.url}/xrpc/com.atproto.server.createAccount`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ handle, email: `${handlePrefix}@example.test`, password: `pw-${handlePrefix}` }),
    },
  );
  if (res.status !== 200) {
    throw new Error(`createAccount(${handle}) failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return { did: res.body.did, handle: res.body.handle, accessJwt: res.body.accessJwt, pdsUrl: running.url, pds: running.pds };
}

export async function getServiceAuth(actor: Actor, aud: string, lxm: string): Promise<string> {
  const u = new URL('/xrpc/com.atproto.server.getServiceAuth', actor.pdsUrl);
  u.searchParams.set('aud', aud);
  u.searchParams.set('lxm', lxm);
  const res = await xrpcJson<{ token: string; error?: string; message?: string }>(u.toString(), {
    headers: { authorization: `Bearer ${actor.accessJwt}` },
  });
  if (res.status !== 200) {
    throw new Error(`getServiceAuth(${lxm}) failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return res.body.token;
}

export async function createManagedSpace(actor: Actor, spaceType: string, managingApp: string): Promise<string> {
  const res = await xrpcJson<{ space: string; error?: string; message?: string }>(
    `${actor.pdsUrl}/xrpc/com.atproto.space.createSpace`,
    {
      method: 'POST',
      headers: {
        authorization: `Bearer ${actor.accessJwt}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        spaceType,
        policy: { $type: 'com.atproto.managedspace.policy', managingApp },
      }),
    },
  );
  if (res.status !== 200) {
    throw new Error(`createSpace(${spaceType}) failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return res.body.space;
}

export async function putSpaceRecord(
  actor: Actor,
  space: string,
  collection: string,
  rkey: string,
  record: Record<string, unknown>,
): Promise<void> {
  const res = await xrpcJson<{ uri: string; cid: string; error?: string; message?: string }>(
    `${actor.pdsUrl}/xrpc/com.atproto.space.putRecord`,
    {
      method: 'POST',
      headers: {
        authorization: `Bearer ${actor.accessJwt}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ space, repo: actor.did, collection, rkey, record, validate: false }),
    },
  );
  if (res.status !== 200) {
    throw new Error(`putRecord(${space}) failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
}

export async function getDelegationToken(recipient: Actor, space: string): Promise<string> {
  const u = new URL('/xrpc/com.atproto.space.getDelegationToken', recipient.pdsUrl);
  u.searchParams.set('space', space);
  const res = await xrpcJson<{ token: string }>(u.toString(), {
    headers: { authorization: `Bearer ${recipient.accessJwt}` },
  });
  if (res.status !== 200) {
    throw new Error(`getDelegationToken(${space}) failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return res.body.token;
}

export async function authorizeSpaceSync(
  authorityPdsUrl: string,
  space: string,
  credentialKey: string,
  delegationToken: string,
  notify?: { endpoint: string; token: string },
): Promise<{ status: number; credential?: string; spaceRev?: string; error?: string; message?: string }> {
  const res = await xrpcJson<{ credential?: string; spaceRev?: string; error?: string; message?: string }>(
    `${authorityPdsUrl}/xrpc/com.atproto.space.authorizeSpaceSync`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ space, credentialKey, delegationToken, ...(notify ? { notify } : {}) }),
    },
  );
  return { status: res.status, ...res.body };
}

export async function readSpaceRecordVerified(
  plc: LocalPlc,
  authority: { did: DidString; pdsUrl: string },
  space: string,
  collection: string,
  rkey: string,
  credential: string,
  credKeypair: P256Keypair,
  extraHeaders?: Record<string, string>,
): Promise<{ uri: string; cid: string; value: Record<string, unknown>; headers: Headers }> {
  const kemKey = plc.getKemKey(authority.did) as DidString | undefined;
  if (!kemKey) throw new Error(`missing #atproto_kem key for ${authority.did}`);
  const enc = await encapsulate(kemKey);
  const { headers: sigHeaders } = await createSpaceSigHeaders({
    authorization: `Atproto-Space-Credential ${credential}`,
    audience: authority.did,
    keypair: credKeypair,
  });
  const u = new URL('/xrpc/com.atproto.space.getRecord', authority.pdsUrl);
  u.searchParams.set('space', space);
  u.searchParams.set('repo', authority.did);
  u.searchParams.set('collection', collection);
  u.searchParams.set('rkey', rkey);

  const res = await xrpcJson<{ uri: string; cid: string; value: Record<string, unknown> }>(u.toString(), {
    headers: {
      ...sigHeaders,
      'accept-signature': formatMacRequest(RECORD_MAC_PROFILE, enc.keyShare),
      ...extraHeaders,
    },
  });
  if (res.status !== 200) {
    throw new Error(`getRecord(${space}) failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  verifyRecordMac(res.body.uri as AtUriString, parseCid(res.body.cid, { flavor: 'cbor' }), {
    ...enc,
    headers: res.headers,
  });
  return { ...res.body, headers: res.headers };
}

export async function forceLapseRegistration(pds: PDS, authorityDid: DidString, space: string, endpoint: string): Promise<number> {
  return pds.ctx.actorStore.transact(authorityDid, async (txn) => {
    const db = (txn.space as unknown as { db: { db: { updateTable: (t: string) => any } } }).db.db;
    const rows = await db
      .updateTable('space_notify_registration')
      .set({ expiresAt: '2020-01-01T00:00:00.000Z', expiryNotified: 0 })
      .where('space', '=', space)
      .where('endpoint', '=', endpoint)
      .execute();
    return Number(rows?.[0]?.numUpdatedRows ?? 0);
  });
}

export async function countRegistrations(pds: PDS, authorityDid: DidString, space: string): Promise<number> {
  return pds.ctx.actorStore.read(authorityDid, async (store) => {
    const regs = await store.space.getNotifyRegistrations(space as `${'at:space/'}${string}`);
    return regs.length;
  });
}
