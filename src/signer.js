import { randomBytes } from 'node:crypto';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';

// ML-DSA-65 sizes from FIPS 204. The contract stores BytesN<1952> and
// checks BytesN<3309>, so these numbers are part of the wire format.
export const SIZES = { seed: 32, publicKey: 1952, secretKey: 4032, signature: 3309 };

// Noble takes the message first: sign(message, secretKey) and
// verify(signature, message, publicKey). The contract checks pure ML-DSA
// over the raw 32 byte signature payload with an empty context, so we
// never prehash and never pass a context here.

export function deriveKeypair(seed) {
  const s = toBytes(seed, SIZES.seed, 'seed');
  const { publicKey, secretKey } = ml_dsa65.keygen(s);
  assertSize(publicKey, SIZES.publicKey, 'publicKey');
  assertSize(secretKey, SIZES.secretKey, 'secretKey');
  return { publicKey, secretKey };
}

export function signPayload(secretKey, payload32) {
  assertSize(payload32, 32, 'payload');
  assertSize(secretKey, SIZES.secretKey, 'secretKey');
  return ml_dsa65.sign(payload32, secretKey);
}

export function verifyPayload(publicKey, payload32, signature) {
  assertSize(publicKey, SIZES.publicKey, 'publicKey');
  assertSize(payload32, 32, 'payload');
  assertSize(signature, SIZES.signature, 'signature');
  return ml_dsa65.verify(signature, payload32, publicKey);
}

export function randomSeed() { return randomBytes(SIZES.seed); }

export function toBytes(input, expectedLen, name) {
  let b;
  if (Buffer.isBuffer(input) || input instanceof Uint8Array) b = input;
  else if (typeof input === 'string') {
    const hex = input.startsWith('0x') ? input.slice(2) : input;
    if (!/^[0-9a-fA-F]*$/.test(hex)) throw new Error(`${name} must be hex`);
    b = Buffer.from(hex, 'hex');
  } else throw new Error(`${name} must be hex string or bytes`);
  if (expectedLen && b.length !== expectedLen) {
    throw new Error(`${name} must be ${expectedLen} bytes, got ${b.length}`);
  }
  return b;
}

export function toHex(bytes) { return Buffer.from(bytes).toString('hex'); }

export function assertSize(bytes, len, name) {
  if (bytes.length !== len) throw new Error(`${name} must be ${len} bytes, got ${bytes.length}`);
}
