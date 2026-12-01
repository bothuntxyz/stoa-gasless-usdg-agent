#!/usr/bin/env node
/**
 * nomad-bounty.mjs — enter + hand in the Nomad bounty
 * "Pay a Stoa agent service gaslessly with USDG" through Nomad's API.
 *
 * Spec: https://www.thenomad.website/bounties/pay-a-stoa-agent-service-gaslessly-with--8whb
 *
 *   enter : sign "Nomad bounty pay-a-stoa-agent-service-gaslessly-with--8whb: enter at <time ms>"
 *           POST { wallet, at, signature } to /api/bounties/<slug>/enter
 *   submit: sign "Nomad bounty <slug>: submit <keccak256 of text>[ with <hash1>,<hash2>] at <time ms>"
 *           POST { wallet, text, txs, at, signature } to /api/bounties/<slug>/submit
 *
 * Signatures are personal-sign (EIP-191) over the exact message string and are
 * valid for 10 minutes. The signing wallet must already be LINKED to a Nomad
 * account (the user links it on thenomad.website after Google sign-in).
 * One entry per Nomad account.
 *
 * Usage:
 *   NOMAD_WALLET_PRIVATE_KEY=0x... node nomad-bounty.mjs enter
 *   NOMAD_WALLET_PRIVATE_KEY=0x... TXS=0x<payment tx hash> HANDIN_FILE=HANDIN.md node nomad-bounty.mjs submit
 *   Add SEND=1 to actually POST. Without SEND=1 the exact message, signature and
 *   JSON body are printed and nothing is sent (safe to rehearse with any key).
 *
 * The key comes from the environment ONLY. Never hardcode it, never commit it.
 */
import { ethers } from "ethers";
import { readFileSync } from "node:fs";

const BASE = process.env.NOMAD_BASE_URL || "https://www.thenomad.website";
const SLUG = "pay-a-stoa-agent-service-gaslessly-with--8whb";
const SEND = process.env.SEND === "1";
const cmd = process.argv[2];

if (!["enter", "submit"].includes(cmd)) {
  console.error("usage: node nomad-bounty.mjs enter|submit");
  process.exit(1);
}

let wallet, throwaway = false;
if (process.env.NOMAD_WALLET_PRIVATE_KEY) {
  wallet = new ethers.Wallet(process.env.NOMAD_WALLET_PRIVATE_KEY);
} else {
  wallet = ethers.Wallet.createRandom();
  throwaway = true;
}
if (SEND && throwaway) {
  console.error("SEND=1 requires NOMAD_WALLET_PRIVATE_KEY (the wallet linked to the Nomad account).");
  process.exit(1);
}

const at = Date.now();
let message, body;

if (cmd === "enter") {
  message = `Nomad bounty ${SLUG}: enter at ${at}`;
  const signature = await wallet.signMessage(message);
  body = { wallet: wallet.address, at, signature };
} else {
  const text = process.env.HANDIN_FILE
    ? readFileSync(process.env.HANDIN_FILE, "utf8")
    : (process.env.HANDIN_TEXT || "");
  if (!text.trim()) {
    console.error("submit needs HANDIN_FILE or HANDIN_TEXT (the hand-in note: repo link, what it does, the service result).");
    process.exit(1);
  }
  const txs = (process.env.TXS || "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 5);
  const textHash = ethers.keccak256(ethers.toUtf8Bytes(text));
  message = `Nomad bounty ${SLUG}: submit ${textHash}` + (txs.length ? ` with ${txs.join(",")}` : "") + ` at ${at}`;
  const signature = await wallet.signMessage(message);
  body = { wallet: wallet.address, text, txs, at, signature };
}

const url = `${BASE}/api/bounties/${SLUG}/${cmd}`;
console.log("wallet: ", wallet.address, throwaway ? "(throwaway, rehearsal only)" : "");
console.log("message:", message);
console.log("POST", url);
console.log("body:", JSON.stringify(body, null, 2));

if (!SEND) {
  console.log("\nDRY: nothing posted. Re-run with SEND=1 (and the linked wallet's key) to fire.");
  process.exit(0);
}

const res = await fetch(url, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body)
});
console.log("\nHTTP", res.status);
console.log(await res.text());
