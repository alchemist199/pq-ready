import { test } from 'node:test';
import assert from 'node:assert';
import { deriveKeypair, signPayload, verifyPayload, SIZES } from '../src/signer.js';

const seed = new Uint8Array(32).fill(7);
const payload = new Uint8Array(32).fill(9);

test('sizes match FIPS 204 ML-DSA-65', () => {
  const kp = deriveKeypair(seed);
  assert.equal(kp.publicKey.length, SIZES.publicKey);
  assert.equal(kp.secretKey.length, SIZES.secretKey);
  assert.equal(signPayload(kp.secretKey, payload).length, SIZES.signature);
});

test('sign and verify roundtrip', () => {
  const kp = deriveKeypair(seed);
  assert.equal(verifyPayload(kp.publicKey, payload, signPayload(kp.secretKey, payload)), true);
});

test('tampered payload is rejected', () => {
  const kp = deriveKeypair(seed);
  const sig = signPayload(kp.secretKey, payload);
  const bad = new Uint8Array(payload); bad[0] ^= 1;
  assert.equal(verifyPayload(kp.publicKey, bad, sig), false);
});

test('wrong key is rejected', () => {
  const kp = deriveKeypair(seed);
  const other = deriveKeypair(new Uint8Array(32).fill(8));
  const sig = signPayload(kp.secretKey, payload);
  assert.equal(verifyPayload(other.publicKey, payload, sig), false);
});

test('deterministic from seed', () => {
  assert.deepEqual(deriveKeypair(seed).publicKey, deriveKeypair(seed).publicKey);
});
