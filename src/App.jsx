import { useEffect, useMemo, useRef, useState } from "react";
import { cg } from "./lib/api.js";
import { jup, clearQuotes, setWaitListener } from "./lib/jup.js";
import { scanWallet, totals } from "./lib/exit.js";
import { drawCard, usd } from "./lib/card.js";

// app name (also used on the card; keep index.html in sync). The part from "real" on is drawn in the gradient.
const APP_NAME = "Check your real bags";
const SITE_URL = "realbags.netlify.app";
const splitName = (name) => {
  const up = name.toUpperCase();
  const i = up.indexOf("REAL");
  return i > 0 ? [up.slice(0, i).trim(), up.slice(i)] : [up, ""];
};

// a public wallet with many memecoin bags, for trying the app without your own address
const DEMO_WALLET = "F2CpQV2RsMMXL1sRqy2ewq3vLuSyvvQT29kt5tYd8G6t";
const isSolAddress = (s) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
const short = (a) => `${a.slice(0, 4)}...${a.slice(-4)}`;
const pct = (v) => `${(v * 100).toFixed(v >= 0.1 ? 0 : 1)}%`;
const KIND = {
  stuck: { label: "can't sell", tip: "No route to sell this token right now: it is only worth something on paper." },
  trap: { label: "exit trap", tip: "Selling it all at once returns over 20% less than its paper value." },
  thin: { label: "thin", tip: "Selling it all at once returns over 5% less than its paper value." },
  failed: { label: "no quote", tip: "Jupiter didn't answer for this token. Press Check my bags again to retry." },
  fine: { label: "", tip: "" },
};
const safeTxt = (v, paper) => (v === null ? "?" : v >= paper * 0.999 ? "all" : v <= 0 ? "none" : usd(v));
const hashWallet = () => {
  try {
    const h = decodeURIComponent(window.location.hash.slice(1));
    return isSolAddress(h) ? h : "";
  } catch {
    return ""; // a broken link (#%E0) just opens the empty page
  }
};

// back to the start screen: drop the #wallet from the address (as a new history entry, so
// "Back" returns to the result) and let Check's hashchange listener clear everything
const goHome = () => {
  if (window.location.hash) window.history.pushState(null, "", window.location.pathname + window.location.search);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
};

// data:image/png;base64,... -> Blob, without fetch (the CSP doesn't allow fetching data: URLs)
const dataUrlBlob = (url) => {
  const [head, b64] = url.split(",");
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: head.slice(5, head.indexOf(";")) });
};

// Solana mark: three slanted bars in the purple -> green gradient
function SolMark() {
  return (
    <svg className="sol" viewBox="0 0 24 20" aria-hidden="true">
      <defs>
        <linearGradient id="solg" x1="0" y1="20" x2="24" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#9945FF" />
          <stop offset="1" stopColor="#14F195" />
        </linearGradient>
      </defs>
      <path fill="url(#solg)" d="M4.3 15.1h18.9l-3.5 3.6H0.8zM4.3 1.3h18.9l-3.5 3.6H0.8zM19.7 8.2H0.8l3.5 3.6h18.9z" />
    </svg>
  );
}

function Logo() {
  const [a, b] = splitName(APP_NAME);
  return (
    <a className="logo" href="/" onClick={(e) => { e.preventDefault(); goHome(); }}>
      {a} <b>{b}</b>
    </a>
  );
}

function BagTable({ rows, off, toggle }) {
  return (
    <div className="panel">
      <div className="panel-head">
        <h2>Your bags</h2>
        <small>{rows.length} tokens · sorted by what evaporates · untick junk to leave it out</small>
      </div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th></th>
              <th>Token</th>
              <th className="num">On paper</th>
              <th className="num">Real, sold now</th>
              <th className="num">Evaporates</th>
              <th className="num" title="How much of the bag you can sell in one go while losing at most 2% / 5%">Sell w/o pain 2% / 5%</th>
              <th className="num" title="Your bag compared with the token's trading volume in the last 24h">Bag vs 24h volume</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const k = KIND[r.kind];
              const isOff = off.has(r.token);
              if (r.failed) {
                return (
                  <tr key={r.token} className="off">
                    <td className="c-chk"></td>
                    <td className="c-tok">
                      <div className="tokcell">
                        {r.image ? <img src={r.image} alt="" /> : <span className="noimg" />}
                        <b title={r.name}>{r.symbol}</b>
                        <span className="tag failed" title={`${k.tip} (${r.error})`}>{k.label}</span>
                      </div>
                    </td>
                    <td className="num c-paper" data-label="On paper">{usd(r.paper)}</td>
                    <td className="num muted c-note" colSpan={5}>not counted: Jupiter didn't answer, check again to retry</td>
                  </tr>
                );
              }
              return (
                <tr key={r.token} className={isOff ? "off" : ""}>
                  <td className="c-chk"><input type="checkbox" checked={!isOff} onChange={() => toggle(r.token)} aria-label={`count ${r.symbol}`} /></td>
                  <td className="c-tok">
                    <div className="tokcell">
                      {r.image ? <img src={r.image} alt="" /> : <span className="noimg" />}
                      <b title={r.name}>{r.symbol}</b>
                      {k.label && <span className={`tag ${r.kind}`} title={k.tip}>{k.label}</span>}
                    </div>
                  </td>
                  <td className="num c-paper" data-label="On paper">{usd(r.paper)}</td>
                  <td className="num c-real" data-label="Real, sold now"><b>{usd(r.real)}</b></td>
                  <td className={`num c-lost ${r.lost >= 1 ? "neg" : "muted"}`} data-label="Evaporates">
                    {r.lost >= 1 ? <>-{usd(r.lost)} <small>({pct(r.loss)})</small></> : "—"}
                  </td>
                  <td className="num c-pain" data-label="Sell w/o pain 2% / 5%">
                    {r.noRoute ? "—" : r.safe[0.02] >= r.paper ? <span className="pos">all of it</span> : (
                      <span title="losing at most 2% / at most 5%">{safeTxt(r.safe[0.02], r.paper)} / {safeTxt(r.safe[0.05], r.paper)}</span>
                    )}
                  </td>
                  <td className="num c-vol" data-label="Bag vs 24h volume">
                    {r.daysOfVolume === null ? "—" : r.daysOfVolume >= 0.1
                      ? <span className={r.daysOfVolume >= 1 ? "neg" : ""}>{r.daysOfVolume >= 10 ? Math.round(r.daysOfVolume) : r.daysOfVolume.toFixed(1)}× a day</span>
                      : <span className="muted">tiny</span>}
                  </td>
                  <td className="c-jup">
                    {!r.noRoute && r.route !== "cash" && (
                      <a className="sell" href={`https://jup.ag/swap?sell=${r.token}&buy=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`} target="_blank" rel="noreferrer" title={r.route ? `route: ${r.route}` : ""}>Jupiter ↗</a>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Check({ onActive }) {
  const [input, setInput] = useState(hashWallet);
  const inputRef = useRef(null);
  const [wallet, setWallet] = useState(hashWallet); // set at once for a shared link, so the start screen doesn't flash
  const [rows, setRows] = useState(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [off, setOff] = useState(new Set());
  const [card, setCard] = useState("");
  const [unpriced, setUnpriced] = useState(0);
  const runId = useRef(0); // only the latest scan may write its results
  const [waitUntil, setWaitUntil] = useState(0); // Jupiter rate-limit pause ends at (ms)
  const [, tick] = useState(0);

  // show a countdown while Jupiter's rate limit pauses the scan
  useEffect(() => {
    setWaitListener((until) => setWaitUntil((prev) => Math.max(prev, until)));
    return () => setWaitListener(null);
  }, []);
  useEffect(() => {
    if (waitUntil <= Date.now()) return;
    const id = setInterval(() => (Date.now() >= waitUntil ? setWaitUntil(0) : tick((n) => n + 1)), 1000);
    return () => clearInterval(id);
  }, [waitUntil]);
  const waitLeft = busy && waitUntil > Date.now() ? Math.ceil((waitUntil - Date.now()) / 1000) : 0;

  const value = input.trim();
  const evm = /^0x[0-9a-fA-F]{40}$/.test(value);
  const ok = isSolAddress(value);

  async function run(addr, { fresh = false } = {}) {
    const id = ++runId.current;
    const mine = () => id === runId.current;
    if (fresh) clearQuotes();
    setBusy(true);
    setError("");
    setRows(null);
    setCard("");
    setOff(new Set());
    setUnpriced(0);
    setWaitUntil(0);
    setWallet(addr);
    // a new history entry per wallet, so "Back" returns to the start screen or the previous wallet
    if (hashWallet() !== addr) window.history.pushState(null, "", `#${addr}`);
    try {
      // once the user moves on (another wallet, the start screen), a scan stops asking the APIs,
      // so it doesn't eat into Jupiter's per-minute limit for the next one
      const stop = () => Promise.reject(new Error("cancelled"));
      const cgLive = (...a) => (mine() ? cg(...a) : stop());
      const jupLive = (...a) => (mine() ? jup(...a) : stop());
      const res = await scanWallet(cgLive, jupLive, addr, { onProgress: (s) => mine() && setStatus(s) });
      if (!mine()) return;
      setRows(res.rows);
      setUnpriced(res.unpriced);
    } catch (e) {
      if (mine()) setError(e.message);
    } finally {
      if (mine()) {
        setBusy(false);
        setStatus("");
      }
    }
  }

  // back to the start screen: stop any scan and clear the field and the results
  function reset() {
    runId.current++; // a scan still running won't write its results
    setBusy(false);
    setStatus("");
    setError("");
    setRows(null);
    setCard("");
    setOff(new Set());
    setUnpriced(0);
    setWaitUntil(0);
    setWallet("");
    setInput("");
    window.scrollTo({ top: 0 });
    inputRef.current?.focus();
  }

  const [imgCopied, setImgCopied] = useState("");
  const flash = (msg, set) => {
    set(msg);
    setTimeout(() => set(""), 2500);
  };

  async function copyImage() {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": dataUrlBlob(card) })]);
      flash("Image copied: paste it into your post", setImgCopied);
    } catch {
      flash("This browser can't copy images: use Download PNG", setImgCopied);
    }
  }

  // tell the page whether a wallet is on screen (the start-screen sections hide while it is)
  useEffect(() => onActive?.(!!wallet), [wallet]);

  // a shared link (#address) runs straight away; no address (logo, "Check another wallet",
  // or Back to the start) shows the start screen
  useEffect(() => {
    const go = () => {
      const w = hashWallet();
      if (w) {
        setInput(w);
        run(w);
      } else {
        reset();
      }
    };
    if (hashWallet()) go();
    window.addEventListener("hashchange", go);
    return () => window.removeEventListener("hashchange", go);
  }, []);

  const counted = useMemo(() => (rows || []).filter((r) => !off.has(r.token)), [rows, off]);
  const t = useMemo(() => totals(counted), [counted]);
  const quoted = (rows || []).filter((r) => !r.failed).length; // rows Jupiter answered for
  const stuckUsd = counted.filter((r) => r.kind === "stuck").reduce((s, r) => s + r.paper, 0);

  const toggle = (token) => {
    const next = new Set(off);
    next.has(token) ? next.delete(token) : next.add(token);
    setOff(next);
    setCard("");
  };

  return (
    <>
      <section className="hero">
        <h1>
          What are your bags<br />
          <span className="hl">really worth</span>?
        </h1>
        <p className="sub">
          Your wallet shows price × amount. We ask for a live sell quote for every token: that's what you'd actually get.
        </p>
        <form className="search" onSubmit={(e) => { e.preventDefault(); if (ok && !busy) run(value, { fresh: value === wallet }); }}>
          <input ref={inputRef} aria-label="Solana wallet address" placeholder="Paste a Solana wallet address" value={input}
            onChange={(e) => setInput(e.target.value)} spellCheck={false} />
          <button className="go" disabled={!ok || busy}>{busy ? "Checking..." : "Check my bags"}</button>
        </form>
        {!busy && !rows && (
          <button type="button" className="demo" onClick={() => { setInput(DEMO_WALLET); run(DEMO_WALLET); }}>
            No wallet handy? Try a public memecoin wallet →
          </button>
        )}
        {evm && <p className="error">That's an EVM address. This works with Solana wallets only.</p>}
        <p className="trust">
          Read-only: just paste an address. No wallet connection, no signatures, addresses aren't saved. Sell quotes come from Jupiter and only include the token and amount.
        </p>
      </section>

      {status && (
        <p className="status">
          {status}...
          {waitLeft > 0 && <><br /><small>Jupiter allows ~100 quotes a minute: pausing {waitLeft}s, then carrying on.</small></>}
        </p>
      )}
      {error && <p className="error">{error}</p>}

      {rows && rows.length === 0 && <p className="status">No tokens worth $1 or more in this wallet.</p>}

      {rows && rows.length > 0 && quoted === 0 && (
        <p className="error">Jupiter didn't answer for any of the {rows.length} tokens ({rows[0].error}). Try again in a minute.</p>
      )}

      {/* shown as long as any token got a quote, even if the user unticked them all */}
      {rows && quoted > 0 && (
        <>
          <section className="verdict">
            <div className="label"><span className="addr">{short(wallet)}</span> · if you sold everything right now</div>
            <div className="pair">
              <div><small>on paper</small><s>{usd(t.paper)}</s></div>
              <div className="arrow">→</div>
              <div><small>real</small><b className="hl">{usd(t.real)}</b></div>
            </div>
            {t.count === 0 ? (
              <span className="pill">Every token is unticked: tick some in the table to count them</span>
            ) : (
              <span className={`pill ${t.pct >= 0.02 ? "bad" : ""}`}>
                {t.lost >= 1 ? `${usd(t.lost)} (${pct(t.pct)}) evaporates on the way out` : "Your bags are liquid: paper is real"}
              </span>
            )}
            <div><button type="button" className="another" onClick={goHome}>← Check another wallet</button></div>
          </section>

          <section className="stats">
            <div><span>on paper</span><b>{usd(t.paper)}</b></div>
            <div><span>real, sold now</span><b className="pos">{usd(t.real)}</b></div>
            <div><span>evaporates</span><b className={t.lost >= 1 ? "neg" : ""}>{usd(t.lost)}</b></div>
            <div><span>can't be sold</span><b className={t.stuck ? "neg" : ""}>{t.stuck ? `${t.stuck} · ${usd(stuckUsd)}` : "none"}</b></div>
          </section>

          {t.failed > 0 && (
            <p className="warn">
              {t.failed} token{t.failed === 1 ? "" : "s"} got no quote from Jupiter and {t.failed === 1 ? "is" : "are"} left out of the totals. Press "Check my bags" again to retry.
            </p>
          )}

          <BagTable rows={rows} off={off} toggle={toggle} />

          <p className="note">
            Real = a live Jupiter quote for selling the whole bag for USDC right now (before network fees). "Sell w/o pain" = how much
            you can sell in one go while getting at most 2% / 5% less than the paper value. Prices and liquidity change every minute.
            {unpriced > 0 && ` ${unpriced} token${unpriced === 1 ? "" : "s"} in this wallet ${unpriced === 1 ? "has" : "have"} no Coingecko price (often spam or brand-new tokens) and ${unpriced === 1 ? "isn't" : "aren't"} listed.`}
          </p>

          <div className="actions">
            <button className="go big" disabled={t.count === 0} onClick={() => setCard(drawCard({ name: splitName(APP_NAME), site: SITE_URL, wallet, t, rows: counted }))}>Make my card</button>
            <button type="button" className="another" onClick={goHome}>← Check another wallet</button>
          </div>
          {card && (
            <div className="share">
              <img src={card} alt="paper value vs real value card" />
              <div className="share-actions">
                <a className="btn" href={card} download="check-your-real-bags.png">Download PNG</a>
                <button type="button" onClick={copyImage}>Copy image</button>
                <button type="button" onClick={goHome}>Check another wallet</button>
                {imgCopied && <small className="note copied">{imgCopied}</small>}
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}

const AUTHOR = "0xNeodallas";
const AUTHOR_URL = "https://x.com/0xNeodallas";
const REPO_URL = "https://github.com/neodallas/check-your-real-bags";

export default function App() {
  // a wallet is being checked or shown: the start-screen sections step aside
  const [active, setActive] = useState(() => !!hashWallet());
  return (
    <>
      <header className="bar">
        <div className="bar-in">
          <Logo />
          <nav>
            {!active && (
              <>
                <a href="#how" onClick={(e) => { e.preventDefault(); document.getElementById("how").scrollIntoView({ behavior: "smooth" }); }}>How it works</a>
                <a href="#safety" onClick={(e) => { e.preventDefault(); document.getElementById("safety").scrollIntoView({ behavior: "smooth" }); }}>Safety</a>
              </>
            )}
            <a href={REPO_URL} target="_blank" rel="noreferrer">GitHub</a>
          </nav>
          <span className="chip"><SolMark /> Solana</span>
        </div>
      </header>
      <main>
        <Check onActive={setActive} />

        {!active && (<>
        <section className="how" id="how">
          <h3>How it works</h3>
          <div className="steps">
            <div><b>1 · Paper</b>Coingecko reads every token in the wallet with its amount, price and value. That's the number your wallet shows.</div>
            <div><b>2 · Real</b>For each token we ask Jupiter for a live quote to sell the whole bag for USDC. That's what you'd actually get.</div>
            <div><b>3 · The gap</b>Thin pools, price impact and dead tokens: you see what evaporates and how much you could sell without pain.</div>
          </div>
        </section>

        <section className="safe" id="safety">
          <h3>Stay safe</h3>
          <ul>
            <li><b>Never</b> share a seed phrase or private key, or sign anything to "check" or "unlock" a wallet. This site only needs a public address.</li>
            <li>We never DM first and never send claim links. Anyone who does is a scammer.</li>
            <li>We don't trade for you: "Jupiter ↗" just opens jup.ag, where you'd review and sign the swap yourself.</li>
          </ul>
        </section>
        </>)}

        <footer>
          <span>Built by <a href={AUTHOR_URL} target="_blank" rel="noreferrer">@{AUTHOR}</a> · open source on <a href={REPO_URL} target="_blank" rel="noreferrer">GitHub</a></span>
          <span>Prices, balances and liquidity: <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Coingecko API</a> · sell quotes: <a href="https://jup.ag" target="_blank" rel="noreferrer">Jupiter</a></span>
          <span>Made for the Long Tail hackathon · Coingecko API x Superteam · estimates, not financial advice</span>
        </footer>
      </main>
    </>
  );
}
