# pq-ready

![Stellar Hacks Full Orbit](https://img.shields.io/badge/Stellar%20Hacks-Full%20Orbit-black)
![Protocol 30](https://img.shields.io/badge/Protocol-30-blue)
![tests](https://img.shields.io/badge/tests-11%20passing-brightgreen)
![live on Stellar testnet](https://img.shields.io/badge/live-Stellar%20testnet-orange)
![license](https://img.shields.io/github/license/alchemist199/pq-ready)

**A Stellar contract account that only spends when a post quantum signature says so.**

Ed25519 is the signature Stellar accounts use today. It is also the kind of signature a large quantum computer is expected to break one day. Nobody honest can tell you that day. What I can tell you is that Protocol 30 already landed, CAP-87 already lets a Soroban contract verify ML-DSA signatures, and almost nobody has built the small tooling around it. pq-ready is that tooling: sign, deploy, spend, and audit, in one CLI, proven on testnet.

> **What it means for your money.** Your XLM sits in a contract account, not a classic account. The contract holds one ML-DSA-65 public key. To move 1 XLM out, the spend has to carry a valid ML-DSA-65 signature over the exact payload. Flip one bit in that signature and the same spend fails on chain, and the balance does not move. That is not a claim in this README. It is two transactions, one ledger apart, linked below.

**Live on Stellar testnet now.** Contract account `CA62NFM76E6AFO3Y2FH4PSOV4B2VH4VZDDQFW2LINHA7RKKH3ARXLILI` held 10 XLM. A valid ML-DSA-65 signature paid out 1 XLM in ledger 6306326. The forged copy, one bit flipped, failed in ledger 6306327.

[The valid spend](https://stellar.expert/explorer/testnet/tx/1037a198d8333ec213a5576b2f2af278cb5e47850eeb063db1e23d7699a4e127) · [The forged spend](https://stellar.expert/explorer/testnet/tx/eb97f036b69794115adbbc08a795623fa49b26397398b7c29b8726a96ffa2824) · [Check it yourself](#check-it-yourself-in-90-seconds) · [Known limits](#known-limits)

### Why I built this

My first idea was a scanner. Scan every account on Stellar, flag the ones still on Ed25519, count how exposed the network is. It sounds like the obvious product. It is also impossible, and I killed it before building it: public keys on the ledger do not say whether they are Ed25519 or ML-DSA, and network signatures are still Ed25519. A scanner would have printed confident numbers built on nothing.

What is real is narrower and more useful. Protocol 30 gives contract accounts a post quantum lock through CAP-87. Stellar ships an official example contract that uses it. But an example is not a kit. There was no small tool that takes you from a fresh seed to a deployed account, a real spend, a forged spend that fails, and an audit of your own wasm. So I built that, and I kept the claim exactly as wide as the proof.

pq-ready is for teams shipping contract accounts and wallets on Stellar who want to touch ML-DSA today, while it is still new, instead of reading about it. It works on your own account and your own wasm. It does not scan the chain, and it does not pretend to.

### What pq-ready does that the example alone does not

- **It signs.** The CLI derives an ML-DSA-65 keypair from a 32 byte seed and signs the raw 32 byte payload the contract expects, pure ML-DSA with empty context, the way CAP-87 verification wants it. Public key 1952 bytes, signature 3309 bytes. Those sizes are part of the wire format, and the tests pin them.
- **It deploys.** One command creates the seed, creates an Ed25519 fee payer, funds it through friendbot, deploys the account contract from the wasm hash already on testnet, and funds the contract account with 10 XLM. State, including both secrets, stays in a gitignored folder with mode 600.
- **It spends, and it proves the lock.** Pay moves XLM out of the contract account authorized by the ML-DSA signature only. The e2e script then flips one bit in the signature, sends the same spend again, and checks that it fails and the balance stays put. A lock you have never tried to pick is a hope, not a lock.
- **It audits your wasm.** Point the audit at any contract wasm and it parses the import and custom sections itself, then answers one question: can this build verify post quantum signatures at all? The old sample fails. The ML-DSA sample passes. Two runtime checks report cannot test instead of guessing.
- **It says what it cannot do.** Testnet only. The envelope fee is still Ed25519. Classic account migration is not live and not claimed. The limits section below is part of the product, not fine print.

### What the evidence shows

1. **The lock holds on chain, not just in unit tests.** A valid signature paid 1 XLM, fee 17587 stroops, ledger 6306326. One flipped bit failed in the next ledger and the balance did not move. Both transactions are linked at the top and in the proof table below.
2. **The signer matches the contract.** Signing is pure ML-DSA-65 over the raw 32 byte payload with empty context. Tests cover the roundtrip, a tampered payload, the wrong key, a forged bit flip, a truncated signature, and deterministic keys from a seed. Eleven tests, all passing.
3. **The audit reads the binary, not the marketing.** It parses wasm imports and custom sections directly. The ML-DSA sample, 3464 bytes and 8 imports, imports the ML-DSA-65 host function and passes. The old sample, 16271 bytes and 31 imports, has no such import and fails with exit code 1.
4. **The contract source rebuilds to the same wasm.** The account contract in this repo is the official Stellar example. Built with the toolchain below, it produces the same wasm hash that is deployed on testnet, `82eddaf7be4e8694f617255a058cd4d1d46ddbe91cdd4404f07cbc1546f3f936`. Init deploys that hash. It does not upload a fresh build, and this README does not claim it does.
5. **The fee is not post quantum, and the README says so first.** Think of it as a letter. The pay order inside is signed with ML-DSA. The envelope that pays postage is signed with Ed25519. CAP-87 covers the order. Anyone who tells you the whole transaction is post quantum today is overselling.

### Every Stellar feature it uses

| Stellar feature | What pq-ready does with it | Where |
|---|---|---|
| CAP-87 ML-DSA verification, Protocol 30 | The contract account checks every spend with the ML-DSA-65 host function before it authorizes | `contract/src/lib.rs` |
| Custom account interface | The contract implements the account auth entry point, so a spend from its address triggers signature checking | `contract/src/lib.rs` |
| Soroban auth payload | The CLI signs the raw 32 byte payload with empty context, exactly what the contract verifies | `src/signer.js`, `cli/pq-ready.js` |
| Stellar Asset Contract transfer | Pay moves native XLM out of the contract account through the SAC | `cli/pq-ready.js` |
| Testnet RPC simulation | Pay simulates twice, the second time with the signed auth attached, so the ML-DSA verify cost is counted before sending | `cli/pq-ready.js` |
| Friendbot | Init funds the fresh fee payer so a new user needs nothing but Node | `cli/pq-ready.js` |
| Wasm imports and custom sections | The audit parses them to find the ML-DSA host import and the contract metadata and spec sections | `src/audit.js` |

### Measured

| What | Measured |
|---|---|
| Valid spend on testnet | 1 XLM paid, ledger 6306326, fee 17587 stroops, about 0.0018 XLM |
| Forged spend, one bit flipped | Failed on chain, ledger 6306327, balance unchanged |
| ML-DSA-65 public key | 1952 bytes |
| ML-DSA-65 signature | 3309 bytes |
| Seed | 32 bytes, keys derive deterministically from it |
| Account contract wasm | 3464 bytes, 8 imports, hash `82eddaf7be4e8694f617255a058cd4d1d46ddbe91cdd4404f07cbc1546f3f936` |
| Old sample wasm | 16271 bytes, 31 imports, audit verdict fail, exit code 1 |
| JavaScript tests | 11 of 11 passing |
| Contract tests | 4 cases: valid signature, other key, other payload, non empty context |

### Check it yourself in 90 seconds

Node 22 or newer. No wallet, no keys of your own, nothing to fund.

    npm install
    npm test
    node cli/pq-ready.js demo
    node cli/pq-ready.js audit samples/old-contract.wasm
    node cli/pq-ready.js audit samples/ml-dsa-account.wasm

The demo prints the key and signature sizes, verifies a signature, then shows a tampered payload failing. The first audit fails, because that build cannot check post quantum signatures. The second passes. Then open the two transaction links at the top: one paid, one forged and failed, one ledger apart.

To run the whole loop yourself on testnet:

    node cli/pq-ready.js init
    node cli/pq-ready.js pay
    npm run e2e:testnet

Init deploys your own contract account and funds it with 10 testnet XLM. Pay sends 1 XLM authorized by your ML-DSA signature. The e2e script sends a valid spend, then a forged one, and checks the forged one fails with the balance unchanged. Your state file holds secrets. It is gitignored and mode 600. Never commit it, and back up the seed: lose it and the contract account is stuck.

### For the judges

| Judged on | Where to see it |
|---|---|
| Working product | One contract, one run, two transactions linked at the top. Init, pay, and the e2e forged check run from a fresh clone with only Node installed |
| Innovation | CAP-87 landed with Protocol 30, so ML-DSA account auth is new ground on Stellar. pq-ready is a kit around it, not another copy of the example: signer, deploy, spend, forged proof, and a wasm audit in one CLI |
| Market fit | Teams shipping contract accounts and wallets who need to know whether their build can verify post quantum signatures, and want a working account to learn from. Narrower than every crypto user, and honest about it |
| Code quality | Eleven JavaScript tests, four contract test cases, a parser that reads wasm directly, and a limits section that names what is not proven. The audit reports cannot test where a scan cannot know |

### How it runs

The account contract stores one ML-DSA-65 public key. When a transaction tries to spend from the contract address, Soroban calls the contract auth entry point with the payload and the signature. The contract asks the host to verify the signature through CAP-87. Valid, the spend proceeds. Anything else, authorization fails and nothing moves.

Off chain, the CLI does the unglamorous parts correctly. It derives keys from the seed, signs the exact payload, and simulates the transaction twice. The second simulation matters: the first one records auth with an empty signature and undercounts the cost of ML-DSA verification, which failed on chain with a resource limit in the first gate run. Simulating again with the signed auth attached is the fix, and it is in the code with a comment saying why.

The fee payer is a classic Ed25519 account that pays the network fee and signs the envelope. It cannot spend the contract account funds. Only the ML-DSA signature can do that. That split is exactly the scope of CAP-87 today.

## Live on Stellar testnet

| What | Value |
|---|---|
| Contract account | `CA62NFM76E6AFO3Y2FH4PSOV4B2VH4VZDDQFW2LINHA7RKKH3ARXLILI` |
| Network | Stellar testnet |
| Wasm hash | `82eddaf7be4e8694f617255a058cd4d1d46ddbe91cdd4404f07cbc1546f3f936` |
| Funded with | 10 XLM |
| Valid spend | [tx 1037a198](https://stellar.expert/explorer/testnet/tx/1037a198d8333ec213a5576b2f2af278cb5e47850eeb063db1e23d7699a4e127), ledger 6306326, 1 XLM paid, fee 17587 stroops |
| Forged spend | [tx eb97f036](https://stellar.expert/explorer/testnet/tx/eb97f036b69794115adbbc08a795623fa49b26397398b7c29b8726a96ffa2824), ledger 6306327, failed, balance unchanged |

### Two signatures, one spend

| Case | Signature | Result | Transaction |
|---|---|---|---|
| Valid | ML-DSA-65, empty context | Paid 1 XLM | [1037a198](https://stellar.expert/explorer/testnet/tx/1037a198d8333ec213a5576b2f2af278cb5e47850eeb063db1e23d7699a4e127) |
| Forged | One bit flipped | Failed on chain, balance unchanged | [eb97f036](https://stellar.expert/explorer/testnet/tx/eb97f036b69794115adbbc08a795623fa49b26397398b7c29b8726a96ffa2824) |

Same contract, same amount, same run. The only difference is one bit. That is the whole pitch, and it fits in one table because it actually happened.

## Why build it now

Post quantum migration is the kind of work that is cheap early and painful late. Accounts, wallets, and signing libraries take time to change, and the time to learn a new signature scheme is before you need it under pressure. Stellar has already done its part for contract accounts: the verification lives in the protocol, through CAP-87. What is missing is the layer builders actually touch. pq-ready is a small, honest version of that layer, built while the ground is still new.

### Is this just the official example?

The contract is, and this README says so wherever the contract comes up. The account contract source in this repo is the official Stellar ml_dsa_account example, under the same Apache 2.0 license, and it rebuilds to the deployed wasm hash. Rewriting it to look original would have made the project worse, not better.

What is mine is everything around it: the signer with the exact payload and context rules, the init and pay flow with the double simulation fix, the e2e script that forges a signature and checks the failure, and the wasm audit that parses imports and custom sections and admits what it cannot test. The example proves the host function works. pq-ready proves a builder can use it end to end.

### Won't the audit just say pass to everything?

No. It fails the old sample in this repo, with exit code 1, because that build has no ML-DSA host import. A pass means the wasm imports the ML-DSA verify function and carries its metadata and spec sections. It does not mean the contract is safe, well designed, or ready for mainnet. Two checks, W address handling and millisecond close time, are runtime behavior a binary scan cannot prove, so the audit prints cannot test for them every time. An audit that guesses is worse than no audit.

## The audit, honestly

| Check | What it looks for | Sample result |
|---|---|---|
| ML-DSA host function import | Crypto module exports for ML-DSA-44, 65, and 87 | ML-DSA sample imports the 65 function and passes. Old sample has no import and fails |
| Contract metadata section | Build tooling markers in the custom sections | Found in both samples |
| Contract spec section | The contract interface description | Found in both samples |
| W address handling | Runtime address parsing | Cannot test from a wasm scan |
| Millisecond close time | Runtime timestamp handling | Cannot test from a wasm scan |

A pass is a structural check, not a security certificate. It answers whether a build can verify post quantum signatures at all. Whether it should, and whether the rest of the contract deserves trust, is still your job.

## How it works

- **Signer** (`src/signer.js`) derives ML-DSA-65 keys from a 32 byte seed with the noble post quantum library, signs the raw 32 byte payload with empty context, and pins every size the contract expects.
- **CLI** (`cli/pq-ready.js`) runs demo, gen, init, pay, audit, sign, and verify. Init deploys and funds the account. Pay simulates twice, signs the auth entry, and sends the spend.
- **Audit** (`src/audit.js`) parses the wasm binary directly: imports, custom sections, and the checks in the table above.
- **Contract** (`contract/`) is the official Stellar example account. It stores the owner public key and verifies each spend through CAP-87.
- **E2E proof** (`scripts/e2e-testnet.mjs`) reads the state init saved, sends a valid spend, then a forged one, and asserts the failure and the unchanged balance.

To build the contract yourself you need Rust 1.100.1, Stellar CLI 30.0.1, and the wasm32v1-none target, then run stellar contract build inside the contract folder. The result matches the deployed wasm hash. Init deploys the hash already on testnet rather than uploading a fresh build.

## Known limits

1. Testnet only. Not mainnet ready, and not presented as mainnet ready anywhere in this repo.
2. The envelope fee is Ed25519. ML-DSA authorizes the contract spend, which is what CAP-87 covers. The transaction as a whole is not post quantum.
3. Classic G account migration is not live and not claimed. This kit is for contract accounts.
4. No chain wide scanning. Ledger data cannot tell Ed25519 keys from ML-DSA keys, so pq-ready only works on your own account and your own wasm.
5. The account contract is the official Stellar example. It has one owner key, no key rotation, no recovery, and no spending policy.
6. Signing uses the noble post quantum library, pure ML-DSA over the raw 32 byte payload, empty context. Bring your own signing library if your stack needs one.
7. Lose the seed and the contract account is stuck. There is no recovery path in this kit.
8. A wasm hash identifies the code fetched at that moment. It does not prove a contract address will keep running that code, because the executable can change through an upgrade or an external reference.
9. The audit is structural. A pass is not a security certificate, and two of its checks report cannot test by design.

## Repository

| Path | What is there |
|---|---|
| `cli/` | The pq-ready command line: demo, gen, init, pay, audit, sign, verify |
| `src/` | The ML-DSA-65 signer and the wasm audit parser |
| `contract/` | The official Stellar ml_dsa_account example source and its tests |
| `samples/` | Two wasm files for the audit: one that passes, one that fails |
| `scripts/` | The testnet e2e proof with the forged signature check |
| `test/` | Eleven JavaScript tests for the signer, the audit, and forged signatures |

## License

Apache 2.0. See LICENSE. The contract source in the contract folder comes from the official Stellar soroban-examples repo under the same license.
