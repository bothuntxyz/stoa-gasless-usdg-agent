import { ethers } from "ethers";
const RPC = "https://rpc.mainnet.chain.robinhood.com";
const USDG = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168";
const p = new ethers.JsonRpcProvider(RPC);
const net = await p.getNetwork();
console.log("chainId:", net.chainId.toString());
console.log("block:", await p.getBlockNumber());
const abi = [
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function DOMAIN_SEPARATOR() view returns (bytes32)",
  "function authorizationState(address authorizer, bytes32 nonce) view returns (bool)",
  "function balanceOf(address) view returns (uint256)",
  "function transferWithAuthorization(address from, address to, uint256 value, uint256 validAfter, uint256 validBefore, bytes32 nonce, uint8 v, bytes32 r, bytes32 s)"
];
const c = new ethers.Contract(USDG, abi, p);
console.log("name:", await c.name());
console.log("symbol:", await c.symbol());
console.log("decimals:", (await c.decimals()).toString());
const ds = await c.DOMAIN_SEPARATOR();
console.log("DOMAIN_SEPARATOR on-chain:", ds);
const localDs = ethers.TypedDataEncoder.hashDomain({ name: "Global Dollar", version: "1", chainId: 4663, verifyingContract: USDG });
console.log("DOMAIN_SEPARATOR local (Global Dollar/1/4663):", localDs, "MATCH:", ds === localDs);
const throwaway = ethers.Wallet.createRandom();
console.log("authorizationState(throwaway, randomNonce):", await c.authorizationState(throwaway.address, ethers.hexlify(ethers.randomBytes(32))));
// dummy transferWithAuthorization with a garbage signature: expect a revert that proves the function exists and shows which check fires first
try {
  await c.transferWithAuthorization.staticCall(throwaway.address, "0x198c5C93259BEacd55862B8bEA0474a78441f995", 10000n, 0n, BigInt(Math.floor(Date.now()/1000)+3600), ethers.hexlify(ethers.randomBytes(32)), 27, ethers.ZeroHash, ethers.ZeroHash);
  console.log("dummy staticCall: unexpectedly succeeded");
} catch (e) {
  console.log("dummy staticCall reverted as expected:", (e.shortMessage || e.message || "").slice(0, 220));
}
