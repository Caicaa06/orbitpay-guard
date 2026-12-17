// Seller: a paid API protected by an x402-style 402 challenge on Stellar testnet.
// GET  /api/contract-check?address=...        -> 402 + payment challenge JSON
// GET  /api/contract-check?address=... with header x-payment-tx: <hash>
//                                             -> verifies payment on Horizon, returns report
// GET  /api/premium-report                    -> same flow, higher price (demo of cap blocking)
// GET  /receipts                              -> receipt log JSON
// GET  /                                      -> tiny dashboard
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { Keypair } from "@stellar/stellar-sdk";
import { loadOrCreateAccounts, verifyPayment, explorerTx } from "./stellar.js";
import { readReceipts } from "./receipts.js";

export function createSellerServer({ sellerPublicKey, assetIssuer }) {
  const pending = new Map(); // nonce -> challenge

  function challenge(price) {
    const nonce = randomBytes(8).toString("hex");
    const c = {
      scheme: "orbitpay-x402-style",
      network: "stellar-testnet",
      price,
      assetCode: "USDC",
      assetIssuer,
      payee: sellerPublicKey,
      memo: `op-${nonce}`,
      expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
    };
    pending.set(c.memo, c);
    return c;
  }

  const prices = { "/api/contract-check": "0.50", "/api/premium-report": "5.00" };

  return createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    const send = (code, body, type = "application/json") => {
      res.writeHead(code, { "content-type": type });
      res.end(type === "application/json" ? JSON.stringify(body, null, 2) : body);
    };

    if (url.pathname === "/") {
      return send(200, readFileSync(new URL("../public/index.html", import.meta.url), "utf8"), "text/html");
    }
    if (url.pathname === "/receipts") return send(200, readReceipts());

    const price = prices[url.pathname];
    if (!price) return send(404, { error: "not found" });

    const txHash = req.headers["x-payment-tx"];
    const memo = req.headers["x-payment-memo"];
    if (!txHash) {
      return send(402, {
        error: "payment required",
        challenge: challenge(price),
        how: "Pay the challenge on Stellar testnet, then retry with headers x-payment-tx and x-payment-memo.",
      });
    }

    const c = pending.get(memo);
    if (!c) return send(400, { error: "unknown or expired payment memo" });
    const verdict = await verifyPayment(txHash, {
      payee: c.payee,
      assetCode: c.assetCode,
      assetIssuer: c.assetIssuer,
      minAmount: c.price,
      memo: c.memo,
    });
    if (!verdict.ok) return send(402, { error: `payment not verified: ${verdict.reason}` });
    pending.delete(memo);

    return send(200, {
      report: {
        subject: url.searchParams.get("address") ?? "demo-subject",
        verdict: "no red flags found in demo check",
        checkedAt: new Date().toISOString(),
      },
      payment: { txHash, amount: verdict.amount, explorer: explorerTx(txHash) },
    });
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const accounts = loadOrCreateAccounts();
  const sellerPublicKey = Keypair.fromSecret(accounts.seller).publicKey();
  const assetIssuer = Keypair.fromSecret(accounts.issuer).publicKey();
  const port = Number(process.env.PORT ?? 4021);
  createSellerServer({ sellerPublicKey, assetIssuer }).listen(port, () =>
    console.log(`OrbitPay Guard seller on http://localhost:${port} (payee ${sellerPublicKey})`),
  );
}
