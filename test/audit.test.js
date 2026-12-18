import { test } from 'node:test';
import assert from 'node:assert';
import { auditWasm, parseWasm } from '../src/audit.js';

// Minimal wasm module with one import: module c, name B, kind func, type 0.
function fakeWasm(importName) {
  const name = Buffer.from(importName);
  const mod = Buffer.from('c');
  const importEntry = Buffer.concat([
    Buffer.from([mod.length]), mod,
    Buffer.from([name.length]), name,
    Buffer.from([0, 0]),
  ]);
  const sectionBody = Buffer.concat([Buffer.from([1]), importEntry]);
  return Buffer.concat([
    Buffer.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]),
    Buffer.from([2, sectionBody.length]), sectionBody,
  ]);
}

test('parses imports', () => {
  const { imports } = parseWasm(fakeWasm('B'));
  assert.equal(imports.length, 1);
  assert.equal(imports[0].module, 'c');
  assert.equal(imports[0].name, 'B');
});

test('ML-DSA import passes, missing metadata fails honestly', () => {
  const result = auditWasm(fakeWasm('B'));
  assert.equal(result.checks[0].status, 'pass');
  assert.equal(result.checks[1].status, 'fail');
  assert.equal(result.verdict, 'fail');
});

test('no ML-DSA import fails the first check', () => {
  const result = auditWasm(fakeWasm('x'));
  assert.equal(result.checks[0].status, 'fail');
});

test('runtime checks report cannot test', () => {
  const result = auditWasm(fakeWasm('B'));
  assert.equal(result.checks[3].status, 'cannot test');
  assert.equal(result.checks[4].status, 'cannot test');
});
