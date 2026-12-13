// Tests the Netlify proxy: allowlist, cache TTLs, in-memory cache and request merging.
// Upstream fetch is mocked, no key or network needed.
import assert from "node:assert/strict";
import handler, { ttlFor } from "../netlify/functions/cg.mjs";
import { cleanParams } from "../netlify/lib/cg-core.mjs";

const W = "DftgTeR4SxFKTMeUKjatL1WhNWCiGN7xcUG8vXUp7dfS";
const T = "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3";

// TTLs: balances refresh fast, token data a bit slower
assert.equal(ttlFor(`/onchain/wallets/${W}/balances`), 120);
assert.equal(ttlFor(`/onchain/networks/solana/tokens/multi/${T}`), 300);
// mock upstream
let upstream = [];
let reply = () => new Response('{"data":[]}', { status: 200 });
globalThis.fetch = async (url, opts) => {
  upstream.push({ url, key: opts.headers["x-cg-pro-api-key"] });
  await new Promise((r) => setTimeout(r, 20));
  return reply(url);
};
process.env.COINGECKO_API_KEY = "test-key";
const get = (path) => handler(new Request(`http://localhost/api/cg${path}`));

// allowlist
assert.equal((await get("/coins/markets")).status, 403);
assert.equal((await get(`/onchain/networks/solana/wallets/${W}/trades`)).status, 403);
assert.equal((await get(`/onchain/networks/solana/tokens/multi/${T},${T},${T},${T},${T},${T},${T},${T},${T},${T},${T},${T},${T},${T},${T},${T},${T},${T},${T},${T},${T},${T},${T},${T},${T},${T},${T},${T},${T},${T},${T}`)).status, 403, "max 30 tokens");
assert.equal(upstream.length, 0);

// only the app's own query parameters, with safe values
const balUrl = `/onchain/wallets/${W}/balances`;
assert.equal((await get(`${balUrl}?networks=eth`)).status, 400, "other networks are refused");
assert.equal((await get(`${balUrl}?networks=solana,eth`)).status, 400);
assert.equal((await get(`${balUrl}?networks=solana&page=11`)).status, 400, "pages 1-10 only");
assert.equal((await get(`${balUrl}?networks=solana&per_page=1000`)).status, 400, "per_page up to 100");
assert.equal(upstream.length, 0);
assert.equal(cleanParams(balUrl, new URLSearchParams("networks=solana&page=2&per_page=100&include=x")).toString(), "networks=solana&page=2&per_page=100", "unknown params dropped");
assert.equal(cleanParams(`/onchain/networks/solana/tokens/multi/${T}`, new URLSearchParams("a=1")).toString(), "", "tokens/multi takes none");

// miss then hit; query order doesn't matter; client-sent keys are stripped
const past = `/onchain/wallets/${W}/balances`;
let r = await get(`${past}?networks=solana&page=1&x_cg_pro_api_key=evil`);
assert.equal(r.headers.get("x-proxy-cache"), "miss");
assert.match(r.headers.get("netlify-cdn-cache-control"), /s-maxage=120/);
assert.equal(r.headers.get("netlify-vary"), "query");
assert.ok(!upstream[0].url.includes("evil"));
assert.equal(upstream[0].key, "test-key");
r = await get(`${past}?page=1&networks=solana`);
assert.equal(r.headers.get("x-proxy-cache"), "hit");
assert.equal(await r.text(), '{"data":[]}');
assert.equal(upstream.length, 1);

// identical requests at the same time -> one upstream call
upstream = [];
const ohlcv = `/onchain/networks/solana/tokens/multi/${T}`;
const many = await Promise.all([get(ohlcv), get(ohlcv), get(ohlcv)]);
assert.equal(upstream.length, 1);
assert.deepEqual(many.map((x) => x.headers.get("x-proxy-cache")).sort(), ["merged", "merged", "miss"]);

// upstream 404 -> empty 200, cached
upstream = [];
reply = () => new Response('{"status":{"error_code":404}}', { status: 404 });
const missing = `/onchain/networks/solana/tokens/multi/${W}`;
r = await get(missing);
assert.equal(r.status, 200);
assert.deepEqual(await r.json(), { data: null, not_found: true });
assert.equal((await get(missing)).headers.get("x-proxy-cache"), "hit");
assert.equal(upstream.length, 1);

// rate limit / errors are passed on and never cached
upstream = [];
reply = () => new Response('{"error":"rate"}', { status: 429 });
const pnl = `/onchain/wallets/${W}/balances?networks=solana&page=2`;
r = await get(pnl);
assert.equal(r.status, 429);
assert.equal(r.headers.get("cache-control"), "no-store");
await get(pnl);
assert.equal(upstream.length, 2);

console.log("ok proxy");
