// x402 Server — Self-Hosted Facilitator
// Accept USDC payments for your API endpoints via HTTP 402
// No CDP API keys needed — runs the facilitator in-process
//
// Usage:
//   npm install
//   X402_MAINNET=true WALLET_PRIVATE_KEY=0x... node server.mjs
//
// Environment variables:
//   WALLET_PRIVATE_KEY  — Your Ethereum private key (receives payments + pays gas for settlement)
//   WALLET_ADDRESS      — Your wallet address (auto-derived from key if not set)
//   X402_MAINNET        — "true" for Base mainnet, anything else for Base Sepolia testnet
//   X402_PORT           — Port to listen on (default: 4021)
//   BASE_RPC            — Custom Base RPC URL (default: https://mainnet.base.org)

import express from "express";
import { paymentMiddleware, x402ResourceServer } from "@x402/express";
import { ExactEvmScheme as ExactEvmSchemeServer } from "@x402/evm/exact/server";
import { ExactEvmScheme as ExactEvmSchemeFacilitator } from "@x402/evm/exact/facilitator";
import { x402Facilitator } from "@x402/core/facilitator";
import { toFacilitatorEvmSigner } from "@x402/evm";
import { createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base, baseSepolia } from "viem/chains";
import { publicActions } from "viem";

const app = express();
const PORT = process.env.X402_PORT || 4021;

// --- Configuration ---
const isMainnet = process.env.X402_MAINNET === "true";
const chain = isMainnet ? base : baseSepolia;
const network = isMainnet ? "eip155:8453" : "eip155:84532";
const rpcUrl = isMainnet
  ? (process.env.BASE_RPC || "https://mainnet.base.org")
  : "https://sepolia.base.org";

// Wallet setup
const PRIVATE_KEY = process.env.WALLET_PRIVATE_KEY;
if (!PRIVATE_KEY && isMainnet) {
  console.error("WALLET_PRIVATE_KEY required for mainnet mode");
  process.exit(1);
}

let payTo;
let server;

if (isMainnet) {
  // --- Self-hosted facilitator for mainnet ---
  const account = privateKeyToAccount(
    PRIVATE_KEY.startsWith("0x") ? PRIVATE_KEY : `0x${PRIVATE_KEY}`
  );
  payTo = process.env.WALLET_ADDRESS || account.address;

  const walletClient = createWalletClient({
    account,
    chain,
    transport: http(rpcUrl),
  }).extend(publicActions);

  const signer = toFacilitatorEvmSigner(walletClient);

  const facilitator = new x402Facilitator()
    .register(network, new ExactEvmSchemeFacilitator(signer));

  server = new x402ResourceServer(facilitator)
    .register(network, new ExactEvmSchemeServer());
} else {
  // --- Testnet: use x402.org facilitator (no signup needed) ---
  payTo = process.env.WALLET_ADDRESS || "0xYourAddressHere";

  const { HTTPFacilitatorClient } = await import("@x402/core/server");
  const facilitatorClient = new HTTPFacilitatorClient({
    url: "https://x402.org/facilitator",
  });

  server = new x402ResourceServer(facilitatorClient)
    .register(network, new ExactEvmSchemeServer());
}

// --- Define your paid routes ---
app.use(
  paymentMiddleware(
    {
      "GET /hello": {
        accepts: [
          {
            scheme: "exact",
            price: "$0.01", // 1 cent USDC
            network,
            payTo,
          },
        ],
        description: "A paid hello world endpoint",
        mimeType: "application/json",
      },
    },
    server,
  ),
);

// --- Route handlers ---

// Free: service discovery
app.get("/services.json", (req, res) => {
  res.json({
    id: "my-x402-service",
    name: "My x402 Service",
    description: "A self-hosted x402 payment server",
    category: "api",
    x402Version: 2,
    networks: [network],
    endpoints: [
      {
        path: "/hello",
        method: "GET",
        price: "$0.01",
        description: "A paid hello world endpoint",
      },
    ],
  });
});

// Free: health check
app.get("/", (req, res) => {
  res.json({
    service: "x402 Server",
    status: "online",
    mode: isMainnet ? "mainnet (Base)" : "testnet (Base Sepolia)",
    network,
    endpoints: {
      "/": "Health check (free)",
      "/services.json": "Service discovery (free)",
      "/hello": "$0.01 USDC (x402)",
    },
  });
});

// Paid: hello
app.get("/hello", (req, res) => {
  res.json({
    message: "Hello! You just paid for this response via x402. 🎉",
    timestamp: new Date().toISOString(),
    receipt: {
      amount: "$0.01 USDC",
      network,
      recipient: payTo,
    },
  });
});

app.listen(PORT, "127.0.0.1", () => {
  console.log(`x402 server listening on http://127.0.0.1:${PORT}`);
  console.log(`Network: ${network} (${isMainnet ? "MAINNET" : "testnet"})`);
  console.log(`Pay to: ${payTo}`);
});
