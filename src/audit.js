// Structural audit of a Soroban wasm file. This reads the binary only.
// It can prove a host function import is present. It cannot prove the
// contract handles W addresses or millisecond close times at runtime,
// so those two checks report cannot test instead of guessing.

function readVarUint(buf, pos) {
  let result = 0n, shift = 0n, p = pos;
  for (;;) {
    const byte = buf[p++];
    result |= BigInt(byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) break;
    shift += 7n;
    if (p - pos > 10) throw new Error('varuint too long');
  }
  return [Number(result), p];
}

function readName(buf, pos) {
  const [len, p] = readVarUint(buf, pos);
  return [buf.subarray(p, p + len).toString('utf8'), p + len];
}

export function parseWasm(buf) {
  if (buf.length < 8 || buf.readUInt32LE(0) !== 0x6d736100) {
    throw new Error('not a wasm file');
  }
  const imports = [];
  const customSections = [];
  let pos = 8;
  while (pos < buf.length) {
    const id = buf[pos++];
    const [size, bodyStart] = readVarUint(buf, pos);
    const end = bodyStart + size;
    if (id === 0) {
      const [name, after] = readName(buf, bodyStart);
      customSections.push({ name, bytes: buf.subarray(after, end) });
    } else if (id === 2) {
      let p = bodyStart;
      const [count, afterCount] = readVarUint(buf, p);
      p = afterCount;
      for (let i = 0; i < count; i++) {
        const [mod, p1] = readName(buf, p);
        const [name, p2] = readName(buf, p1);
        const kind = buf[p2];
        imports.push({ module: mod, name, kind });
        p = p2 + 1;
        if (kind === 0) { const [, q] = readVarUint(buf, p); p = q; }
        else if (kind === 1) { p += 1; const flags = buf[p - 1]; const [, q] = readVarUint(buf, p); p = q; if (flags & 1) { const [, r] = readVarUint(buf, p); p = r; } }
        else if (kind === 2) { const flags = buf[p++]; const [, q] = readVarUint(buf, p); p = q; if (flags & 1) { const [, r] = readVarUint(buf, p); p = r; } }
        else if (kind === 3) { p += 2; }
        else throw new Error(`unknown import kind ${kind}`);
      }
    }
    pos = end;
  }
  return { imports, customSections };
}

function printableStrings(buf, min = 4) {
  const out = [];
  let cur = '';
  for (const byte of buf) {
    if (byte >= 32 && byte < 127) cur += String.fromCharCode(byte);
    else { if (cur.length >= min) out.push(cur); cur = ''; }
  }
  if (cur.length >= min) out.push(cur);
  return out;
}

// Soroban host imports use short module names. The crypto module is "c"
// and each function has a short export name from the env interface.
// ML-DSA verify functions were added in Protocol 30 as exports A, B, C
// in module c for the 44, 65 and 87 parameter sets (CAP-87).
const ML_DSA_IMPORTS = { A: 'ml_dsa_44', B: 'ml_dsa_65', C: 'ml_dsa_87' };

export function auditWasm(buf) {
  const { imports, customSections } = parseWasm(buf);
  const checks = [];

  const cryptoImports = imports.filter(i => i.module === 'c');
  const mlDsa = cryptoImports.filter(i => ML_DSA_IMPORTS[i.name]);
  checks.push({
    name: 'ML-DSA host function import',
    status: mlDsa.length ? 'pass' : 'fail',
    detail: mlDsa.length
      ? `imports ${mlDsa.map(i => ML_DSA_IMPORTS[i.name]).join(', ')} from crypto module`
      : 'no ML-DSA verify import found, this build cannot check post quantum signatures',
  });

  const meta = customSections.filter(s => s.name.includes('contractmeta'));
  const metaStrings = meta.flatMap(s => printableStrings(s.bytes));
  const sdkLine = metaStrings.find(s => /soroban|sdk|rsver|envver/i.test(s));
  checks.push({
    name: 'contract metadata section',
    status: meta.length ? 'pass' : 'fail',
    detail: meta.length
      ? `found ${meta.map(s => s.name).join(', ')}${sdkLine ? `, marker: ${sdkLine.slice(0, 80)}` : ''}`
      : 'no contract metadata section, build tooling markers are missing',
  });

  const spec = customSections.filter(s => s.name.includes('contractspec'));
  checks.push({
    name: 'contract spec section',
    status: spec.length ? 'pass' : 'fail',
    detail: spec.length ? `found ${spec.map(s => s.name).join(', ')}` : 'no contract spec section found',
  });

  checks.push({
    name: 'W address handling',
    status: 'cannot test',
    detail: 'runtime behavior, a wasm scan cannot prove address parsing accepts W addresses',
  });
  checks.push({
    name: 'millisecond close time handling',
    status: 'cannot test',
    detail: 'runtime behavior, a wasm scan cannot prove timestamp handling',
  });

  const failed = checks.filter(c => c.status === 'fail').length;
  return { imports: imports.length, checks, verdict: failed ? 'fail' : 'pass' };
}
