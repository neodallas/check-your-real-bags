// Browser-facing proxy to the Coingecko Pro API at /api/cg/*.
// Only allowlisted endpoints and query parameters; the key and caching live in ../lib/cg-core.mjs.
// On top of the function's own caches, the Netlify CDN caches each response by full URL.
import { isAllowed, cleanParams, cgRequest } from "../lib/cg-core.mjs";

export { ttlFor } from "../lib/cg-core.mjs";

const HOUR = 3600;

const respond = (status, body, ttl, cache) =>
  new Response(body, {
    status,
    headers: {
      "content-type": "application/json",
      ...(ttl
        ? {
            "cache-control": `public, max-age=${Math.min(ttl, HOUR)}`,
            "netlify-cdn-cache-control": `public, durable, s-maxage=${ttl}`,
            "netlify-vary": "query",
          }
        : { "cache-control": "no-store" }),
      ...(cache ? { "x-proxy-cache": cache } : {}),
    },
  });

export default async (req) => {
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/api\/cg/, "");
  if (!isAllowed(path)) return respond(403, JSON.stringify({ error: "endpoint not allowed" }));
  const params = cleanParams(path, url.searchParams);
  if (!params) return respond(400, JSON.stringify({ error: "parameter not allowed" }));
  try {
    const r = await cgRequest(path, params);
    return respond(r.status, r.body, r.ttl, r.source);
  } catch (e) {
    return respond(500, JSON.stringify({ error: e.message }));
  }
};

export const config = {
  path: "/api/cg/*",
  // per visitor: a normal check needs 2-4 calls, so 60 a minute is plenty for people
  // and stops a script from burning the API key's monthly quota through this proxy
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
