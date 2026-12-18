# pq-ready notes

ML-DSA-65 kit for Stellar contract accounts on Protocol 30, CAP-87. Testnet only. Not a wallet, not a chain wide scanner.

## Check it

Node 22 or newer.

    npm install
    npm test
    node cli/pq-ready.js demo

Tests should pass 9 of 9. Demo ends with RESULT: PASS.

## Facts that cost time

1. Noble order is sign(message, secretKey) and verify(signature, message, publicKey).
2. Sizes: seed 32, public key 1952, expanded secret key 4032, signature 3309.
3. Pure ML-DSA over the raw 32 byte payload, empty context. Never prehash.
4. Noble curves does not export ML-DSA. Noble post quantum does.
5. Pay simulates twice. The first simulation undercounts ML-DSA verify cost.

## Proof

Contract CDHRXGDAC5AUSZT2VBHJ567OEEXJNKRTY42D2QMEM7JOKKED32UCVDWQ accepted a 100 XLM transfer authorized by ML-DSA-65, tx 2ac37642bad48cb45aba507e2b18d7f39c6a2bbc46f1ece8e900c61f57db4740. A forged signature with one bit flipped failed and moved no balance.

Reproduce with npm run e2e:testnet and MLDSA_SEED or MLDSA_SEED_FILE set to the seed that deployed that contract. Set CONTRACT_ID to use another contract.

## Rules

1. No claim without proof a reader can check: tx hash, test output, or command output.
2. No secrets in the repo. Seeds stay local and gitignored.
3. Do not claim classic account migration, chain wide scanning, or mainnet readiness.
