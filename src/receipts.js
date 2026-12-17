import { appendFileSync, existsSync, readFileSync } from "node:fs";

const FILE = new URL("../receipts.jsonl", import.meta.url);

export function logReceipt(entry) {
  const line = JSON.stringify({ at: new Date().toISOString(), ...entry });
  appendFileSync(FILE, line + "\n");
  return line;
}

export function readReceipts() {
  if (!existsSync(FILE)) return [];
  return readFileSync(FILE, "utf8")
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));
}

export function spentToday() {
  const today = new Date().toISOString().slice(0, 10);
  return readReceipts()
    .filter((r) => r.decision === "paid" && r.at.startsWith(today))
    .reduce((sum, r) => sum + Number(r.price), 0)
    .toFixed(7)
    .replace(/0+$/, "")
    .replace(/\.$/, ".0");
}
