import test from 'node:test';
import assert from 'node:assert/strict';
import * as webPush from 'web-push';
import {
  buildWebPushNotificationPayload,
  computeEndpointHash,
  isValidPushEndpoint,
  matchesPushTarget,
  sealPushSubscription,
  unsealPushSubscription
} from './webPushService.js';

test('sealPushSubscription & unsealPushSubscription roundtrip cleanly and reject tampering', () => {
  const keys = webPush.generateVAPIDKeys();
  const sampleSub = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/sample-token-12345',
    keys: {
      p256dh: 'BOr9x7SampleP256dhKeyValueThatIsLongEnough12345',
      auth: 'SampleAuthSecretValue'
    }
  };

  const sealed = sealPushSubscription(sampleSub, keys.privateKey);
  assert.ok(sealed.startsWith('v1:'));
  assert.ok(!sealed.includes(sampleSub.endpoint));
  assert.ok(!sealed.includes(sampleSub.keys.p256dh));

  const unsealed = unsealPushSubscription(sealed, keys.privateKey);
  assert.deepEqual(unsealed, sampleSub);

  const wrongKeyResult = unsealPushSubscription(sealed, `${keys.privateKey}x`);
  assert.equal(wrongKeyResult, null);

  const tampered = `${sealed.slice(0, -4)}AAAA`;
  assert.equal(unsealPushSubscription(tampered, keys.privateKey), null);
});

test('matchesPushTarget filters Admin vs all/targeted Specialists properly', () => {
  const adminSub = { role: 'ADMIN' as const, specialistId: null };
  const specA = { role: 'SPECIALIST' as const, specialistId: 'spec_a' };
  const specB = { role: 'SPECIALIST' as const, specialistId: 'spec_b' };

  assert.equal(matchesPushTarget(adminSub, 'ADMIN', null), true);
  assert.equal(matchesPushTarget(adminSub, 'SPECIALIST', null), false);

  assert.equal(matchesPushTarget(specA, 'SPECIALIST', null), true);
  assert.equal(matchesPushTarget(specB, 'SPECIALIST', null), true);

  assert.equal(matchesPushTarget(specA, 'SPECIALIST', 'spec_a'), true);
  assert.equal(matchesPushTarget(specB, 'SPECIALIST', 'spec_a'), false);
});

test('buildWebPushNotificationPayload sanitizes URLs and marks calls/emergencies urgent', () => {
  const callPayload = buildWebPushNotificationPayload({
    recipientRole: 'SPECIALIST',
    kind: 'voice_call',
    title: 'Cuộc gọi thoại đến',
    body: 'Học sinh đang gọi hỗ trợ',
    url: 'https://evil.example/phish',
    tag: 'call-123'
  });

  assert.equal(callPayload.url, '/mindcare/?portal=chuyen-vien');
  assert.equal(callPayload.urgent, true);
  assert.equal(callPayload.requireInteraction, true);

  const validUrlPayload = buildWebPushNotificationPayload({
    recipientRole: 'ADMIN',
    kind: 'ticket',
    title: 'Phiếu mới',
    body: 'Có phiếu chờ',
    url: '/mindcare/#/admin/tickets'
  });

  assert.equal(validUrlPayload.url, '/mindcare/#/admin/tickets');
  assert.equal(validUrlPayload.urgent, false);
});

test('isValidPushEndpoint accepts HTTPS and rejects non-HTTPS URLs', () => {
  assert.equal(isValidPushEndpoint('https://web.push.apple.com/QTest123'), true);
  assert.equal(isValidPushEndpoint('http://localhost:3000/push'), false);
  assert.equal(isValidPushEndpoint('not-a-url'), false);
  assert.equal(computeEndpointHash('https://example.com/a').length, 24);
});
