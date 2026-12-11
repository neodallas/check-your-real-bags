// Browser-facing proxy to the Coingecko Pro API at /api/cg/*.
// Only allowlisted endpoints; the key and caching live in ../lib/cg-core.mjs.
// On top of the function's own caches, the Netlify CDN caches each response by full URL.
import { isAllowed, cgRequest } from "../lib/cg-core.mjs";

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
  try {
    const r = await cgRequest(path, url.searchParams);
    return respond(r.status, r.body, r.ttl, r.source);
  } catch (e) {
    return respond(500, JSON.stringify({ error: e.message }));
  }
};

export const config = { path: "/api/cg/*" };
