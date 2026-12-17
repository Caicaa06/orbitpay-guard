// OrbitPay Guard policy engine.
// Pure functions: given a payment challenge and the agent's spending policy,
// decide BEFORE any signing happens whether the payment may proceed.

export const DEFAULT_POLICY = {
  maxPerRequest: "1.00", // demo-USDC
  dailyCap: "2.00",
  allowedNetworks: ["stellar-testnet"],
  allowedAssets: [], // filled with {code, issuer} at runtime
  allowedPayees: [], // filled with seller public key at runtime
};

function toStroops(amount) {
  // Stellar amounts have 7 decimal places. Compare as integers to avoid float bugs.
  const [whole, frac = ""] = String(amount).split(".");
  return BigInt(whole) * 10_000_000n + BigInt((frac + "0000000").slice(0, 7));
}

export function evaluateChallenge(challenge, policy, spentToday = "0") {
  const reasons = [];

  if (!policy.allowedNetworks.includes(challenge.network)) {
    reasons.push(`network ${challenge.network} is not allowed`);
  }
  const assetOk = policy.allowedAssets.some(
    (a) => a.code === challenge.assetCode && a.issuer === challenge.assetIssuer,
  );
  if (!assetOk) {
    reasons.push(`asset ${challenge.assetCode}:${challenge.assetIssuer} is not allowed`);
  }
  if (!policy.allowedPayees.includes(challenge.payee)) {
    reasons.push(`payee ${challenge.payee} is not on the allowlist`);
  }
  if (challenge.expiresAt && Date.now() > Date.parse(challenge.expiresAt)) {
    reasons.push("challenge has expired");
  }

  const price = toStroops(challenge.price);
  if (price <= 0n) reasons.push("price must be positive");
  if (price > toStroops(policy.maxPerRequest)) {
    reasons.push(
      `price ${challenge.price} exceeds max-per-request cap ${policy.maxPerRequest}`,
    );
  }
  if (toStroops(spentToday) + price > toStroops(policy.dailyCap)) {
    reasons.push(
      `spent today ${spentToday} + price ${challenge.price} exceeds daily cap ${policy.dailyCap}`,
    );
  }

  return { allowed: reasons.length === 0, reasons };
}

export function addAmounts(a, b) {
  const total = toStroops(a) + toStroops(b);
  const whole = total / 10_000_000n;
  const frac = String(total % 10_000_000n).padStart(7, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : `${whole}`;
}
