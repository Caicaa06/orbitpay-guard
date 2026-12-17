// One-command demo: npm run demo
// 1. Creates/funds testnet accounts (friendbot), trustlines, issues demo USDC.
// 2. Starts the seller API. 3. Buyer agent buys a 0.50 report (allowed).
// 4. Buyer agent tries a 5.00 premium report -> policy blocks it before signing.
import { Keypair } from "@stellar/stellar-sdk";
import {
  loadOrCreateAccounts, fundWithFriendbot, demoAsset, addTrustline,
  issueToBuyer, balanceOf, explorerTx,
} from "./stellar.js";
import { createSellerServer } from "./server.js";
import { buyResource } from "./buyer.js";
import { DEFAULT_POLICY } from "./policy.js";

const accounts = loadOrCreateAccounts();
const issuer = Keypair.fromSecret(accounts.issuer);
const seller = Keypair.fromSecret(accounts.seller);
const buyer = Keypair.fromSecret(accounts.buyer);
const asset = demoAsset(issuer.publicKey());

console.log("Issuer :", issuer.publicKey());
console.log("Seller :", seller.publicKey());
console.log("Buyer  :", buyer.publicKey());

for (const kp of [issuer, seller, buyer]) await fundWithFriendbot(kp.publicKey());
console.log("Friendbot funding done.");

for (const secret of [accounts.seller, accounts.buyer]) {
  const pub = Keypair.fromSecret(secret).publicKey();
  const existing = await balanceOf(pub, "USDC", issuer.publicKey());
  const account = await (await import("./stellar.js")).server.loadAccount(pub);
  const hasLine = account.balances.some((b) => b.asset_code === "USDC");
  if (!hasLine) {
    const r = await addTrustline(secret, asset);
    console.log("Trustline added for", pub, explorerTx(r.hash));
  } else {
    console.log("Trustline exists for", pub, "balance", existing);
  }
}
const buyerBalance = await balanceOf(buyer.publicKey(), "USDC", issuer.publicKey());
if (Number(buyerBalance) < 10) {
  const issue = await issueToBuyer(accounts.issuer, buyer.publicKey(), asset, "100");
  console.log("Issued 100 demo USDC to buyer:", explorerTx(issue.hash));
}

const server = createSellerServer({
  sellerPublicKey: seller.publicKey(),
  assetIssuer: issuer.publicKey(),
});
await new Promise((r) => server.listen(4021, r));
console.log("Seller API on http://localhost:4021  (dashboard at /)");

const policy = {
  ...DEFAULT_POLICY,
  allowedAssets: [{ code: "USDC", issuer: issuer.publicKey() }],
  allowedPayees: [seller.publicKey()],
};
console.log("Agent policy:", JSON.stringify(policy, null, 2));

console.log("\n--- Purchase 1: contract check (0.50, inside caps) ---");
const ok = await buyResource({
  baseUrl: "http://localhost:4021",
  path: "/api/contract-check?address=GDEMO",
  buyerSecret: accounts.buyer,
  asset,
  policy,
});
console.log("Result:", ok.status, ok.txHash ? explorerTx(ok.txHash) : "");
console.log("Report:", JSON.stringify(ok.body.report));

console.log("\n--- Purchase 2: premium report (5.00, above max-per-request 1.00) ---");
const blocked = await buyResource({
  baseUrl: "http://localhost:4021",
  path: "/api/premium-report",
  buyerSecret: accounts.buyer,
  asset,
  policy,
});
console.log("Result:", blocked.status);
console.log("Reasons:", blocked.reasons.join("; "));
console.log("No transaction was signed for the blocked purchase.");

console.log("\nReceipts logged to receipts.jsonl — open http://localhost:4021 to view.");
server.close();
