# pq-ready

ML-DSA-65 kit for Stellar contract accounts, with a structural audit for contract wasm. Built for Stellar Hacks Full Orbit. Testnet only.

Protocol 30 added ML-DSA verification to Soroban through CAP-87. A contract account can demand a post quantum signature before it spends. Network fees are still signed by a classic Ed25519 account.

This is not a chain wide scanner. Ledger keys do not say whether they are Ed25519 or ML-DSA, so accounts at risk cannot be counted from ledger data.

## Proof

One testnet proof, one contract. Contract CAWVJVVXWSM6VANWTBSGEOJYVMIAEXXYFLFLAC5ALIWQFZP6IC4UYXOJ paid 1 XLM in tx be41d98fc89ea4aaa696b5b047c78a4fbe6d69feda0abf116552b7e80ac8a44f, ledger 6300064. The spend was authorized by an ML-DSA-65 signature. https://stellar.expert/explorer/testnet/tx/be41d98fc89ea4aaa696b5b047c78a4fbe6d69feda0abf116552b7e80ac8a44f

Local checks back it up. Signing gives a 1952 byte public key and a 3309 byte signature. A tampered payload and a forged signature with one flipped bit both fail verify. The audit fails the old sample contract for having no ML-DSA import and passes the ML-DSA sample fetched from testnet by wasm hash.

The first gate run failed. Tx 062a1f39952ef04d70ec3b40138f6fd1c881e6e06f4dd8dba827c6246ea987e0 hit resource limit exceeded because the first simulation undercounted ML-DSA verify cost. Pay now simulates again with signed auth attached.

## Run it

Node 22 or newer. To build the account contract from source: Rust 1.100.1, Stellar CLI 30.0.1, target wasm32v1-none.

    npm install
    npm test
    node cli/pq-ready.js demo
    node cli/pq-ready.js audit samples/old-contract.wasm
    node cli/pq-ready.js audit samples/ml-dsa-account.wasm
    node cli/pq-ready.js init
    node cli/pq-ready.js pay

Init creates a seed and fee payer, funds the fee payer through friendbot, deploys the account contract, and funds it with 10 XLM. State stays in a gitignored folder, mode 600. Never commit it.

Pay sends 1 XLM from the contract account. Pass to and amount flags to change that.

## Audit

The audit parses the wasm import and custom sections.

1. ML-DSA import: crypto module c, exports A, B, C for ML-DSA-44, 65, 87. The testnet wasm imports c B.
2. Metadata and spec sections: reported as found.
3. W address handling and millisecond close time: runtime behavior, reported as cannot test.

A pass is a structural check, not a security certificate.

## Limits

1. Testnet only, not mainnet ready.
2. Envelope fee is Ed25519. ML-DSA authorizes the contract spend, which is what CAP-87 covers.
3. Classic G account migration is not live and not claimed.
4. No chain wide scanning.
5. Account contract is the official Stellar example, wasm hash 82eddaf7be4e8694f617255a058cd4d1d46ddbe91cdd4404f07cbc1546f3f936. No key rotation, recovery, or spending policy.
6. Signing uses noble post quantum, pure ML-DSA over the raw 32 byte payload, empty context.
7. Lose the seed and the contract account is stuck.
