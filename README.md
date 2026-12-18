# pq-ready

ML-DSA-65 kit for Stellar contract accounts, with a structural audit for contract wasm. Built for Stellar Hacks Full Orbit. Testnet only.

Protocol 30 added ML-DSA verification to Soroban through CAP-87. A contract account can demand a post quantum signature before it spends. Network fees are still signed by a classic Ed25519 account.

This is not a chain wide scanner. Ledger keys do not say whether they are Ed25519 or ML-DSA, so accounts at risk cannot be counted from ledger data.

## Proof

1. Local signing: public key 1952 bytes, signature 3309 bytes, verify true, tampered payload verify false.
2. Testnet spend authorized by ML-DSA only. Contract CAWVJVVXWSM6VANWTBSGEOJYVMIAEXXYFLFLAC5ALIWQFZP6IC4UYXOJ paid 1 XLM in tx be41d98fc89ea4aaa696b5b047c78a4fbe6d69feda0abf116552b7e80ac8a44f, ledger 6300064. https://stellar.expert/explorer/testnet/tx/be41d98fc89ea4aaa696b5b047c78a4fbe6d69feda0abf116552b7e80ac8a44f
3. CLI from scratch on 18 Dec 2026: init deployed CA62NFM76E6AFO3Y2FH4PSOV4B2VH4VZDDQFW2LINHA7RKKH3ARXLILI in tx 82a3a12228ca98ead1dbc6d4ffa26fbe20916c66df0497702b94928225bf56c3, funded 10 XLM in tx 762beb42e5d06c2eed1e3ae337ae2d46c54009fb08ee1c9765f49bdf6cdd822a, pay sent 1 XLM twice in tx 17d5284f8f209a057ffbe34aafc4c5ddad26c68075d12263829e030e192bc859 and tx 4c0cf11074c3cecae06e99ebd6d052082b8c8934c2281f41deaf3a6f9e9269f4.
4. Audit: the old sample contract fails with no ML-DSA import. The ML-DSA sample, fetched from testnet by wasm hash, passes.
5. Forged signature rejected. Contract CDHRXGDAC5AUSZT2VBHJ567OEEXJNKRTY42D2QMEM7JOKKED32UCVDWQ paid 100 XLM in tx 2ac37642bad48cb45aba507e2b18d7f39c6a2bbc46f1ece8e900c61f57db4740, and a signature with one bit flipped failed and moved no balance. Run it with npm run e2e:testnet and the seed that deployed that contract.

One gate run failed first. Tx 062a1f39952ef04d70ec3b40138f6fd1c881e6e06f4dd8dba827c6246ea987e0 hit resource limit exceeded because the first simulation undercounted ML-DSA verify cost. Pay now simulates again with signed auth attached.

## Run it

Node 22 or newer.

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
