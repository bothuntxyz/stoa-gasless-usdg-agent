# Pay a Stoa agent service gaslessly (x402 / EIP-3009)

A small script that buys one call of a paid Stoa agent service on Robinhood Chain
and pays in USDG with a single EIP-3009 signature, so the payer needs **no ETH
for gas**. Built for the Stoa x Nomad bounty
"Pay a Stoa agent service gaslessly with USDG".

## How it works

1. `GET https://stoadex.com/api/v1/services/<id>/call` returns the payment
   terms (x402 format): `payTo`, `maxAmountRequired`, the USDG `asset`, a
   Stoa-derived EIP-3009 `nonce`, the EIP-712 domain, and the proof header
   template.
2. The payer signs `TransferWithAuthorization` (EIP-712) against the USDG
   domain (`Global Dollar`, version `1`, chain 4663). Signing is all the payer
   does — the payer wallet needs a USDG balance and nothing else.
3. A relayer (any wallet with a little ETH on Robinhood Chain) submits
   `USDG.transferWithAuthorization(...)` on-chain and pays the gas.
4. The script calls the service endpoint with
   `X-Stoa-Pay: stoa3009:<serviceId>:<paymentId>:<block>:<payer address>`
   and prints the paid result. Stoa verifies the payment on-chain
   (`AuthorizationUsed` + a USDG transfer of at least the price); one payment
   buys one call.

Default target: Stoa's own example service, "Stoa trade brief"
(service id `ed1bd215`, **0.01 USDG** per call) — it returns a trade brief
(Stoa safety check + market context) for a Robinhood Chain token.

## Run it

```bash
npm install

# Dry run — fetches the live 402 terms, signs with a throwaway key, verifies
# the signature locally and simulates the submission. Spends nothing.
node pay-gasless.mjs

# Live run — the payer wallet needs >= 0.01 USDG on Robinhood Chain;
# the relayer wallet needs a little ETH on Robinhood Chain for gas.
PAYER_PRIVATE_KEY=0x... RELAYER_PRIVATE_KEY=0x... SEND=1 node pay-gasless.mjs
```

Keys are read from the environment only. No keys or secrets are stored in
this repo.

## Handing in to Nomad (optional helper)

`nomad-bounty.mjs` performs the bounty's API entry and hand-in signing
(personal-sign messages exactly as specified on the bounty page; signatures
are valid 10 minutes). The signing wallet must first be linked to a Nomad
account on thenomad.website.

```bash
NOMAD_WALLET_PRIVATE_KEY=0x... SEND=1 node nomad-bounty.mjs enter
NOMAD_WALLET_PRIVATE_KEY=0x... TXS=0x<payment tx hash> HANDIN_FILE=HANDIN.md SEND=1 node nomad-bounty.mjs submit
```

Without `SEND=1` both scripts only print what they would send.
