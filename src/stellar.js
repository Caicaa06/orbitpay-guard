// Stellar testnet helpers. Testnet only — friendbot funds, no real money.
import {
  Keypair,
  Networks,
  Horizon,
  TransactionBuilder,
  Operation,
  Asset,
  BASE_FEE,
  Memo,
} from "@stellar/stellar-sdk";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

export const HORIZON_URL = "https://horizon-testnet.stellar.org";
export const NETWORK_PASSPHRASE = Networks.TESTNET;
export const server = new Horizon.Server(HORIZON_URL);
export const explorerTx = (hash) =>
  `https://stellar.expert/explorer/testnet/tx/${hash}`;

const STATE_FILE = new URL("../.orbitpay-state.json", import.meta.url);

export function loadOrCreateAccounts() {
  if (existsSync(STATE_FILE)) {
    return JSON.parse(readFileSync(STATE_FILE, "utf8"));
  }
  const accounts = {
    issuer: Keypair.random().secret(),
    seller: Keypair.random().secret(),
    buyer: Keypair.random().secret(),
  };
  writeFileSync(STATE_FILE, JSON.stringify(accounts, null, 2), { mode: 0o600 });
  return accounts;
}

export async function fundWithFriendbot(publicKey) {
  const res = await fetch(
    `https://friendbot.stellar.org?addr=${encodeURIComponent(publicKey)}`,
  );
  if (!res.ok) {
    const body = await res.text();
    if (!body.includes("createAccountAlreadyExist") && !body.includes("already funded")) {
      throw new Error(`friendbot failed for ${publicKey}: ${res.status} ${body}`);
    }
  }
}

async function submit(kp, buildOps, memo) {
  const account = await server.loadAccount(kp.publicKey());
  const builder = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  });
  for (const op of buildOps()) builder.addOperation(op);
  if (memo) builder.addMemo(Memo.text(memo));
  const tx = builder.setTimeout(60).build();
  tx.sign(kp);
  return server.submitTransaction(tx);
}

export function demoAsset(issuerPublicKey) {
  // Demo asset with code USDC issued by our own testnet issuer account.
  // It is NOT Circle USDC; the policy engine pins code+issuer, so swapping in
  // the real issuer for production is a one-line config change.
  return new Asset("USDC", issuerPublicKey);
}

export async function addTrustline(secret, asset) {
  const kp = Keypair.fromSecret(secret);
  return submit(kp, () => [Operation.changeTrust({ asset })]);
}

export async function issueToBuyer(issuerSecret, buyerPublicKey, asset, amount) {
  const kp = Keypair.fromSecret(issuerSecret);
  return submit(kp, () => [
    Operation.payment({ destination: buyerPublicKey, asset, amount }),
  ]);
}

export async function paySeller(buyerSecret, sellerPublicKey, asset, amount, memo) {
  const kp = Keypair.fromSecret(buyerSecret);
  return submit(
    kp,
    () => [Operation.payment({ destination: sellerPublicKey, asset, amount })],
    memo,
  );
}

export async function verifyPayment(txHash, { payee, assetCode, assetIssuer, minAmount, memo }) {
  const tx = await server.transactions().transaction(txHash).call();
  if (!tx.successful) return { ok: false, reason: "transaction not successful" };
  if (memo && tx.memo !== memo) return { ok: false, reason: "memo mismatch" };
  const ops = await server.operations().forTransaction(txHash).call();
  const payment = ops.records.find(
    (op) =>
      op.type === "payment" &&
      op.to === payee &&
      op.asset_code === assetCode &&
      op.asset_issuer === assetIssuer &&
      Number(op.amount) >= Number(minAmount),
  );
  if (!payment) return { ok: false, reason: "no matching payment operation" };
  return { ok: true, amount: payment.amount, from: payment.from };
}

export async function balanceOf(publicKey, assetCode, assetIssuer) {
  const account = await server.loadAccount(publicKey);
  const line = account.balances.find(
    (b) => b.asset_code === assetCode && b.asset_issuer === assetIssuer,
  );
  return line ? line.balance : "0";
}
