// On-paper vs real value logic against mock Coingecko + Jupiter responses: node scripts/test-exit.mjs
import assert from "node:assert/strict";
import { scanWallet, totals, kindOf, USDC, WSOL } from "../src/lib/exit.js";

const W = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";
const DEEP = "Deep1111111111111111111111111111111111111111";
const THIN = "Thin1111111111111111111111111111111111111111";
const DEAD = "Dead1111111111111111111111111111111111111111";
const DUST = "Dust1111111111111111111111111111111111111111";
const LAG = "Lag11111111111111111111111111111111111111111";
const STALE = "Sta11111111111111111111111111111111111111111";
const FAIL = "Fai11111111111111111111111111111111111111111";
const NOPRICE = "Nop11111111111111111111111111111111111111111";
const PFAIL = "Pfa11111111111111111111111111111111111111111";

const bal = (address, symbol, balance, price, decimals = 6) => ({
  address, symbol, name: symbol, decimals,
  balance: String(balance), balance_raw: String(BigInt(Math.round(balance * 10 ** decimals))),
  price_usd: String(price), value_usd: String(balance * price), total_reserve_in_usd: "50000",
});

const cgCalls = [];
const cg = async (path) => {
  cgCalls.push(path);
  if (path.endsWith("/balances")) {
    return { data: { attributes: { balances: [
      bal("11111111111111111111111111111111", "SOL", 2, 100, 9), // native -> quoted as wSOL
      bal(DEEP, "DEEP", 1000, 1),
      bal(THIN, "THIN", 1000, 1),
      bal(DEAD, "DEAD", 500, 1),
      bal(DUST, "DUST", 0.5, 1), // $0.50: ignored
      bal(USDC, "USDC", 250, 1),
      bal(LAG, "LAG", 100, 1), // quote above paper (stale Coingecko price)
      bal(STALE, "STALE", 300, 1), // paper price 50% too high, tiny price impact
      bal(WSOL, "WSOL", 1, 100, 9), // wrapped SOL next to native: one row
      bal(FAIL, "FAIL", 400, 1), // Jupiter errors for this one
      bal(PFAIL, "PFAIL", 10, 1), // full quote works, smaller probes error
      { ...bal(NOPRICE, "NOPRICE", 1000, 1), price_usd: null, value_usd: null }, // no Coingecko price
    ] } } };
  }
  if (path.includes("/tokens/multi/")) {
    return { data: path.split("/").pop().split(",").map((a) => ({ attributes: { address: a, image_url: "missing.png", volume_usd: { h24: a === THIN ? "400" : "1000000" }, total_reserve_in_usd: "50000" } })) };
  }
  throw new Error(`unexpected ${path}`);
};

// THIN: price impact grows with size: 1000 tokens -> 30%, 500 -> 12%, 250 -> 4%, 100 -> 1%
const thinImpact = (tokens) => (tokens >= 1000 ? 0.3 : tokens >= 500 ? 0.12 : tokens >= 250 ? 0.04 : 0.01);
const jupCalls = [];
const jup = async ({ inputMint, outputMint, amount }) => {
  jupCalls.push({ inputMint, amount });
  assert.equal(outputMint, USDC);
  const tokens = Number(amount) / 1e6;
  if (inputMint === WSOL) return { outAmount: String(Math.round((Number(amount) / 1e9) * 99.5 * 1e6)), priceImpactPct: "0.0005", routePlan: [{ swapInfo: { label: "Whirlpool" } }] };
  if (inputMint === DEEP) return { outAmount: String(Math.round(tokens * 0.995 * 1e6)), priceImpactPct: "0.001", routePlan: [] };
  if (inputMint === THIN) {
    const i = thinImpact(tokens);
    return { outAmount: String(Math.round(tokens * (1 - i) * 1e6)), priceImpactPct: String(i), routePlan: [{ swapInfo: { label: "Pump.fun Amm" } }, { swapInfo: { label: "Pump.fun Amm" } }] };
  }
  if (inputMint === LAG) return { outAmount: String(130 * 1e6), priceImpactPct: "0", routePlan: [] };
  if (inputMint === STALE) return { outAmount: String(Math.round(tokens * 0.5 * 1e6)), priceImpactPct: "0.001", routePlan: [] };
  if (inputMint === DEAD) return null; // not tradable
  if (inputMint === FAIL) throw new Error("Jupiter 503");
  if (inputMint === PFAIL) {
    if (tokens < 10) throw new Error("Jupiter 503");
    return { outAmount: String(7 * 1e6), priceImpactPct: "0.3", routePlan: [] };
  }
  throw new Error(`unexpected quote ${inputMint}`);
};

const { rows, unpriced } = await scanWallet(cg, jup, W);
const by = Object.fromEntries(rows.map((r) => [r.symbol, r]));

assert.equal(rows.length, 9, "dust under $1 ignored, SOL + wSOL merged");
assert.equal(by.PFAIL.kind, "trap");
assert.deepEqual(by.PFAIL.safe, { 0.02: null, 0.05: null }, "failed probe = unknown, not none");
assert.equal(unpriced, 1, "tokens without a Coingecko price are counted, not listed");
assert.equal(by.FAIL.kind, "failed", "a failing quote marks only that row");
assert.equal(rows.at(-1).symbol, "FAIL", "failed rows go last");
assert.equal(by.SOL.raw, "3000000000");
assert.equal(by.SOL.paper, 300);
assert.equal(by.STALE.kind, "trap");
assert.equal(by.STALE.safe[0.05], 0, "no painless amount when every piece sells 50% under paper");
assert.ok(!jupCalls.some((c) => c.inputMint === USDC), "stablecoins are cash, no quote");
assert.equal(by.USDC.real, 250);
assert.equal(by.SOL.token, WSOL);
assert.equal(by.SOL.real, 298.5);
assert.equal(by.SOL.kind, "fine");

assert.equal(by.DEAD.noRoute, true);
assert.equal(by.DEAD.real, 0);
assert.equal(by.DEAD.kind, "stuck");

assert.equal(by.THIN.real, 700);
assert.equal(by.THIN.kind, "trap");
assert.equal(by.THIN.safe[0.05], 250, "can sell 25% of the bag under 5% impact");
assert.equal(by.THIN.safe[0.02], 100, "10% under 2%");
assert.equal(by.THIN.daysOfVolume, 2.5, "bag = 2.5 days of volume");
assert.equal(jupCalls.filter((c) => c.inputMint === THIN).length, 4, "probing stops once a piece is under 2%");
assert.equal(jupCalls.filter((c) => c.inputMint === DEEP).length, 1, "no probing when a full exit is painless");
assert.equal(by.DEEP.safe[0.02], 1000);

assert.equal(by.LAG.real, 100, "a quote above paper is capped at paper");
assert.equal(by.LAG.lost, 0);
assert.equal(by.DEAD.image, null, "Coingecko's 'missing' placeholder logo is dropped");

assert.equal(rows[0].symbol, "DEAD", "sorted by dollars lost");
assert.equal(rows[1].symbol, "THIN");

const t = totals(rows);
assert.equal(t.count, 8, "failed row left out");
assert.equal(t.failed, 1);
assert.equal(t.paper, 300 + 1000 + 1000 + 500 + 250 + 100 + 300 + 10);
assert.equal(t.real, 298.5 + 995 + 700 + 0 + 250 + 100 + 150 + 7);
assert.equal(t.stuck, 1);
assert.equal(t.trap, 3);
assert.equal(t.worst.symbol, "DEAD");
assert.equal(kindOf({ noRoute: false, impact: 0.06, loss: 0.01 }), "thin");
assert.equal(cgCalls.length, 2);

console.log("ok exit");
