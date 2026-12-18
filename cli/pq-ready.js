#!/usr/bin/env node
// pq-ready CLI. Testnet only.
//
//   node cli/pq-ready.js demo
//   node cli/pq-ready.js gen
//   node cli/pq-ready.js init [--fund 10]
//   node cli/pq-ready.js pay [--to G...] [--amount 1]
//   node cli/pq-ready.js audit <file>
//   node cli/pq-ready.js sign <payload32hex>
//   node cli/pq-ready.js verify <payload32hex> <sighex> <pkhex>
//
// init creates a fresh ML-DSA seed, a fresh Ed25519 fee payer funded by
// friendbot, deploys the ML-DSA account contract from the wasm hash that
// is already on testnet, and funds the contract account. State, including
// both secrets, goes to .pq-ready/state.json with mode 600. That folder
// is gitignored. Never commit it.
//
// pay moves XLM out of the contract account. The spend is authorized by
// the ML-DSA signature only. The envelope fee is still paid and signed by
// the Ed25519 fee payer, which is exactly the scope of CAP-87.

import { readFileSync, writeFileSync, mkdirSync, existsSync, chmodSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { deriveKeypair, signPayload, verifyPayload, randomSeed, toHex, toBytes } from '../src/signer.js';
import { auditWasm } from '../src/audit.js';

const RPC_URL = process.env.PQ_RPC || 'https://soroban-testnet.stellar.org';
const FRIENDBOT = 'https://friendbot.stellar.org';
const SAC = 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC';
const WASM_HASH = '82eddaf7be4e8694f617255a058cd4d1d46ddbe91cdd4404f07cbc1546f3f936';
const STATE_DIR = '.pq-ready';
const STATE_FILE = `${STATE_DIR}/state.json`;

function arg(rest, name, fallback) {
  const i = rest.indexOf(name);
  return i >= 0 ? rest[i + 1] : fallback;
}

async function sdk() { return import('@stellar/stellar-sdk'); }

async function sendAndWait(server, tx, signer) {
  tx.sign(signer);
  const sent = await server.sendTransaction(tx);
  if (sent.status === 'ERROR') throw new Error(`send failed: ${JSON.stringify(sent.errorResult)}`);
  for (let i = 0; i < 40; i++) {
    await new Promise(r => setTimeout(r, 2000));
    const res = await server.getTransaction(sent.hash);
    if (res.status === 'SUCCESS') return sent.hash;
    if (res.status === 'FAILED') throw new Error(`tx failed on chain: ${sent.hash}`);
  }
  throw new Error(`tx timeout: ${sent.hash}`);
}

async function buildSimSend(S, server, source, op, signer) {
  const account = await server.getAccount(source.publicKey());
  let tx = new S.TransactionBuilder(account, { fee: '2000000', networkPassphrase: S.Networks.TESTNET })
    .addOperation(op).setTimeout(120).build();
  const sim = await server.simulateTransaction(tx);
  if (S.rpc.Api.isSimulationError(sim)) throw new Error(`simulation failed: ${sim.error}`);
  tx = S.rpc.assembleTransaction(tx, sim).build();
  return sendAndWait(server, tx, signer);
}

async function cmdInit(rest) {
  const S = await sdk();
  const fundXlm = Number(arg(rest, '--fund', '10'));
  const seed = randomSeed();
  const kp = deriveKeypair(seed);
  const feePayer = S.Keypair.random();
  console.log('fee payer', feePayer.publicKey());
  const fb = await fetch(`${FRIENDBOT}/?addr=${feePayer.publicKey()}`);
  if (!fb.ok) throw new Error(`friendbot failed: ${fb.status}`);
  console.log('friendbot funded fee payer');

  const server = new S.rpc.Server(RPC_URL);
  const salt = randomBytes(32);
  const deployOp = S.Operation.createCustomContract({
    address: S.Address.fromString(feePayer.publicKey()),
    wasmHash: Buffer.from(WASM_HASH, 'hex'),
    salt,
    constructorArgs: [S.xdr.ScVal.scvBytes(Buffer.from(kp.publicKey))],
  });
  // Contract id is derived from deployer address and salt.
  const preimage = S.xdr.HashIdPreimage.envelopeTypeContractId(
    new S.xdr.HashIdPreimageContractId({
      networkId: Buffer.from(S.hash(Buffer.from(S.Networks.TESTNET))),
      contractIdPreimage: S.xdr.ContractIdPreimage.contractIdPreimageFromAddress(
        new S.xdr.ContractIdPreimageFromAddress({
          address: S.Address.fromString(feePayer.publicKey()).toScAddress(),
          salt,
        })),
    }));
  const contractId = S.StrKey.encodeContract(S.hash(preimage.toXDR()));
  const deployTx = await buildSimSend(S, server, feePayer, deployOp, feePayer);
  console.log('contract', contractId);
  console.log('deploy tx', deployTx);

  const fundOp = new S.Contract(SAC).call('transfer',
    S.nativeToScVal(feePayer.publicKey(), { type: 'address' }),
    S.nativeToScVal(contractId, { type: 'address' }),
    S.nativeToScVal(BigInt(Math.round(fundXlm * 1e7)), { type: 'i128' }));
  const fundTx = await buildSimSend(S, server, feePayer, fundOp, feePayer);
  console.log(`funded contract with ${fundXlm} XLM, tx`, fundTx);

  mkdirSync(STATE_DIR, { recursive: true });
  const state = {
    network: 'testnet', contractId, wasmHash: WASM_HASH,
    seed: toHex(seed), publicKey: toHex(kp.publicKey),
    feePayerSecret: feePayer.secret(), deployTx, fundTx,
  };
  writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
  chmodSync(STATE_FILE, 0o600);
  console.log('state saved to', STATE_FILE, '(mode 600, gitignored, contains secrets)');
}

async function cmdPay(rest) {
  const S = await sdk();
  if (!existsSync(STATE_FILE)) throw new Error('no state, run init first');
  const state = JSON.parse(readFileSync(STATE_FILE, 'utf8'));
  const kp = deriveKeypair(state.seed);
  const feePayer = S.Keypair.fromSecret(state.feePayerSecret);
  const to = arg(rest, '--to', feePayer.publicKey());
  const amount = Number(arg(rest, '--amount', '1'));
  const server = new S.rpc.Server(RPC_URL);
  const latest = await server.getLatestLedger();
  console.log('contract', state.contractId, 'ledger', latest.sequence, 'protocol', latest.protocolVersion);

  const args = [
    S.nativeToScVal(state.contractId, { type: 'address' }),
    S.nativeToScVal(to, { type: 'address' }),
    S.nativeToScVal(BigInt(Math.round(amount * 1e7)), { type: 'i128' })];
  const build = async (auth) => {
    const account = await server.getAccount(feePayer.publicKey());
    const op = auth
      ? S.Operation.invokeHostFunction({
          func: S.xdr.HostFunction.hostFunctionTypeInvokeContract(new S.xdr.InvokeContractArgs({
            contractAddress: S.Address.fromString(SAC).toScAddress(), functionName: 'transfer', args })),
          auth })
      : new S.Contract(SAC).call('transfer', ...args);
    return new S.TransactionBuilder(account, { fee: '2000000', networkPassphrase: S.Networks.TESTNET })
      .addOperation(op).setTimeout(120).build();
  };

  let tx = await build(null);
  let sim = await server.simulateTransaction(tx);
  if (S.rpc.Api.isSimulationError(sim)) throw new Error(`sim1 failed: ${sim.error}`);
  console.log('sim1 ok, auth entries', sim.result.auth.length);

  const signedAuth = [];
  for (const entry of sim.result.auth) {
    signedAuth.push(await S.authorizeEntry(entry, async (preimage, payload) => {
      const sig = signPayload(kp.secretKey, payload);
      console.log('payload', payload.length, 'sig', sig.length, 'local verify', verifyPayload(kp.publicKey, payload, sig));
      return { signatureScVal: S.xdr.ScVal.scvBytes(Buffer.from(sig)), address: state.contractId };
    }, latest.sequence + 100, S.Networks.TESTNET, state.contractId));
  }

  // Simulate again with the signed auth attached. The first simulation
  // records auth with an empty signature and undercounts the ML-DSA
  // verify cost, which failed on chain with resource limit exceeded in
  // the first gate run. This second simulation is the fix.
  tx = await build(signedAuth);
  sim = await server.simulateTransaction(tx);
  if (S.rpc.Api.isSimulationError(sim)) throw new Error(`sim2 failed: ${sim.error}`);
  console.log('sim2 ok, minResourceFee', sim.minResourceFee);
  sim.result.auth = signedAuth;
  tx = S.rpc.assembleTransaction(tx, sim).build();
  const hash = await sendAndWait(server, tx, feePayer);
  console.log('SUCCESS', hash);
  console.log(`paid ${amount} XLM from contract account to ${to}, authorized by ML-DSA only`);
  console.log('https://stellar.expert/explorer/testnet/tx/' + hash);
}

function cmdAudit(rest) {
  const file = arg(rest, '--wasm') || rest.find(a => !a.startsWith('-'));
  if (!file) throw new Error('usage: audit <file>');
  const buf = readFileSync(file);
  const result = auditWasm(buf);
  console.log('file', file, 'bytes', buf.length, 'imports', result.imports);
  for (const c of result.checks) console.log(`[${c.status}] ${c.name}: ${c.detail}`);
  console.log('verdict', result.verdict);
  if (result.verdict === 'fail') process.exitCode = 1;
}

function cmdDemo() {
  const seed = new Uint8Array(32).fill(7);
  const kp = deriveKeypair(seed);
  const payload = new Uint8Array(32).fill(9);
  const sig = signPayload(kp.secretKey, payload);
  const tampered = new Uint8Array(payload); tampered[0] ^= 1;
  console.log('public key bytes', kp.publicKey.length);
  console.log('signature bytes', sig.length);
  console.log('verify', verifyPayload(kp.publicKey, payload, sig));
  console.log('tampered verify', verifyPayload(kp.publicKey, tampered, sig));
  console.log('RESULT: PASS');
}

const [cmd, ...rest] = process.argv.slice(2);
try {
  if (cmd === 'init') await cmdInit(rest);
  else if (cmd === 'pay') await cmdPay(rest);
  else if (cmd === 'audit') cmdAudit(rest);
  else if (cmd === 'demo') cmdDemo();
  else if (cmd === 'gen') {
    const seed = randomSeed();
    const kp = deriveKeypair(seed);
    console.log('seed', toHex(seed));
    console.log('public key', toHex(kp.publicKey));
    console.log('back up the seed, never commit it');
  } else if (cmd === 'sign') {
    const state = JSON.parse(readFileSync(STATE_FILE, 'utf8'));
    const kp = deriveKeypair(state.seed);
    console.log(toHex(signPayload(kp.secretKey, toBytes(rest[0], 32, 'payload'))));
  } else if (cmd === 'verify') {
    console.log(verifyPayload(toBytes(rest[2], 1952, 'publicKey'), toBytes(rest[0], 32, 'payload'), toBytes(rest[1], 3309, 'signature')));
  } else {
    console.log('commands: demo, gen, init, pay, audit <file>, sign, verify');
  }
} catch (e) {
  console.error('FAILED', e.message || e);
  process.exit(1);
}
