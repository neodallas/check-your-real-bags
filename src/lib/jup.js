// Jupiter quote API, called straight from the browser (CORS is open, no key needed).
// Only token mints and amounts are sent, never the wallet address.
// Free tier: ~100 quotes per minute per IP; on 429 we wait for the reset and retry.

const BASE = "https://lite-api.jup.ag/swap/v1/quote";
const cache = new Map(); // same quote within a minute is reused
const TTL = 60_000;
// the only answers that mean "this can't be sold right now"; anything else is an error,
// so an API change or outage never shows up as "every token is unsellable"
export const NO_ROUTE = new Set(["NO_ROUTES_FOUND", "TOKEN_NOT_TRADABLE", "COULD_NOT_FIND_ANY_ROUTE"]);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// drop remembered quotes (the user asked for fresh ones)
export const clearQuotes = () => cache.clear();

// the UI can listen for rate-limit pauses, so a long wait doesn't look like a hang
let onWait = null;
export const setWaitListener = (fn) => {
  onWait = fn;
};

// Returns the quote, or null when there is no route. Throws on anything else.
export async function jup(params, { fetchFn = fetch, wait = sleep } = {}) {
  const qs = new URLSearchParams(params).toString();
  const hit = cache.get(qs);
  if (hit && Date.now() - hit.at < TTL) return hit.body;
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetchFn(`${BASE}?${qs}`);
    if (res.status === 429) {
      const reset = Number(res.headers.get("x-ratelimit-reset"));
      const ms = Math.min(reset ? Math.max(1000, reset * 1000 - Date.now() + 500) : 5000 * (attempt + 1), 65_000);
      onWait?.(Date.now() + ms);
      await wait(ms);
      continue;
    }
    const body = await res.json().catch(() => ({}));
    let value;
    if (res.ok && body.outAmount) value = body;
    else if (NO_ROUTE.has(body.errorCode)) value = null;
    else throw new Error(`Jupiter ${res.status}${body.errorCode ? ` ${body.errorCode}` : ""}`);
    cache.set(qs, { at: Date.now(), body: value });
    return value;
  }
  throw new Error("Jupiter rate limit, try again in a minute");
}
