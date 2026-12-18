import { test } from 'node:test';
import assert from 'node:assert';
import { deriveKeypair, signPayload, verifyPayload } from '../src/signer.js';

const seed = new Uint8Array(32).fill(11);
const payload = new Uint8Array(32).fill(13);

test('forged signature with one flipped bit is rejected', () => {
  const kp = deriveKeypair(seed);
  const sig = new Uint8Array(signPayload(kp.secretKey, payload));
  sig[100] ^= 1;
  assert.equal(verifyPayload(kp.publicKey, payload, sig), false);
});

test('truncated signature throws', () => {
  const kp = deriveKeypair(seed);
  const sig = signPayload(kp.secretKey, payload).slice(0, 100);
  assert.throws(() => verifyPayload(kp.publicKey, payload, sig), /signature must be 3309 bytes/);
});
