# pq-ready

**A Stellar contract account that only spends when a post quantum signature says so.**

ML-DSA-65 kit for Stellar contract accounts, with a structural audit for contract wasm. Built for Stellar Hacks Full Orbit. Testnet only.

It is for teams shipping contract accounts on Protocol 30 who need to know whether their wasm can verify post quantum signatures, and whether the build holds up to an audit.

Protocol 30 added ML-DSA verification to Soroban through CAP-87. A contract account can demand a post quantum signature before it spends. Network fees are still signed by a classic Ed25519 account.

This is not a chain wide scanner. Ledger keys do not say whether they are Ed25519 or ML-DSA, so accounts at risk cannot be counted from ledger data. pq-ready works on your own account and your own wasm.

## 60 second judge quickstart

| What | Where |
|---|---|
| Contract account | `CA62NFM76E6AFO3Y2FH4PSOV4B2VH4VZDDQFW2LINHA7RKKH3ARXLILI` on Stellar testnet |
| Valid spend | [tx 1037a198](https://stellar.expert/explorer/testnet/tx/1037a198d8333ec213a5576b2f2af278cb5e47850eeb063db1e23d7699a4e127), ledger 6306326, 1 XLM paid |
| Forged spend | [tx eb97f036](https://stellar.expert/explorer/testnet/tx/eb97f036b69794115adbbc08a795623fa49b26397398b7c29b8726a96ffa2824), ledger 6306327, failed on chain |
| Run the tests | `npm install` then `npm test`, 11 tests |
| Audit a wasm | `node cli/pq-ready.js audit samples/ml-dsa-account.wasm` passes, the old sample fails |
| Full testnet run | `node cli/pq-ready.js init`, then `npm run e2e:testnet` |

## Proof, on chain

One contract, one run. The account held 10 XLM. A valid ML-DSA-65 signature paid out 1 XLM. Then one bit in the signature was flipped and the same spend was sent again. It failed, and the balance did not move.

| Case | Signature | Result | Transaction |
|---|---|---|---|
| Valid | ML-DSA-65, empty context | Paid 1 XLM, fee 17587 stroops | [1037a198](https://stellar.expert/explorer/testnet/tx/1037a198d8333ec213a5576b2f2af278cb5e47850eeb063db1e23d7699a4e127) |
| Forged | One bit flipped | Failed on chain, balance unchanged | [eb97f036](https://stellar.expert/explorer/testnet/tx/eb97f036b69794115adbbc08a795623fa49b26397398b7c29b8726a96ffa2824) |

Local checks back it up. Signing gives a 1952 byte public key and a 3309 byte signature. Tests cover tamper, wrong key, forged bit flip, and truncated signature.

## How it works

1. **Sign.** The CLI makes an ML-DSA-65 keypair and signs the raw 32 byte payload the contract expects, with empty context.
2. **Deploy.** Init creates a seed and a fee payer, funds the fee payer through friendbot, deploys the account contract, and funds it with 10 XLM.
3. **Spend.** Pay sends 1 XLM from the contract account. The envelope fee is Ed25519, but the spend itself only moves with a valid ML-DSA signature.
4. **Audit.** Point the audit at any contract wasm and it reports whether the wasm can verify ML-DSA signatures at all.

## Try it

Node 22 or newer.

    npm install
    npm test
    node cli/pq-ready.js demo
    node cli/pq-ready.js audit samples/old-contract.wasm
    node cli/pq-ready.js audit samples/ml-dsa-account.wasm
    node cli/pq-ready.js init
    node cli/pq-ready.js pay
    npm run e2e:testnet

State stays in a gitignored folder, mode 600. Never commit it. Pay sends 1 XLM by default. Pass to and amount flags to change that.

The e2e script reads the state init saved, sends 1 XLM with a valid ML-DSA signature, then sends a forged one with a flipped bit and checks that it fails and the balance stays put.

Contract source is in the contract folder, the official Stellar ml_dsa_account example. To build it you need Rust 1.100.1, Stellar CLI 30.0.1, and target wasm32v1-none, then run stellar contract build inside contract. Init deploys the wasm hash already on testnet. It does not upload a fresh build.

## Audit

The audit parses the wasm import and custom sections. It answers one question: can this contract verify post quantum signatures?

| Check | What it looks for | Sample result |
|---|---|---|
| ML-DSA import | Crypto module c, exports A, B, C for ML-DSA-44, 65, 87 | ML-DSA sample imports c B and passes. Old sample has no import and fails |
| Metadata and spec | Custom sections, reported as found | Reported for both samples |
| W address and close time | Runtime behavior a wasm scan cannot prove | Cannot test, said plainly instead of guessed |

A pass is a structural check, not a security certificate.

## Known limits

1. Testnet only, not mainnet ready.
2. Envelope fee is Ed25519. ML-DSA authorizes the contract spend, which is what CAP-87 covers.
3. Classic G account migration is not live and not claimed.
4. No chain wide scanning.
5. Account contract is the official Stellar example, wasm hash 82eddaf7be4e8694f617255a058cd4d1d46ddbe91cdd4404f07cbc1546f3f936. No key rotation, recovery, or spending policy.
6. Signing uses noble post quantum, pure ML-DSA over the raw 32 byte payload, empty context.
7. Lose the seed and the contract account is stuck.
8. A wasm hash identifies the code fetched at that moment. It does not prove a contract address will keep running that code, because the executable can change through an upgrade or an external reference.

## License

Apache 2.0. See LICENSE. The contract source in contract comes from the official Stellar soroban-examples repo under the same license.
