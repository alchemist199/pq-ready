# pq-ready

A command line kit for Stellar contract accounts that approve spending with ML-DSA-65 signatures.

Built for Stellar Hacks Full Orbit. Runs on Stellar testnet. Needs Node 22 or newer.
Docs site: https://alchemist199.github.io/pq-ready/

## Start here

Nothing to fund and no wallet needed for the local parts:

```bash
npm install
npm test
node cli/pq-ready.js demo
node cli/pq-ready.js audit samples/old-contract.wasm
node cli/pq-ready.js audit samples/ml-dsa-account.wasm
```

What you should see: 11 tests pass. The demo prints a 1952 byte public key and a 3309 byte signature, verifies it, then shows a tampered payload failing verification. The first audit fails with exit code 1 because that wasm cannot verify ML-DSA signatures. The second one passes.

## Commands

| Command | What it does | Network |
| --- | --- | --- |
| `demo` | Key sizes, one valid signature, one tampered payload | Local |
| `gen` | Derive an ML-DSA-65 keypair from a seed | Local |
| `sign` / `verify` | Sign a 32 byte payload and check signatures | Local |
| `audit <file.wasm>` | Inspect a contract wasm for ML-DSA support | Local |
| `init` | Create keys, deploy a contract account, fund it with 10 testnet XLM | Testnet |
| `pay` | Send 1 XLM out of the contract account, approved by ML-DSA | Testnet |
| `npm run e2e:testnet` | Valid spend, then a forged spend that must fail | Testnet |

## Why this exists

Stellar accounts sign with Ed25519 today. A large quantum computer is expected to break that kind of signature one day, although nobody can honestly give you a date. Protocol 30 already shipped the first piece of the answer for contract accounts: CAP-87 lets a Soroban contract verify ML-DSA signatures through a host function.

Stellar also ships an example contract that uses it. What was missing was the glue a builder actually touches: deriving keys the right way, deploying an account, getting a spend authorized, checking that a forged signature really gets rejected, and asking whether a wasm build can verify these signatures at all. pq-ready is that glue, kept deliberately small.

One idea I dropped on purpose: scanning the whole network and flagging exposed accounts. Ledger data does not tell you whether a public key is Ed25519 or ML-DSA, and network signatures are still Ed25519, so a scanner would produce confident numbers from nothing. This kit only works on your own account and your own wasm, where the answer can actually be checked.

## How a spend gets approved

```text
32 byte seed
  -> ML-DSA-65 keypair (public key 1952 bytes)
  -> sign the raw 32 byte auth payload, empty context (signature 3309 bytes)
  -> Soroban calls __check_auth on the contract account
  -> host verifies the signature through CAP-87
  -> valid: the transfer runs. anything else: authorization fails
```

Two details in the CLI matter more than they look:

Signing is pure ML-DSA-65 over the raw payload with an empty context. That is exactly what the contract verifies. A signature made with a different context or over a hashed payload will not pass, and the tests cover the tampered payload, wrong key, flipped bit, and truncated signature cases.

`pay` simulates the transaction twice. The first simulation records authorization with an empty signature, so it undercounts the cost of ML-DSA verification. My first testnet attempt failed on chain with a resource limit error for exactly that reason. The second simulation attaches the signed auth entry, so the real cost is counted before anything is sent.

The account that pays the network fee is a classic Ed25519 account created during `init` and funded through friendbot. It signs the transaction envelope and pays postage, but it cannot touch the contract account funds. Only the ML-DSA signature can approve a spend. That split is the honest scope of CAP-87 today, so this README does not call the whole transaction post quantum.

## A run you can inspect

This is from my own testnet run, not a mock:

| Item | Value |
| --- | --- |
| Contract account | `CA62NFM76E6AFO3Y2FH4PSOV4B2VH4VZDDQFW2LINHA7RKKH3ARXLILI` |
| Funded with | 10 XLM |
| Wasm hash | `82eddaf7be4e8694f617255a058cd4d1d46ddbe91cdd4404f07cbc1546f3f936` |
| Valid signature | [1 XLM paid, ledger 6306326, fee 17587 stroops](https://stellar.expert/explorer/testnet/tx/1037a198d8333ec213a5576b2f2af278cb5e47850eeb063db1e23d7699a4e127) |
| One bit flipped | [Failed on chain, ledger 6306327, balance unchanged](https://stellar.expert/explorer/testnet/tx/eb97f036b69794115adbbc08a795623fa49b26397398b7c29b8726a96ffa2824) |

Same contract, same amount, back to back ledgers. The only difference between the two transactions is one bit in the signature. You can repeat the same check with `init`, `pay`, and the e2e script, which asserts the forged spend fails and the balance stays where it was.

## Auditing a wasm

Point the audit at any contract wasm. It parses the import section and the custom sections itself instead of trusting file names or metadata claims:

```bash
node cli/pq-ready.js audit path/to/contract.wasm
```

It checks whether the build imports an ML-DSA verify host function (the 44, 65, or 87 variant), and whether the contract metadata and spec sections are present. Two checks always report `cannot test`: W address handling and millisecond close time are runtime behavior, and a binary scan cannot prove them. Guessing would be worse than saying so.

Read a pass narrowly. It means the build can verify post quantum signatures. It does not mean the contract is safe, well designed, or ready for mainnet. The two samples in this repo show both outcomes: `samples/old-contract.wasm` (16271 bytes, 31 imports) fails, `samples/ml-dsa-account.wasm` (3464 bytes, 8 imports) passes.

## About the contract

The account contract in `contract/` is the official Stellar `ml_dsa_account` example, kept as is under the same Apache 2.0 license. Rewriting it to look original would have made the project worse. Built with Rust 1.100.1, Stellar CLI 30.0.1, and the `wasm32v1-none` target (`stellar contract build` inside `contract/`), it produces the same wasm hash listed above. `init` deploys that hash from testnet instead of uploading a fresh build.

What I wrote is everything around it: the signer in `src/signer.js`, the CLI in `cli/pq-ready.js`, the wasm parser in `src/audit.js`, and the forged signature proof in `scripts/e2e-testnet.mjs`. The example shows the host function works. The kit shows a builder can go from a fresh seed to a spend that only a post quantum signature can approve, and can test the failure case too.

## Limits, plainly

- Testnet only. Nothing here is mainnet ready, and nothing in this repo claims otherwise.
- The fee envelope is Ed25519. ML-DSA approves the contract spend, which is what CAP-87 covers.
- Classic G accounts cannot migrate with this. It is for contract accounts, and classic migration is not live yet.
- No network wide scanning, for the reason given above.
- One owner key. No rotation, no recovery, no spending policy. Lose the seed and the contract account is stuck, so back it up.
- Signing uses the noble post quantum library. Swap in your own if your stack needs a different one, as long as it signs the raw payload with an empty context.
- A wasm hash identifies the code at the moment it was fetched. A contract address can later point at different code through an upgrade or an external reference, so a hash alone is not a permanent guarantee.
- State from `init` contains secrets. It lives in a gitignored folder with mode 600. Never commit it.

## Repo layout

```text
cli/       demo, gen, init, pay, audit, sign, verify
src/       ML-DSA-65 signer and the wasm audit parser
contract/  official Stellar ml_dsa_account example and its tests
samples/   one wasm that passes the audit, one that fails
scripts/   testnet e2e with the forged signature check
test/      11 JavaScript tests: signer, audit, forged signatures
docs/      the docs site published with GitHub Pages
```

## License

Apache 2.0, see LICENSE. The contract source comes from the official Stellar soroban-examples repository under the same license.
