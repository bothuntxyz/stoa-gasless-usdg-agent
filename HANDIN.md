Hand-in note — Stoa x Nomad bounty "Pay a Stoa agent service gaslessly with USDG"

Repo: https://github.com/bothuntxyz/stoa-gasless-usdg-agent

What the script does: it fetches the x402 payment terms for Stoa's example
agent service "Stoa trade brief" (service id ed1bd215, 0.01 USDG per call)
from GET /api/v1/services/ed1bd215/call, signs the USDG
TransferWithAuthorization (EIP-3009) with the payer wallet, has a relayer
submit it on Robinhood Chain (the payer spends no ETH on gas), then calls
the service with the X-Stoa-Pay: stoa3009:... proof header and prints the
paid trade brief.

Payer (agent) wallet: 0x2342a7a95453f80b277Df42bE992a4Ef2209423E
Payment tx hash (Robinhood Chain): 0xc69cb3754ed7297dbb613fc5117235358f816f77969febdec8224d6bddf10d31
Confirmed in block 127136453, status success. 0.01 USDG (10000 base units)
paid to the Stoa seller 0x198c5C93259BEacd55862B8bEA0474a78441f995 via
transferWithAuthorization; the payer held no ETH and paid no gas.

Service result: the paid call returned HTTP 200 with the trade brief for
USDG (0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168) on Robinhood Chain.
Stoa's safety check verdict was "ok" (simulated buy and sell both passed,
0% buy/sell tax, round trip -0.05%). CoinMarketCap context in the brief:
USDG price $1.00268, market cap $650,723,790, liquidity $55,167,830,
24h volume $232,718,060, CMC risk label "safe". Market snapshot at the
time: BTC $60,283.40, ETH $1,693.39, fear and greed index 11 (extreme fear).

No private keys or secrets are in the repo; keys are read from environment
variables only.
