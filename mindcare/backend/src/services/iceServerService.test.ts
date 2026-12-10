import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hasTurnConfigured,
  parseStaticIceServersFromEnv,
  resetIceCacheForTest,
  resolveRtcIceServers
} from './iceServerService.js';
import type { MindCareEnv } from '../config/env.js';

function makeEnv(overrides: Partial<MindCareEnv> = {}): MindCareEnv {
  return {
    port: 3100,
    firebaseServiceAccountRaw: '',
    geminiApiKey: '',
    kekSecret: 'a',
    pseudoSecret: 'b',
    sessionSecret: 'c',
    adminEmails: [],
    appUrl: 'http://localhost:3100/mindcare',
    allowPreviewAuth: true,
    resendApiKey: '',
    emailFrom: '',
    emailWebhookUrl: '',
    emailWebhookSecret: '',
    cloudinaryCloudName: 'demo',
    cloudinaryApiKey: '',
    cloudinaryApiSecret: '',
    vapidPublicKey: '',
    vapidPrivateKey: '',
    vapidSubject: 'mailto:test@example.com',
    rtcIceServersJson: '',
    turnUrls: '',
    turnUsername: '',
    turnCredential: '',
    meteredTurnDomain: '',
    meteredTurnApiKey: '',
    ...overrides
  };
}

test('parseStaticIceServersFromEnv parses JSON and TURN_* env vars safely', () => {
  const servers = parseStaticIceServersFromEnv({
    rtcIceServersJson: JSON.stringify([
      { urls: 'turn:relay1.example.com:3478', username: 'u1', credential: 'p1' },
      { bad: true }
    ]),
    turnUrls: 'turns:relay2.example.com:5349, turn:relay2.example.com:3478',
    turnUsername: 'u2',
    turnCredential: 'p2'
  });

  assert.equal(servers.length, 3);
  assert.equal(hasTurnConfigured(servers), true);
  assert.equal(servers[1].username, 'u2');
});

test('resolveRtcIceServers fetches Metered TURN and falls back cleanly to STUN', async () => {
  resetIceCacheForTest();

  const mockFetch = (async () =>
    new Response(
      JSON.stringify([
        { urls: 'stun:stun.relay.metered.ca:80' },
        { urls: 'turn:global.relay.metered.ca:80', username: 'm1', credential: 'c1' }
      ]),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )) as unknown as typeof fetch;

  const res = await resolveRtcIceServers(
    makeEnv({
      meteredTurnDomain: 'demo.metered.live',
      meteredTurnApiKey: 'test-key'
    }),
    mockFetch
  );

  assert.equal(res.hasTurn, true);
  assert.ok(res.iceServers.some((s) => s.urls === 'turn:global.relay.metered.ca:80'));
  assert.ok(res.iceServers.some((s) => s.urls === 'stun:stun.l.google.com:19302'));

  resetIceCacheForTest();
  const stunOnly = await resolveRtcIceServers(makeEnv(), mockFetch);
  assert.equal(stunOnly.hasTurn, false);
  assert.ok(stunOnly.iceServers.length >= 4);
});
