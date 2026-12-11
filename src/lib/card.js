// Draws the shareable "on paper vs real" card (1200x675, for X) and returns a PNG data URL.

export const usd = (v) =>
  v == null
    ? "n/a"
    : (v < 0 ? "-$" : "$") + Math.abs(v).toLocaleString("en-US", { maximumFractionDigits: Math.abs(v) < 10 ? 2 : 0 });

const BG = "#0b0a10";
const PANEL = "#121119";
const LINE = "#26233a";
const TEXT = "#f2f2f3";
const MUTED = "#8e8aa6";
const GREEN = "#14f195"; // Solana green
const PURPLE = "#9945ff"; // Solana purple
const RED = "#ff5c5c";
const FONT = "Inter, system-ui, sans-serif";

function roundRect(x, px, py, w, h, r) {
  x.beginPath();
  x.moveTo(px + r, py);
  x.arcTo(px + w, py, px + w, py + h, r);
  x.arcTo(px + w, py + h, px, py + h, r);
  x.arcTo(px, py + h, px, py, r);
  x.arcTo(px, py, px + w, py, r);
  x.closePath();
}

// Solana purple -> green gradient across [px, px + w]
function solGrad(x, px, w) {
  const g = x.createLinearGradient(px, 0, px + w, 0);
  g.addColorStop(0, PURPLE);
  g.addColorStop(0.5, "#5497d5");
  g.addColorStop(1, "#19fb9b");
  return g;
}

function gradText(x, text, px, py) {
  const w = x.measureText(text).width;
  x.save();
  x.shadowColor = "rgba(153,69,255,0.45)";
  x.shadowBlur = 30;
  x.fillStyle = solGrad(x, px, w);
  x.fillText(text, px, py);
  x.restore();
}

// name = [plain part, gradient part] of the app name; site = the URL printed in the footer
export function drawCard({ name, site, wallet, t, rows }) {
  const W = 1200;
  const H = 675;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const x = c.getContext("2d");

  x.fillStyle = BG;
  x.fillRect(0, 0, W, H);
  for (const [cx, cy, r, rgb, a] of [[120, -40, 560, "153,69,255", 0.22], [W - 120, 40, 520, "20,241,149", 0.13]]) {
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, `rgba(${rgb},${a})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    x.fillStyle = g;
    x.fillRect(0, 0, W, H);
  }
  x.fillStyle = solGrad(x, 0, W);
  x.fillRect(0, 0, W, 6);

  const [plain, colored] = name;
  x.font = `900 30px ${FONT}`;
  x.fillStyle = TEXT;
  x.fillText(`${plain} `, 64, 84);
  const cx = 64 + x.measureText(`${plain} `).width;
  x.fillStyle = solGrad(x, cx, x.measureText(colored).width);
  x.fillText(colored, cx, 84);

  x.fillStyle = MUTED;
  x.font = `600 22px ${FONT}`;
  x.textAlign = "right";
  x.fillText(`${wallet.slice(0, 4)}...${wallet.slice(-4)} · Solana`, W - 64, 84);
  x.textAlign = "left";

  // paper (struck through) -> real
  x.fillStyle = MUTED;
  x.font = `700 22px ${FONT}`;
  x.fillText("MY BAGS ON PAPER", 64, 168);
  x.fillText("WHAT THEY'D REALLY SELL FOR", 560, 168);

  x.font = `800 72px ${FONT}`;
  x.fillStyle = "#6e6a85";
  const paper = usd(t.paper);
  x.fillText(paper, 64, 252);
  const pw = x.measureText(paper).width;
  x.fillStyle = RED;
  x.fillRect(60, 226, pw + 8, 5);

  x.fillStyle = MUTED;
  x.font = `800 56px ${FONT}`;
  x.fillText("→", 470, 248);

  x.font = `900 96px ${FONT}`;
  gradText(x, usd(t.real), 560, 262);

  const pill = t.lost >= 1 ? `${usd(t.lost)} (${(t.pct * 100).toFixed(1)}%) evaporates on the way out` : "My bags are liquid: paper is real";
  x.font = `800 24px ${FONT}`;
  const vw = x.measureText(pill).width + 44;
  const bad = t.lost >= 1;
  x.fillStyle = bad ? "rgba(255,92,92,0.14)" : "rgba(20,241,149,0.14)";
  roundRect(x, 64, 304, vw, 50, 25);
  x.fill();
  x.fillStyle = bad ? RED : GREEN;
  x.fillText(pill, 86, 338);

  const worst = t.worst;
  const stuck = rows.filter((r) => r.kind === "stuck");
  const tiles = [
    ["tokens checked", String(t.count)],
    ["can't be sold at all", stuck.length ? `${stuck.length} · ${usd(stuck.reduce((s, r) => s + r.paper, 0))}` : "none"],
    ["biggest leak", worst ? `${worst.symbol} -${usd(worst.lost)}` : "none"],
  ];
  const gap = 16;
  const tw = (W - 128 - gap * 2) / 3;
  tiles.forEach(([label, value], i) => {
    const px = 64 + i * (tw + gap);
    x.fillStyle = PANEL;
    roundRect(x, px, 400, tw, 130, 18);
    x.fill();
    x.strokeStyle = LINE;
    x.lineWidth = 2;
    x.stroke();
    x.fillStyle = MUTED;
    x.font = `600 19px ${FONT}`;
    x.fillText(label, px + 22, 440);
    x.fillStyle = i > 0 && value !== "none" ? RED : TEXT;
    x.font = `800 36px ${FONT}`;
    let v = value;
    while (x.measureText(v).width > tw - 44 && v.length > 4) v = `${v.slice(0, -2)}…`;
    x.fillText(v, px + 22, 496);
  });

  x.fillStyle = MUTED;
  x.font = `500 20px ${FONT}`;
  x.fillText(site, 64, 612);
  x.textAlign = "right";
  x.fillText("data: Coingecko API · quotes: Jupiter", W - 64, 612);

  return c.toDataURL("image/png");
}
