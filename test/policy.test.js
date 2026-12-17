import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluateChallenge, addAmounts } from "../src/policy.js";

const policy = {
  maxPerRequest: "1.00",
  dailyCap: "2.00",
  allowedNetworks: ["stellar-testnet"],
  allowedAssets: [{ code: "USDC", issuer: "GISSUER" }],
  allowedPayees: ["GSELLER"],
};
const challenge = {
  price: "0.50",
  network: "stellar-testnet",
  assetCode: "USDC",
  assetIssuer: "GISSUER",
  payee: "GSELLER",
  expiresAt: new Date(Date.now() + 60_000).toISOString(),
};

test("allows a payment inside all caps", () => {
  assert.equal(evaluateChallenge(challenge, policy, "0").allowed, true);
});

test("blocks price above max-per-request cap", () => {
  const r = evaluateChallenge({ ...challenge, price: "5.00" }, policy, "0");
  assert.equal(r.allowed, false);
  assert.match(r.reasons.join(" "), /max-per-request/);
});

test("blocks when daily cap would be exceeded", () => {
  const r = evaluateChallenge(challenge, policy, "1.75");
  assert.equal(r.allowed, false);
  assert.match(r.reasons.join(" "), /daily cap/);
});

test("blocks unknown payee, asset and network", () => {
  assert.equal(evaluateChallenge({ ...challenge, payee: "GEVIL" }, policy).allowed, false);
  assert.equal(
    evaluateChallenge({ ...challenge, assetIssuer: "GFAKE" }, policy).allowed,
    false,
  );
  assert.equal(
    evaluateChallenge({ ...challenge, network: "stellar-mainnet" }, policy).allowed,
    false,
  );
});

test("blocks expired challenge", () => {
  const past = new Date(Date.now() - 1000).toISOString();
  assert.equal(evaluateChallenge({ ...challenge, expiresAt: past }, policy).allowed, false);
});

test("addAmounts is exact at 7 decimals", () => {
  assert.equal(addAmounts("0.50", "0.25"), "0.75");
  assert.equal(addAmounts("1.9999999", "0.0000001"), "2");
});
