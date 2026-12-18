# Working notes

Commands: npm test, node cli/pq-ready.js demo, init, pay, audit with a wasm path.

Details that cost time before, so they are written down:

1. Noble order is sign(message, secretKey) and verify(signature, message, publicKey). Message first.
2. Sizes: seed 32, public key 1952, expanded secret key 4032, signature 3309. Back up the seed.
3. Pure ML-DSA over the raw 32 byte payload, empty context. Never prehash.
4. Pay must simulate twice. The first simulation undercounts ML-DSA verify cost and the tx dies with resource limit exceeded. Simulate again with signed auth attached.
5. Audit import names: crypto module c, exports A B C for ML-DSA-44, 65, 87. Verified against testnet wasm, which imports c B.
6. No secrets in the repo. State lives in the gitignored local folder, mode 600.
7. Do not claim chain wide scanning, classic account migration, or mainnet readiness. None of those are true here.
8. Every claim needs proof a reader can check: a tx hash, a test name, or command output.
9. Toolchain for building the account contract: Rust 1.100.1, Stellar CLI 30.0.1, target wasm32v1-none. The wrong target gives a missing core crate error.
10. E2E script notes: buildTx stays async, auth is added once and never spread twice, friendbot refuses to fund an account that already has its starting balance.
