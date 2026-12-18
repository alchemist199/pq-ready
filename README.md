# pq-ready

ML-DSA-65 kit for Stellar contract accounts, with a structural audit for contract wasm. Built for Stellar Hacks Full Orbit. Testnet only.

It is for teams shipping contract accounts on Protocol 30 who need to know whether their wasm can verify post quantum signatures and whether the build holds up to an audit.

Protocol 30 added ML-DSA verification to Soroban through CAP-87. A contract account can demand a post quantum signature before it spends. Network fees are still signed by a classic Ed25519 account.

This is not a chain wide scanner. Ledger keys do not say whether they are Ed25519 or ML-DSA, so accounts at risk cannot be counted from ledger data.

## Proof

One contract, one run. Contract CA62NFM76E6AFO3Y2FH4PSOV4B2VH4VZDDQFW2LINHA7RKKH3ARXLILI paid 1 XLM in tx 1037a198d8333ec213a5576b2f2af278cb5e47850eeb063db1e23d7699a4e127, ledger 6306326, fee 17587 stroops. The spend was authorized by an ML-DSA-65 signature with empty context. https://stellar.expert/explorer/testnet/tx/1037a198d8333ec213a5576b2f2af278cb5e47850eeb063db1e23d7699a4e127

The same run flipped one bit in the signature and sent it again. That tx failed on chain and the balance did not move: eb97f036b69794115adbbc08a795623fa49b26397398b7c29b8726a96ffa2824, ledger 6306327. https://stellar.expert/explorer/testnet/tx/eb97f036b69794115adbbc08a795623fa49b26397398b7c29b8726a96ffa2824

Local checks back it up. Signing gives a 1952 byte public key and a 3309 byte signature. Tests cover tamper, wrong key, forged bit flip, and truncated signature. The audit fails the old sample contract for having no ML-DSA import and passes the ML-DSA sample fetched from testnet by wasm hash. W address and millisecond close time stay cannot test, because a wasm scan cannot prove runtime behavior.

## Run it

Node 22 or newer. Contract source is in contract, the official Stellar ml_dsa_account example. To build it: Rust 1.100.1, Stellar CLI 30.0.1, target wasm32v1-none, then run stellar contract build inside contract. Init deploys the wasm hash already on testnet, it does not upload a fresh build.

    npm install
    npm test
    node cli/pq-ready.js demo
    node cli/pq-ready.js audit samples/old-contract.wasm
    node cli/pq-ready.js audit samples/ml-dsa-account.wasm
    node cli/pq-ready.js init
    node cli/pq-ready.js pay
    npm run e2e:testnet

Init creates a seed and fee payer, funds the fee payer through friendbot, deploys the account contract, and funds it with 10 XLM. State stays in a gitignored folder, mode 600. Never commit it.

Pay sends 1 XLM from the contract account. Pass to and amount flags to change that.

The e2e script reads the state init saved, sends 1 XLM with a valid ML-DSA signature, then sends a forged one with a flipped bit and checks that it fails and the balance stays put.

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
8. A wasm hash identifies the code fetched at that moment. It does not prove a contract address will keep running that code, because the executable can change through an upgrade or an external reference.

## License

Apache 2.0. See LICENSE. The contract source in contract comes from the official Stellar soroban-examples repo under the same license.
