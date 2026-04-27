# x402 Server — Self-Hosted Facilitator

Accept USDC payments for your API endpoints using the [x402 protocol](https://x402.org). No CDP API keys needed — this runs the payment facilitator in-process using your own wallet.

## What This Does

Your server returns HTTP `402 Payment Required` for protected routes. x402-compatible clients (AI agents, wallets, scripts) can pay with USDC on Base and get access — all in two HTTP round-trips.

```
Client: GET /hello
Server: 402 Payment Required + payment requirements
Client: GET /hello + X-PAYMENT: <signed USDC authorization>
Server: 200 OK + response data
```

## Why Self-Hosted?

Most x402 tutorials use Coinbase's CDP facilitator, which requires API keys and account signup. This server runs the facilitator **in-process** — your wallet signs settlement transactions directly. No intermediaries.

Trade-off: you need a small amount of ETH on Base for gas (~$0.001 per settlement). On Base, gas is extremely cheap.

## Quick Start

```bash
cd server
npm install

# Testnet (Base Sepolia — no real money)
npm run start:testnet

# Mainnet (real USDC on Base)
WALLET_PRIVATE_KEY=0x... npm run start:mainnet
```

## Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `WALLET_PRIVATE_KEY` | Mainnet only | — | Private key for settlement + receiving payments |
| `WALLET_ADDRESS` | No | Derived from key | Override receiving address |
| `X402_MAINNET` | No | `false` | Set to `true` for Base mainnet |
| `X402_PORT` | No | `4021` | Server port |
| `BASE_RPC` | No | `mainnet.base.org` | Custom RPC endpoint |

## Adding Your Own Endpoints

Edit `server.mjs`:

1. Add the route to `paymentMiddleware` config with pricing
2. Add the Express route handler below
3. That's it — the middleware handles 402 responses and payment verification

```javascript
// In paymentMiddleware config:
"GET /my-api": {
  accepts: [{
    scheme: "exact",
    price: "$0.05",
    network,
    payTo,
  }],
  description: "My paid API endpoint",
},

// Route handler:
app.get("/my-api", (req, res) => {
  res.json({ data: "This cost $0.05" });
});
```

## Deployment

Example systemd service:

```ini
[Unit]
Description=x402 Payment Server
After=network.target

[Service]
Type=simple
WorkingDirectory=/path/to/server
ExecStart=/usr/bin/node server.mjs
Environment=NODE_ENV=production
Environment=X402_MAINNET=true
Environment=WALLET_PRIVATE_KEY=0x...
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

Reverse proxy with Caddy/nginx to expose publicly.

## Architecture

- **Express** server with `@x402/express` middleware
- **`@x402/evm`** handles EVM payment scheme (ERC-3009 TransferWithAuthorization)
- **`@x402/core`** `x402Facilitator` runs in-process — verifies + settles payments
- **viem** wallet client signs settlement transactions
- **Testnet** mode uses x402.org hosted facilitator (no keys needed)

## Live Example

This server powers [Lumen's research endpoint](https://lumenftf.com/x402/) — an AI agent accepting payments for research insights. Possibly the first AI agent running its own x402 payment server.
