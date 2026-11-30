import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeStudentPseudoId,
  decryptBufferWithKey,
  decryptWithKey,
  encryptBufferWithKey,
  encryptWithKey,
  generateSessionKey,
  maskEmail,
  unwrapSessionKey,
  wrapSessionKey
} from './sessionCrypto.js';

test('per-session AES-256-GCM encrypts and decrypts message text cleanly', () => {
  const sessionKey = generateSessionKey();
  const original = 'Em cảm thấy khá áp lực trước kỳ thi sắp tới.';
  const cipher = encryptWithKey(original, sessionKey);

  assert.notEqual(cipher, original);
  assert.equal(cipher.includes(original), false);
  assert.equal(decryptWithKey(cipher, sessionKey), original);
});

test('crypto-shredding: wrong or destroyed key cannot decrypt ciphertext', () => {
  const sessionKey = generateSessionKey();
  const anotherKey = generateSessionKey();
  const cipher = encryptWithKey('Nội dung riêng tư', sessionKey);

  assert.throws(() => decryptWithKey(cipher, anotherKey));
});

test('tampered ciphertext fails GCM auth tag verification', () => {
  const sessionKey = generateSessionKey();
  const cipher = encryptWithKey('Tin nhắn gốc', sessionKey);
  const parts = cipher.split('.');
  const corrupted = `${parts[0]}.${parts[1]}.${Buffer.from('tampered').toString('base64')}`;

  assert.throws(() => decryptWithKey(corrupted, sessionKey));
});

test('KEK wrapping and unwrapping preserves 256-bit session key', () => {
  const sessionKey = generateSessionKey();
  const kek = 'test-kek-secret-key-material';
  const wrapped = wrapSessionKey(sessionKey, kek);

  assert.notEqual(wrapped, sessionKey);
  assert.equal(unwrapSessionKey(wrapped, kek), sessionKey);
  assert.throws(() => unwrapSessionKey(wrapped, 'wrong-kek'));
});

test('binary attachment encryption and decryption round-trips', () => {
  const sessionKey = generateSessionKey();
  const sample = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4, 5]);
  const encrypted = encryptBufferWithKey(sample, sessionKey);

  assert.equal(encrypted.equals(sample), false);
  assert.equal(decryptBufferWithKey(encrypted, sessionKey).equals(sample), true);
});

test('computeStudentPseudoId is deterministic and non-reversible', () => {
  const p1 = computeStudentPseudoId('YT-10001', 'secret-1');
  const p2 = computeStudentPseudoId('YT-10001', 'secret-1');
  const p3 = computeStudentPseudoId('YT-10002', 'secret-1');

  assert.equal(p1, p2);
  assert.notEqual(p1, p3);
  assert.equal(p1.startsWith('stu_'), true);
  assert.equal(p1.includes('YT-10001'), false);
});

test('maskEmail hides local part safely', () => {
  assert.equal(maskEmail('chuyenvien@vts.edu.vn'), 'ch***@vts.edu.vn');
});
