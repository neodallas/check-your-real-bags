# Check your real bags

**What are your Solana bags really worth?**

Live: https://check-your-real-bags.netlify.app · built by [@0xNeodallas](https://x.com/0xNeodallas) for the Long Tail hackathon (Coingecko API x Superteam, Consumer Apps track).

Your wallet shows price × amount. That number assumes you could sell everything at the current price. In thin memecoin pools you can't: selling moves the price, and some tokens can't be sold at all. Check your real bags asks for a live sell quote for every token in a Solana wallet and shows the gap.

For each token:

- **On paper**: amount × price.
- **Real, sold now**: what selling the whole bag for USDC would return right now.
- **Evaporates**: the difference, with tags for tokens that can't be sold at all ("can't sell"), lose over 20% ("exit trap") or over 5% ("thin").
- **Sell without pain**: how much of the bag you can sell in one go while losing at most 2% / 5%.
- **Bag vs 24h volume**: your bag compared with the token's daily trading volume.

Plus totals ("on paper $20,358 → real $18,672"), a shareable link (`#<wallet>`), a PNG card for X, and a "Jupiter ↗" link per token. No wallet connection, nothing to sign.

## What the Coingecko API does here

Coingecko is the whole "paper" side and the context around each bag. The app uses two endpoints of the Coingecko onchain API:

| Endpoint | What it gives the app |
|---|---|
| `/onchain/wallets/{address}/balances?networks=solana` | Every token the wallet holds in one call: amount, decimals, USD price, USD value and pool liquidity. This is the "on paper" number, and it also tells us which tokens to quote and in what raw amount. Native SOL and wSOL are merged; dust under $1 and tokens with no price are left out (and counted). |
| `/onchain/networks/solana/tokens/multi/{up to 30 addresses}` | Logos, 24h trading volume and total liquidity for all the wallet's tokens in a few batched calls. Volume powers the "bag vs 24h volume" column; liquidity backs the tags. |

A typical memecoin wallet (35-45 tokens) costs 2-3 Coingecko calls. Answers are cached for 2 minutes (balances) and 5 minutes (token data) in the server function and on Netlify's CDN, so repeated checks of the same wallet don't use the key at all.

The "real" side comes from Jupiter's public quote API (token → USDC), asked once per token, plus a few smaller probes (50 / 25 / 10 / 3% of the bag) when a full exit hurts, to find the "sell without pain" amount.

Why not estimate "real" from Coingecko's pool reserves? We tried: a constant-product estimate was off by up to 2x against real quotes, because Solana liquidity sits in concentrated-liquidity pools and multi-hop routes. Coingecko gives the honest paper value; a live quote gives the honest exit value. The gap between the two is the product.

## Run it

1. `npm install`
2. Deploy to Netlify (connect the GitHub repo; build settings come from `netlify.toml`).
3. In Netlify: Project configuration > Environment variables > add `COINGECKO_API_KEY` (mark it secret).
4. Redeploy.

Local dev with the API proxy: `npm i -g netlify-cli`, copy `.env.example` to `.env`, add the key, run `npm run dev:netlify`.

Tests with mock data: `npm test`. Real run from the command line: `node scripts/run-exit.mjs <wallet>`. The link preview image is drawn by `scripts/make-og.ps1`.

## Security and privacy

- Read-only: paste an address. No wallet connection, no signatures, addresses aren't saved (Coingecko answers are cached for a few minutes only).
- Jupiter quotes are requested by your browser and only contain the token and amount, never your wallet address.
- The Coingecko API key only lives in the Netlify environment. The browser talks to `/api/cg/*`, a small function that adds the key server-side and only allows the two endpoints above.

## Limits

- Quotes are before network fees and change every minute; they are estimates, not financial advice.
- Bags worth less than $1 on paper are ignored.
- When Coingecko's price lags the pool and a quote comes in above paper, "real" is capped at paper.
- If Jupiter doesn't answer for a token, that row shows "no quote" and is left out of the totals.
