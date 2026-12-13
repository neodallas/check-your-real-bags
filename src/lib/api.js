// Browser-side fetcher. Goes through the Netlify proxy, so no API key here.
export async function cg(path, params = {}) {
  const qs = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null)
  ).toString();
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(`/api/cg${path}${qs ? `?${qs}` : ""}`);
    if (res.status === 429) {
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
      continue;
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = body?.error || body?.status?.error_message || body?.errors?.[0]?.title || res.statusText;
      throw new Error(`Coingecko ${res.status}: ${msg}`);
    }
    return body;
  }
  throw new Error("Coingecko rate limit, try again in a minute");
}
