# Project context

Hackathon entry for **Long Tail** (Coingecko API x Superteam, Solana), track **Consumer Apps**.
Builder: Neo (@0xNeodallas). He speaks Ukrainian; reply to him in Ukrainian, keep code/comments in English.

**Hard deadline: submission on Superteam Earn by 15 Dec 2026, 23:59 UTC.** Results 22 Dec.

## What the app does (since 11 Dec)
Name **Check your real bags** (renamed 11 Dec from the working title "Paper vs Real"). Name lives in APP_NAME + SITE_URL in src/App.jsx, index.html (title + og/twitter meta with absolute URLs), scripts/make-og.ps1 (draws public/og.png), package.json, README. The logo/card draw the part from "real" on in the gradient (`splitName`).
Paste a Solana wallet (no wallet connect, no signing) -> for every token worth >= $1:
- **paper** = Coingecko balances (amount x price);
- **real** = a live Jupiter sell quote for the whole bag into USDC (capped at paper: a quote above paper = Coingecko price lag, never shown as gain);
- evaporates = paper - real; tags: `stuck` (no route: only Jupiter errorCode NO_ROUTES_FOUND / TOKEN_NOT_TRADABLE; any other Jupiter error throws), `failed` (quote errored: row shown as "no quote", left out of totals, never sinks the scan), `trap` (>20% loss or impact), `thin` (>5%);
- "sell w/o pain": the largest share of the bag sellable in one go with <= 2% / <= 5% price impact AND loss vs paper <= limit + 3% (Coingecko lag tolerance). Probes 50/25/10/3% only when the full exit hurts;
- bag vs 24h volume (from `/tokens/multi`).
Native SOL + wSOL merged into one row; tokens without a Coingecko price are counted (`unpriced`) and mentioned under the table. Totals + verdict "on paper $X -> real $Y, $Z evaporates", untick junk, shareable link `#<wallet>`, PNG card for X, "Jupiter ↗" link per token (opens jup.ag swap; the app never trades).

Earlier versions, kept as git tags: `airdrop-receipts-v1` (airdrop P&L + leaderboard), `trench-rules-v1` (entry/exit rules checked against trades).

## Why Jupiter for "real"
Measured 11 Dec: a constant-product estimate from Coingecko pool reserves is off by up to 2x (misses CLMM/DLMM concentrated liquidity and multi-hop routes; PYTH $100k sell: estimate $63k vs Jupiter $92.5k). Jupiter's quote is what a sell would actually return. Coingecko is still the paper side (prices, balances, liquidity, volume, logos).

## Look
Solana palette (user asked 11 Dec): purple #9945FF -> green #14F195 gradient (`--grad` in styles.css, `solGrad` in card.js), purple-tinted near-black background. Header content centred to the 1040px page width, sticky. Page: hero + demo-wallet button, results, "How it works" (3 steps), "Stay safe" list (green dots; "Built by @0xNeodallas" -> x.com/0xNeodallas, GitHub link), footer with Coingecko/Jupiter links. Favicon public/favicon.svg. Code/docs must not mention other sites used as inspiration.

## Stack
- Vite + React (src/), no UI libs. Logic `src/lib/exit.js` (cg + jup fetchers injected, testable). Jupiter client `src/lib/jup.js`: browser calls `https://lite-api.jup.ag/swap/v1/quote` directly (CORS open, no key, ~100 quotes/min per IP, waits on 429 using x-ratelimit-reset; 1-min memo, cleared by "Refresh quotes"). Sends only mint + amount, never the wallet.
- Coingecko via Netlify function `netlify/functions/cg.mjs` at `/api/cg/*`; allowlist/key/caching in `netlify/lib/cg-core.mjs`: only `/onchain/wallets/{w}/balances` (TTL 2 min) and `/onchain/networks/solana/tokens/multi/{<=30}` (5 min); in-memory cache + CDN headers only (no Blobs).
- `npm test` = `scripts/test-exit.mjs` (mocks) + `scripts/test-jup.mjs` (error codes, 429, cache) + `scripts/test-proxy.mjs`. `scripts/run-exit.mjs <wallet>` runs the real APIs (key from `.env`, never print it).
- Local: `npm run dev:netlify` (port 8888; launch config "airdrop-receipts" in D:\building\.claude\launch.json).

## Measured
- User's wallet Dftg...7dfS: 3 bags, all liquid (0.6% loss): not a demo wallet.
- Public memecoin wallet F2Cp...8G6t (found via trending pools' traders): 35 bags, paper ~$20.1k -> real ~$18.8k (~6.8%), 4 unsellable, CINU loses 15% (bag = 1.8 days of volume). ~85 Jupiter quotes, 3 Coingecko calls, 3-11 s.

## Still open
- Demo wallet: the user's own trading wallet with memecoin bags would be the honest demo.
- Live: https://check-your-real-bags.netlify.app (Netlify project, first named "realbags"; repo github.com/neodallas/check-your-real-bags, first named paper-vs-real; branch main). Key is a secret env var (Production only). Checked 11 Dec: proxy 200, CDN hit with ttl=120 (also for reordered query), 403 outside allowlist, key not in page/bundle.
- Jupiter lite-api limits under real traffic (per user IP, so fine for normal use).

## Rules (from the hackathon / creator campaign)
- Never commit or show the API key (leaked keys disqualify). Keep it only in Netlify env / local `.env` (git-ignored).
- Only describe features that actually work. No price predictions or financial-advice wording anywhere in the UI.
- Project must be built during the hackathon (started 10 Dec 2026).
