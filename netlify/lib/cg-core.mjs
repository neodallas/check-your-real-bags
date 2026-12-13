// Coingecko access for the Netlify function: endpoint allowlist, the API key (only from the
// COINGECKO_API_KEY env var, never sent to the browser) and a short cache.
//
// Caching (to stay under the 500 req/min key limit with many users):
// - in-memory map per warm function instance, which also merges identical concurrent requests;
// - the proxy also sets Netlify CDN headers (see functions/cg.mjs).
// Balances and token data are live, so everything is cached for minutes only.

export const B58 = "[1-9A-HJ-NP-Za-km-z]{32,44}";
const ALLOWED = [
  new RegExp(`^/onchain/wallets/${B58}/balances$`),
  new RegExp(`^/onchain/networks/solana/tokens/multi/${B58}(,${B58}){0,29}$`),
];
export const isAllowed = (path) => ALLOWED.some((re) => re.test(path));

// Only the query parameters the app itself sends get through, with safe values; anything
// else is dropped, so the proxy can't be used for other networks or bigger pages.
// Returns the cleaned URLSearchParams, or null when a value is not allowed.
export function cleanParams(path, params) {
  const out = new URLSearchParams();
  if (!path.endsWith("/balances")) return out; // tokens/multi takes no parameters
  const networks = params.get("networks") ?? "solana";
  if (networks !== "solana") return null;
  out.set("networks", "solana");
  const page = params.get("page");
  if (page !== null) {
    if (!/^(10|[1-9])$/.test(page)) return null; // pages 1-10, like the app
    out.set("page", page);
  }
  const perPage = params.get("per_page");
  if (perPage !== null) {
    if (!/^([1-9]|[1-9]\d|100)$/.test(perPage)) return null;
    out.set("per_page", perPage);
  }
  return out;
}

const MIN = 60;
const MEMORY_MAX = 3000;

// seconds a successful response for this path may be cached
export function ttlFor(path) {
  if (path.endsWith("/balances")) return 2 * MIN; // you just sold: see it soon
  return 5 * MIN; // token logos, volume, liquidity (also "not found")
}

const memory = new Map(); // key -> { expires, status, body, ttl } or { pending: Promise }

function remember(k, entry) {
  memory.delete(k);
  memory.set(k, entry);
  while (memory.size > MEMORY_MAX) memory.delete(memory.keys().next().value);
}

async function fetchUpstream(path, search, key) {
  const res = await fetch(`https://pro-api.coingecko.com/api/v3${path}${search}`, {
    headers: { accept: "application/json", "x-cg-pro-api-key": key },
  });
  // Coingecko answers 404 for tokens it has no data for. Pass it on as an empty 200:
  // Netlify treats a function 404 as "page not found" and retries static fallbacks.
  if (res.status === 404) return { status: 200, body: JSON.stringify({ data: null, not_found: true }) };
  return { status: res.status, body: await res.text() };
}

// Cached request. `params` is a URLSearchParams. Returns { status, body, ttl, source }
// where source is miss | hit | merged. Throws only if the key is missing.
export async function cgRequest(path, params) {
  const key = process.env.COINGECKO_API_KEY;
  if (!key) throw new Error("COINGECKO_API_KEY is not set on the server");

  const q = new URLSearchParams(params);
  q.delete("x_cg_pro_api_key"); // never forward a key coming from the client
  q.delete("x_cg_demo_api_key");
  q.sort();
  const search = q.toString() ? `?${q}` : "";
  const k = path + search;

  const hit = memory.get(k);
  if (hit?.pending) return { ...(await hit.pending), source: "merged" };
  if (hit && hit.expires > Date.now()) return { ...hit, source: "hit" };

  const pending = (async () => {
    const r = await fetchUpstream(path, search, key);
    const ttl = r.status === 200 ? ttlFor(path) : 0; // errors are never cached
    return { status: r.status, body: r.body, ttl, source: "miss" };
  })();
  remember(k, { pending });
  try {
    const r = await pending;
    if (r.ttl) remember(k, { expires: Date.now() + r.ttl * 1000, ...r });
    else memory.delete(k);
    return r;
  } catch {
    memory.delete(k);
    return { status: 502, body: JSON.stringify({ error: "upstream request failed" }), ttl: 0, source: "miss" };
  }
}
