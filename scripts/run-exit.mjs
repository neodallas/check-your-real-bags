// On-paper vs real value of a wallet, against the real APIs (Coingecko key from .env, never printed).
// Usage: node scripts/run-exit.mjs <wallet>
import { cgRaw } from "./env.mjs";
import { scanWallet, totals } from "../src/lib/exit.js";
import { jup } from "../src/lib/jup.js";

const wallet = process.argv[2];
let cgCalls = 0;
let jupCalls = 0;
const cg = async (path, params) => {
  cgCalls++;
  const r = await cgRaw(path, params);
  if (r.status !== 200) throw new Error(`${r.status} ${path}`);
  return r.body;
};
const jupCounted = (p) => { jupCalls++; return jup(p); };

const t = Date.now();
const { rows, unpriced } = await scanWallet(cg, jupCounted, wallet, { onProgress: () => {} });
const usd = (v) => `$${Math.round(v).toLocaleString("en-US")}`;
for (const r of rows) {
  console.log(
    `${r.kind.padEnd(6)} ${r.symbol.slice(0, 10).padEnd(10)} paper ${usd(r.paper).padStart(9)} real ${usd(r.real).padStart(9)} loss ${(r.loss * 100).toFixed(1).padStart(5)}% impact ${(r.impact * 100).toFixed(1).padStart(5)}%` +
    `  safe2% ${usd(r.safe[0.02])} safe5% ${usd(r.safe[0.05])}  vol24 ${usd(r.volume)} days ${r.daysOfVolume?.toFixed(2) ?? "-"}  ${r.route}`
  );
}
const t2 = totals(rows);
console.log("\ntotals", { ...t2, worst: t2.worst?.symbol, unpriced }, "cg calls", cgCalls, "jup calls", jupCalls, "ms", Date.now() - t);
