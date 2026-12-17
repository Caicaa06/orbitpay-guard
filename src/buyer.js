// Buyer agent: fetches a 402 challenge, runs the policy check BEFORE signing,
// pays on Stellar testnet only if allowed, then retries with payment proof.
import { evaluateChallenge } from "./policy.js";
import { paySeller, explorerTx } from "./stellar.js";
import { logReceipt, spentToday } from "./receipts.js";

export async function buyResource({ baseUrl, path, buyerSecret, asset, policy }) {
  const first = await fetch(`${baseUrl}${path}`);
  if (first.status !== 402) {
    throw new Error(`expected 402 challenge, got ${first.status}`);
  }
  const { challenge } = await first.json();

  const decision = evaluateChallenge(challenge, policy, spentToday());
  if (!decision.allowed) {
    logReceipt({
      resource: path,
      price: challenge.price,
      decision: "blocked",
      reasons: decision.reasons,
      payee: challenge.payee,
    });
    return { status: "blocked", challenge, reasons: decision.reasons };
  }

  const payment = await paySeller(
    buyerSecret,
    challenge.payee,
    asset,
    challenge.price,
    challenge.memo,
  );
  const retry = await fetch(`${baseUrl}${path}`, {
    headers: { "x-payment-tx": payment.hash, "x-payment-memo": challenge.memo },
  });
  const body = await retry.json();
  if (retry.status !== 200) {
    throw new Error(`paid but seller rejected proof: ${JSON.stringify(body)}`);
  }

  logReceipt({
    resource: path,
    price: challenge.price,
    decision: "paid",
    payee: challenge.payee,
    txHash: payment.hash,
    explorer: explorerTx(payment.hash),
  });
  return { status: "paid", challenge, txHash: payment.hash, body };
}
