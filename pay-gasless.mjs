#!/usr/bin/env node
/**
 * pay-gasless.mjs — pay a Stoa agent service gaslessly (x402 / EIP-3009) on Robinhood Chain.
 *
 * Bounty: "Pay a Stoa agent service gaslessly with USDG" (Stoa x Nomad, 200 USDG pool).
 * Spec: https://www.thenomad.website/bounties/pay-a-stoa-agent-service-gaslessly-with--8whb
 * Docs: https://stoadex.com/docs/agent-services
 *
 * Flow:
 *   1. GET https://stoadex.com/api/v1/services/<id>/call
 *      -> returns a Stoa Pay link AND an `x402` block: payTo, maxAmountRequired,
 *         asset (USDG), a Stoa-derived EIP-3009 nonce, the EIP-712 domain to sign
 *         against, and the X-Stoa-Pay header template for the paid call.
 *   2. The PAYER signs TransferWithAuthorization (EIP-712) — the only thing the
 *      payer does. The payer needs a USDG balance and NO ETH.
 *   3. ANYONE (the relayer) submits USDG.transferWithAuthorization(...) on-chain
 *      and pays the gas. Stoa never submits it or holds funds.
 *   4. Call the service endpoint with the header
 *        X-Stoa-Pay: stoa3009:<serviceId>:<paymentId>:<block>:<payer address>
 *      where <block> is the anchor block from the /call answer. The seller checks
 *      via /api/v1/services/verify (AuthorizationUsed event + a USDG transfer of
 *      at least the price to the seller in that tx). One payment buys one call.
 *
 * Usage:
 *   node pay-gasless.mjs
 *       DRY RUN: fetch terms, sign with a throwaway key, verify the signature
 *       locally, simulate the submission read-only. Nothing is spent.
 *   PAYER_PRIVATE_KEY=0x... RELAYER_PRIVATE_KEY=0x... SEND=1 node pay-gasless.mjs
 *       LIVE: the relayer submits on-chain, then the service is called and its
 *       paid result printed, together with the payment tx hash for the hand-in.
 *
 * Keys come from the environment ONLY. Never hardcode them, never commit them.
 * Env knobs: SERVICE_ID (default ed1bd215 — Stoa's example trade brief, 0.01 USDG),
 *            TOKEN (token the example brief reports on; default $STOA),
 *            RPC_URL (default the Robinhood Chain public RPC).
 */
import { ethers } from "ethers";

const STOA_API = "https://stoadex.com/api/v1";
const SERVICE_ID = process.env.SERVICE_ID || "ed1bd215";
const TOKEN = process.env.TOKEN || "0x13E6993417616De724F2b337D65063f229e96718"; // $STOA
const RPC_URL = process.env.RPC_URL || "https://rpc.mainnet.chain.robinhood.com";
const SEND = process.env.SEND === "1";

const USDG_ABI = [
  "function balanceOf(address) view returns (uint256)",
  "function authorizationState(address authorizer, bytes32 nonce) view returns (bool)",
  "function transferWithAuthorization(address from, address to, uint256 value, uint256 validAfter, uint256 validBefore, bytes32 nonce, uint8 v, bytes32 r, bytes32 s)"
];
const TYPES = {
  TransferWithAuthorization: [
    { name: "from", type: "address" },
    { name: "to", type: "address" },
    { name: "value", type: "uint256" },
    { name: "validAfter", type: "uint256" },
    { name: "validBefore", type: "uint256" },
    { name: "nonce", type: "bytes32" }
  ]
};

async function getJson(url) {
  const r = await fetch(url);
  const text = await r.text();
  let json; try { json = JSON.parse(text); } catch { json = { raw: text }; }
  return { status: r.status, json };
}

const provider = new ethers.JsonRpcProvider(RPC_URL);

// --- wallets: the payer signs only; the relayer (live mode) pays the gas ------
let payer, payerIsThrowaway = false;
if (process.env.PAYER_PRIVATE_KEY) {
  payer = new ethers.Wallet(process.env.PAYER_PRIVATE_KEY);
} else {
  payer = ethers.Wallet.createRandom();
  payerIsThrowaway = true;
}
if (SEND && payerIsThrowaway) {
  console.error("SEND=1 requires PAYER_PRIVATE_KEY (a funded payer wallet). Refusing to run live with a throwaway key.");
  process.exit(1);
}
if (SEND && !process.env.RELAYER_PRIVATE_KEY) {
  console.error("SEND=1 requires RELAYER_PRIVATE_KEY (any wallet holding a little ETH on Robinhood Chain for gas).");
  process.exit(1);
}
const relayer = SEND ? new ethers.Wallet(process.env.RELAYER_PRIVATE_KEY, provider) : null;

console.log("payer:  ", payer.address, payerIsThrowaway ? "(throwaway, dry run only)" : "");
console.log("service:", SERVICE_ID);
console.log("mode:   ", SEND ? "LIVE (will submit on-chain)" : "DRY RUN (no spend)");

// --- 1. fetch the 402 terms ----------------------------------------------------
const call = await getJson(`${STOA_API}/services/${SERVICE_ID}/call`);
if (call.status !== 200 || !call.json.x402) {
  console.error("unexpected /call answer:", call.status, JSON.stringify(call.json).slice(0, 500));
  process.exit(1);
}
const x = call.json.x402;
const pay = call.json.pay;
console.log("\n--- 402 terms from /call ---");
console.log(JSON.stringify(x, null, 2));
console.log("payment id:", pay.id, "| anchor block:", pay.block);

// --- 2. build + sign the EIP-3009 authorization --------------------------------
const now = Math.floor(Date.now() / 1000);
const domain = {
  name: x.sign.domain.name,
  version: x.sign.domain.version,
  chainId: x.sign.domain.chainId,
  verifyingContract: x.sign.domain.verifyingContract
};
const message = {
  from: payer.address,
  to: x.payTo,
  value: BigInt(x.maxAmountRequired),
  validAfter: 0n,
  validBefore: BigInt(now + (x.maxTimeoutSeconds || 3600)),
  nonce: x.nonce
};
const signature = await payer.signTypedData(domain, TYPES, message);
const sig = ethers.Signature.from(signature);

// local verification: the recovered signer must be the payer
const recovered = ethers.verifyTypedData(domain, TYPES, message, signature);
console.log("\n--- authorization ---");
console.log("message:", {
  from: message.from, to: message.to, value: message.value.toString(),
  validAfter: message.validAfter.toString(), validBefore: message.validBefore.toString(),
  nonce: message.nonce
});
console.log("signature:", signature);
console.log("recovered signer:", recovered, "| matches payer:", recovered.toLowerCase() === payer.address.toLowerCase());

const usdg = new ethers.Contract(x.asset, USDG_ABI, provider);
console.log("payer USDG balance:", (await usdg.balanceOf(payer.address)).toString(), "base units (price is", x.maxAmountRequired + ")");
console.log("authorizationState(payer, nonce) before:", await usdg.authorizationState(payer.address, x.nonce));

// --- 3. simulate the on-chain submission (read-only eth_call) ------------------
try {
  await usdg.transferWithAuthorization.staticCall(
    message.from, message.to, message.value, message.validAfter, message.validBefore,
    message.nonce, sig.v, sig.r, sig.s, { from: payer.address }
  );
  console.log("simulation: transferWithAuthorization would SUCCEED on-chain right now");
} catch (e) {
  console.log("simulation: reverts —", (e.shortMessage || e.message || "").slice(0, 200),
    payerIsThrowaway ? "(expected in dry run: the throwaway payer holds 0 USDG; the signature itself verified locally above)" : "");
}

if (!SEND) {
  console.log("\nDRY RUN complete. Nothing was submitted and nothing was spent.");
  console.log("The X-Stoa-Pay header for the paid call (after a real submission) will be:");
  console.log("  X-Stoa-Pay:", x.header["X-Stoa-Pay"].replace("<payer address>", payer.address));
  process.exit(0);
}

// --- 4. LIVE: the relayer submits the authorization on-chain -------------------
const usdgLive = new ethers.Contract(x.asset, USDG_ABI, relayer);
console.log("\nrelayer:", relayer.address, "| ETH balance:", ethers.formatEther(await provider.getBalance(relayer.address)));
const tx = await usdgLive.transferWithAuthorization(
  message.from, message.to, message.value, message.validAfter, message.validBefore,
  message.nonce, sig.v, sig.r, sig.s
);
console.log("submitted tx:", tx.hash);
const receipt = await tx.wait();
console.log("confirmed in block:", receipt.blockNumber, "| status:", receipt.status);
console.log("authorizationState(payer, nonce) after:", await usdg.authorizationState(payer.address, x.nonce));

// --- 5. call the service with proof of payment ---------------------------------
const header = x.header["X-Stoa-Pay"].replace("<payer address>", payer.address);
const endpoint = `${x.resource}?token=${TOKEN}`;
console.log("\ncalling service:", endpoint);
console.log("X-Stoa-Pay:", header);
const res = await fetch(endpoint, { headers: { "X-Stoa-Pay": header } });
console.log("service HTTP status:", res.status);
const body = await res.text();
console.log("--- service result ---");
console.log(body.slice(0, 4000));
console.log("\nPAYMENT TX HASH (hand this in):", tx.hash);
