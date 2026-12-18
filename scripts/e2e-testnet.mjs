// End-to-end testnet proof: our deployed contract account (empty FIPS 204
// context) authorizes a real XLM transfer with an ML-DSA-65 signature made by
// src/signer.js. Adapted from the public pq-wallet-tour flow (kalepail), which
// uses a non-empty context; here the context is empty to match our contract.
//
// Prereqs: stellar CLI 30.0.1+ not needed for this script, only Node + the
// deployed contract. Testnet only.
import { readFileSync } from 'node:fs';
import {
  Address,
  Asset,
  BASE_FEE,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  authorizeEntry,
  hash,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk';
import { deriveKeypair, signPayload, verifyPayload, toHex } from '../src/signer.js';

const RPC_URL = 'https://soroban-testnet.stellar.org';
const FRIENDBOT = 'https://friendbot.stellar.org';
const NETWORK_PASSPHRASE = Networks.TESTNET;
const XLM_SAC = Asset.native().contractId(NETWORK_PASSPHRASE);
const STROOPS_PER_XLM = 10_000_000n;
const AUTH_VALID_LEDGERS = 100;
const statePath = process.env.PQ_STATE_FILE || '.pq-ready/state.json';
const state = readFileSyncSafe(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : {};
const CONTRACT_ID = process.env.CONTRACT_ID || state.contractId;
if (!CONTRACT_ID) throw new Error('no contract: run init first or set CONTRACT_ID');
const seed = process.env.MLDSA_SEED || state.seed;
if (!seed) throw new Error('no ML-DSA seed: run init first or set MLDSA_SEED');
const { publicKey, secretKey } = deriveKeypair(seed);
if (publicKey.length !== 1952) throw new Error('unexpected public key size');

function readFileSyncSafe(p) {
  try { readFileSync(p, 'utf8'); return true; } catch { return false; }
}

const server = new rpc.Server(RPC_URL);
const log = (...a) => console.log(...a);
const assert = (ok, msg) => {
  if (!ok) throw new Error(`ASSERT: ${msg}`);
  log(`  ok  ${msg}`);
};

async function fund(address) {
  try {
    const res = await server.fundAddress(address, FRIENDBOT);
    return res.txHash;
  } catch (e) {
    // friendbot refuses to re-fund an account that already has the starting balance
    if (/already funded/.test(String(e.message))) return null;
    throw e;
  }
}

async function balance(address) {
  const call = {
    contract: XLM_SAC,
    function: 'balance',
    args: [Address.fromString(address).toScVal()],
  };
  const source = await server.getAccount(feePayer.publicKey());
  const tx = new TransactionBuilder(source, { fee: BASE_FEE, networkPassphrase: NETWORK_PASSPHRASE })
    .addOperation(Operation.invokeContractFunction(call))
    .setTimeout(120)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(sim) || !sim.result) throw new Error('balance simulation failed');
  return BigInt(scValToNative(sim.result.retval));
}

const feePayer = Keypair.random();
log(`1. funding fee payer ${feePayer.publicKey()}`);
await fund(feePayer.publicKey());

const recipient = Keypair.random();
log(`2. funding recipient ${recipient.publicKey()}`);
await fund(recipient.publicKey());

log(`3. funding contract account ${CONTRACT_ID}`);
await fund(CONTRACT_ID);

const amount = 1n * STROOPS_PER_XLM;
const before = await balance(CONTRACT_ID);
const recipientBefore = await balance(recipient.publicKey());
log(`4. contract balance before: ${before / STROOPS_PER_XLM} XLM`);

const flipOneBit = (bytes, index) => {
  const c = bytes.slice();
  c[index] ^= 0x01;
  return c;
};

async function prepare(flipByte) {
  const call = {
    contract: XLM_SAC,
    function: 'transfer',
    args: [
      Address.fromString(CONTRACT_ID).toScVal(),
      Address.fromString(recipient.publicKey()).toScVal(),
      nativeToScVal(amount, { type: 'i128' }),
    ],
  };
  const buildTx = async (auth) => {
    const source = await server.getAccount(feePayer.publicKey());
    return new TransactionBuilder(source, { fee: BASE_FEE, networkPassphrase: NETWORK_PASSPHRASE })
      .addOperation(Operation.invokeContractFunction(auth ? { ...call, auth } : call))
      .setTimeout(120)
      .build();
  };

  const recorded = await server.simulateTransaction(await buildTx(undefined));
  if (!rpc.Api.isSimulationSuccess(recorded) || !recorded.result) {
    throw new Error('recorded simulation failed');
  }

  const validUntil = (await server.getLatestLedger()).sequence + AUTH_VALID_LEDGERS;
  let payload = new Uint8Array();
  let signature = new Uint8Array();

  const signAll = (mutate = (s) => s) =>
    Promise.all(
      recorded.result.auth.map((entry) => {
        if (entry.credentials.type === 'sorobanCredentialsSourceAccount') return entry;
        return authorizeEntry(
          entry,
          async (_preimage, signaturePayload) => {
            payload = new Uint8Array(signaturePayload);
            signature = signPayload(secretKey, payload);
            const sig = flipByte === undefined ? signature : mutate(signature);
            return { signatureScVal: xdr.ScVal.scvBytes(sig) };
          },
          validUntil,
          NETWORK_PASSPHRASE,
        );
      }),
    );

  const auth = await signAll();
  if (signature.length === 0) throw new Error('no wallet auth entry found');

  // Enforcing simulation runs the real verify_sig_ml_dsa_65 check.
  const enforced = await server.simulateTransaction(await buildTx(auth), undefined, 'enforce');
  if (!rpc.Api.isSimulationSuccess(enforced)) {
    throw new Error('enforcing simulation failed: signature rejected on chain');
  }

  const finalAuth = flipByte === undefined ? auth : await signAll((s) => flipOneBit(s, flipByte));
  const tx = rpc
    .assembleTransaction(await buildTx(finalAuth), enforced)
    .build();
  tx.sign(feePayer);
  const cpu = enforced.transactionData.build().resources.instructions;
  return { tx, payloadHex: toHex(payload), signature, cpu };
}

log('5. submitting ML-DSA-65 transfer (1 XLM)');
const good = await prepare(undefined);
assert(good.signature.length === 3309, 'signature is 3309 bytes');
assert(
  verifyPayload(publicKey, Uint8Array.from(Buffer.from(good.payloadHex, 'hex')), good.signature),
  'signature verifies locally with our key',
);
let sent = await server.sendTransaction(good.tx);
if (sent.status === 'ERROR') throw new Error(`send failed: ${sent.status}`);
let res = await server.pollTransaction(sent.hash, { attempts: 40 });
if (res.status !== rpc.Api.GetTransactionStatus.SUCCESS) throw new Error(`tx ${res.status}: ${sent.hash}`);
log(`   tx https://stellar.expert/explorer/testnet/tx/${sent.hash}`);
log(`   payload ${good.payloadHex}`);
log(`   cpu ${good.cpu} instructions, fee ${res.resultXdr.feeCharged} stroops`);

const after = await balance(CONTRACT_ID);
assert(before - after === amount, 'contract balance fell by exactly 1 XLM');
assert((await balance(recipient.publicKey())) - recipientBefore === amount, 'recipient received exactly 1 XLM');

log('6. forged signature (one bit flipped) must fail');
const forged = await prepare(100);
sent = await server.sendTransaction(forged.tx);
if (sent.status === 'ERROR') {
  log('   rejected before ledgers (expected):', sent.status);
} else {
  res = await server.pollTransaction(sent.hash, { attempts: 40 });
  log(`   status ${res.status} (want FAILED)`);
  log(`   forged tx https://stellar.expert/explorer/testnet/tx/${sent.hash}`);
  if (res.status === rpc.Api.GetTransactionStatus.SUCCESS) throw new Error('DANGER: forged signature accepted');
}
assert((await balance(CONTRACT_ID)) === after, 'balance unchanged after forged attempt');

log(`\nRESULT: PASS - contract ${CONTRACT_ID} accepted an ML-DSA-65 authorization on testnet`);