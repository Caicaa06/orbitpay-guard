# 🛰️ OrbitPay Guard

**Hard spending caps for AI agents that pay for APIs — on Stellar.**

AI agents are starting to buy small things on their own: a data check here, a
research call there. The scary part for the human paying the bill is not the
payment, it is the *unbounded* payment — a buggy loop or a prompt-injected
agent draining a wallet one API call at a time.

OrbitPay Guard is a working demo of the guardrail: an x402-style paid API
(seller) plus a buyer agent that **checks a spending policy before it ever
signs** — max per request, daily cap, allowed asset + issuer, allowed payee,
allowed network, challenge expiry. Inside the caps, payment settles on Stellar
testnet and the API unlocks. Outside the caps, the agent refuses and logs why.
Every decision lands in a receipt log with the on-chain tx hash.

Built for **Stellar Hacks: Full Orbit** (Dec 2026).

## Run the demo (one command)

Requires Node 20+.

```bash
npm install
npm run demo
```

That will, on **Stellar testnet only** (friendbot funds, no real money):

1. Create issuer / seller / buyer accounts (secrets kept in a local
   `.orbitpay-state.json`, gitignored, mode 600).
2. Fund them via friendbot, add trustlines, issue 100 demo USDC to the buyer.
3. Start the seller API on `http://localhost:4021` (receipt dashboard at `/`).
4. Buyer agent purchases a **0.50 USDC** contract-check report — inside its
   policy (max 1.00/request, 2.00/day) — pays on testnet, seller verifies the
   payment on Horizon, report unlocks.
5. Buyer agent tries a **5.00 USDC** premium report — policy blocks it
   *before signing*. No transaction exists for the blocked purchase.

Run the policy tests:

```bash
npm test
```

## How it works

```
Buyer agent                     Seller API                  Stellar testnet
    |  GET /api/contract-check      |                              |
    |------------------------------>|  402 + challenge JSON        |
    |                               |  (price, asset, payee,       |
    |  policy check BEFORE signing  |   memo nonce, expiry)        |
    |  caps / allowlists / expiry   |                              |
    |--- payment tx (memo nonce) -------------------------------->|
    |  GET + x-payment-tx header    |                              |
    |------------------------------>|  verify on Horizon: payee,   |
    |                               |  asset, amount, memo         |
    |<------------------------------|  200 + report + tx proof     |
    receipt log (paid / blocked, with reasons + explorer link)
```

- `src/policy.js` — pure policy engine, exact 7-decimal integer comparisons,
  unit-tested (`test/policy.test.js`, 6 tests).
- `src/server.js` — seller: 402 challenges, Horizon payment verification,
  receipt dashboard.
- `src/buyer.js` — buyer agent: challenge → policy → pay → retry with proof.
- `src/stellar.js` — testnet accounts, friendbot, trustlines, payments.
- `src/receipts.js` — append-only JSONL receipt log + daily spend tracking.

## Honest scope / what is mocked

- **Demo asset:** the demo issues its own testnet asset with code `USDC` from a
  demo issuer account. It is **not Circle USDC**. The policy engine pins
  asset code **and issuer**, so production use is a one-line config change to
  the real issuer — and that pinning is exactly what stops an agent from being
  tricked into paying a look-alike asset.
- **x402-style, not the x402 facilitator protocol:** the 402 challenge /
  pay / retry-with-proof flow mirrors x402, but settlement is a direct Stellar
  payment verified via Horizon rather than through an x402 facilitator.
- The contract-check report itself is a stub verdict; the product being
  demonstrated is the payment guardrail, not the report.
- Testnet only. No mainnet keys, no real funds anywhere in this repo.

## Proof it runs (Stellar testnet)

From the 17 Dec 2026 demo run:

- Issue 100 demo USDC to buyer:
  https://stellar.expert/explorer/testnet/tx/f61b0f5d12d54b18c0055574b6b5748822ae8583a61609369799bc076d6ef8cc
- Buyer pays seller 0.50 USDC for the report (memo-nonce bound):
  https://stellar.expert/explorer/testnet/tx/a338686e709a1306778e2ef5fedf4b6f5e408192755e9899aeef9131ac10de44
- Blocked 5.00 purchase: no tx — refused by policy before signing
  (`price 5.00 exceeds max-per-request cap 1.00`).

Accounts (testnet): issuer
`GDEIYCP5PCOWGW4KRX5U65IBO5I2SUCE3S6WHGL32RKMZSTXDOOTZW4L`, seller
`GBGOZYUQTMKQO5OOKXW7UI3SZVJMS6YEEC6CMW6B7W4BQCZ42NWOAYN4`, buyer
`GCTQVCRKKVBOEFV7JQ3XRBEMUPMGKAUFTD55XEAF3LRKZV2PYS2JIGK3`.

## Who it is for

Freelancers and small teams letting an AI agent buy research, data checks and
tool calls with a hard budget: set the caps once, let the agent work, audit
the receipts. Sellers get paid per call without accounts or API-key billing.

## License

MIT
