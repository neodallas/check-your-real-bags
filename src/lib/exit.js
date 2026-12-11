// Paper value vs real exit value of a Solana wallet.
// Paper: Coingecko balances (amount x price). Real: what selling the bag for USDC would
// return right now, from Jupiter's quote API. Both fetchers are injected for tests.
//   cg(path, params)  -> Coingecko JSON (through our proxy)
//   jup(params)       -> Jupiter quote JSON, or null when the token can't be sold (no route)

export const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const USDT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";
export const WSOL = "So11111111111111111111111111111111111111112";
const NATIVE = "11111111111111111111111111111111";
const CASH = new Set([USDC, USDT]);

export const MIN_PAPER = 1; // ignore bags worth less than $1 on paper
export const PAIN = [0.02, 0.05]; // "sell without losing more than 2% / 5%"
const STEPS = [0.5, 0.25, 0.1, 0.03]; // fractions probed when a full exit hurts

const num = (v) => (v === null || v === undefined || v === "" ? 0 : Number(v));

async function pool(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i], i);
      }
    })
  );
  return out;
}

// Bags worth >= $1 on paper, one per mint (native SOL and wSOL are merged: both sell as wSOL).
// `unpriced` counts tokens Coingecko has no price for: they can't be shown on paper.
export async function holdings(cg, wallet) {
  const byMint = new Map();
  let unpriced = 0;
  for (let page = 1; page <= 10; page++) {
    const res = await cg(`/onchain/wallets/${wallet}/balances`, { networks: "solana", per_page: 100, page });
    const list = res.data?.attributes?.balances || [];
    for (const b of list) {
      const decimals = b.decimals ?? 0;
      const raw = /^\d+/.exec(String(b.balance_raw ?? "0"))?.[0] || "0";
      if (raw === "0") continue;
      if (b.price_usd === null || b.price_usd === undefined) {
        unpriced++;
        continue;
      }
      const amount = b.balance !== null && b.balance !== undefined ? num(b.balance) : num(raw) / 10 ** decimals;
      const token = b.address === NATIVE ? WSOL : b.address;
      const prev = byMint.get(token);
      if (prev) {
        prev.raw = (BigInt(prev.raw) + BigInt(raw)).toString();
        prev.amount += amount;
        prev.paper += num(b.value_usd);
        continue;
      }
      byMint.set(token, {
        token,
        symbol: token === WSOL ? "SOL" : b.symbol || "?",
        name: b.name || "",
        decimals,
        raw,
        amount,
        price: num(b.price_usd),
        paper: num(b.value_usd),
        reserve: num(b.total_reserve_in_usd),
      });
    }
    if (list.length < 100) break;
  }
  const bags = [...byMint.values()].filter((r) => r.paper >= MIN_PAPER);
  return { bags, unpriced };
}

// logos and 24h volume, 30 tokens per call
export async function tokenMeta(cg, tokens) {
  const out = new Map();
  for (let i = 0; i < tokens.length; i += 30) {
    const res = await cg(`/onchain/networks/solana/tokens/multi/${tokens.slice(i, i + 30).join(",")}`);
    for (const t of res.data || []) {
      const a = t.attributes;
      out.set(a.address, { image: a.image_url && !a.image_url.includes("missing") ? a.image_url : null, volume: num(a.volume_usd?.h24), reserve: num(a.total_reserve_in_usd) });
    }
  }
  return out;
}

const part = (raw, f) => ((BigInt(raw) * BigInt(Math.round(f * 10000))) / 10000n).toString();

// USD you'd get for `raw` units of `token`, or null if it can't be sold
export async function sellQuote(jup, token, raw, decimals) {
  if (CASH.has(token)) return { usd: num(raw) / 10 ** decimals, impact: 0, route: "cash" };
  if (raw === "0") return { usd: 0, impact: 0, route: "" };
  const q = await jup({ inputMint: token, outputMint: USDC, amount: raw, slippageBps: 5000 });
  if (!q || !q.outAmount) return null;
  const route = (q.routePlan || []).map((r) => r.swapInfo?.label).filter(Boolean);
  return { usd: num(q.outAmount) / 1e6, impact: Math.max(0, num(q.priceImpactPct)), route: [...new Set(route)].join(" > ") };
}

// Coingecko's price can lag the pool by a few %; that much difference vs paper is not pain
const STALE_TOL = 0.03;

// biggest share of the bag you can sell while moving the price by at most `limit`
// (Jupiter's price impact) and getting at most `limit` (+ lag tolerance) less than paper
function painless(probes, limit) {
  const ok = probes.filter((p) => p.impact <= limit && p.loss <= limit + STALE_TOL).map((p) => p.f);
  return ok.length ? Math.max(...ok) : 0;
}

export async function valueBag(jup, h) {
  const full = await sellQuote(jup, h.token, h.raw, h.decimals);
  if (!full) return { ...h, real: 0, loss: 1, lost: h.paper, impact: 1, route: "", noRoute: true, safe: { 0.02: 0, 0.05: 0 } };
  const lossAt = (usd, f) => Math.max(0, 1 - usd / (h.paper * f));
  const probes = [{ f: 1, impact: full.impact, loss: lossAt(full.usd, 1) }];
  const hurts = (p) => p.impact > PAIN[0] || p.loss > PAIN[0] + STALE_TOL;
  let probeFailed = false;
  if (hurts(probes[0])) {
    for (const f of STEPS) {
      let q;
      try {
        q = await sellQuote(jup, h.token, part(h.raw, f), h.decimals);
      } catch {
        probeFailed = true; // "sell w/o pain" is unknown, not "none"
        break;
      }
      const p = q ? { f, impact: q.impact, loss: lossAt(q.usd, f) } : { f, impact: 1, loss: 1 };
      probes.push(p);
      if (!hurts(p)) break; // smaller pieces won't hurt more
    }
  }
  // A quote above paper means Coingecko's price lags; real is capped at paper so the
  // totals only ever show what evaporates, never a fake gain.
  const real = Math.min(full.usd, h.paper);
  return {
    ...h,
    real,
    loss: h.paper > 0 ? 1 - real / h.paper : 0,
    lost: h.paper - real,
    impact: full.impact,
    route: full.route,
    noRoute: false,
    // a failed probe leaves a limit unknown (null) unless a passing probe already answered it
    safe: Object.fromEntries(PAIN.map((p) => {
      const v = painless(probes, p) * h.paper;
      return [p, probeFailed && v === 0 ? null : v];
    })),
  };
}

export function kindOf(r) {
  if (r.failed) return "failed";
  if (r.noRoute) return "stuck";
  if (r.impact > 0.2 || r.loss > 0.2) return "trap";
  if (r.impact > 0.05 || r.loss > 0.05) return "thin";
  return "fine";
}

// Returns { rows, unpriced }. A bag whose quote fails (network, outage, rate limit) becomes a
// `failed` row and stays out of the totals; it never sinks the whole scan.
export async function scanWallet(cg, jup, wallet, { onProgress = () => {} } = {}) {
  onProgress("Reading your wallet");
  const { bags, unpriced } = await holdings(cg, wallet);
  const meta = await tokenMeta(cg, bags.map((b) => b.token)).catch(() => new Map());
  let done = 0;
  onProgress(`Asking for real sell quotes (0/${bags.length})`);
  const rows = await pool(bags, 3, async (h) => {
    const m = meta.get(h.token) || {};
    const base = { ...h, image: m.image || null, volume: m.volume || 0, reserve: h.reserve || m.reserve || 0 };
    let r;
    try {
      r = await valueBag(jup, base);
    } catch (e) {
      r = { ...base, failed: true, error: e.message, real: 0, loss: 0, lost: 0, impact: 0, route: "", noRoute: false, safe: { 0.02: 0, 0.05: 0 } };
    }
    onProgress(`Asking for real sell quotes (${++done}/${bags.length})`);
    return {
      ...r,
      kind: kindOf(r),
      daysOfVolume: r.volume > 0 ? r.paper / r.volume : null,
      shareOfLiquidity: r.reserve > 0 ? r.paper / r.reserve : null,
    };
  });
  rows.sort((a, b) => (a.failed ? 1 : 0) - (b.failed ? 1 : 0) || b.lost - a.lost || b.paper - a.paper);
  return { rows, unpriced };
}

// failed rows are left out: their real value is unknown
export function totals(rows) {
  const ok = rows.filter((r) => !r.failed);
  const paper = ok.reduce((s, r) => s + r.paper, 0);
  const real = ok.reduce((s, r) => s + r.real, 0);
  const lost = Math.max(0, paper - real);
  const worst = ok.filter((r) => r.lost > 0).sort((a, b) => b.lost - a.lost)[0] || null;
  return {
    count: ok.length,
    paper,
    real,
    lost,
    pct: paper > 0 ? lost / paper : 0,
    stuck: ok.filter((r) => r.kind === "stuck").length,
    trap: ok.filter((r) => r.kind === "trap").length,
    failed: rows.length - ok.length,
    worst,
  };
}
