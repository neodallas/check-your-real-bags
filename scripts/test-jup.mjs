// Jupiter client: only real "no route" answers mean "can't sell"; anything else is an error.
import assert from "node:assert/strict";
import { jup, clearQuotes, setWaitListener } from "../src/lib/jup.js";

const res = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers });
const fake = (...replies) => {
  const calls = [];
  const fn = async (url) => {
    calls.push(url);
    return replies.shift();
  };
  return { fn, calls };
};
const nowait = async () => {};
let n = 0;
const q = () => ({ inputMint: `m${++n}`, outputMint: "USDC", amount: "1" });

// a quote
let f = fake(res(200, { outAmount: "5" }));
assert.equal((await jup(q(), { fetchFn: f.fn, wait: nowait })).outAmount, "5");

// no route -> null, remembered for a minute
const p = q();
f = fake(res(400, { errorCode: "TOKEN_NOT_TRADABLE" }));
assert.equal(await jup(p, { fetchFn: f.fn, wait: nowait }), null);
assert.equal(await jup(p, { fetchFn: f.fn, wait: nowait }), null);
assert.equal(f.calls.length, 1);
assert.equal(await jup(q(), { fetchFn: fake(res(400, { errorCode: "NO_ROUTES_FOUND" })).fn }), null);

// other 4xx / 5xx are errors, not "unsellable", and are not remembered
const e = q();
await assert.rejects(jup(e, { fetchFn: fake(res(401, { error: "key required" })).fn }), /Jupiter 401/);
await assert.rejects(jup(q(), { fetchFn: fake(res(400, { errorCode: "INVALID_AMOUNT" })).fn }), /INVALID_AMOUNT/);
await assert.rejects(jup(q(), { fetchFn: fake(res(503, {})).fn }), /Jupiter 503/);
assert.equal((await jup(e, { fetchFn: fake(res(200, { outAmount: "1" })).fn })).outAmount, "1");

// 429 waits and retries (and tells the UI how long); four in a row give up
const waits = [];
setWaitListener((until) => waits.push(until - Date.now()));
const reset = String(Math.floor(Date.now() / 1000) + 30);
f = fake(res(429, {}, { "x-ratelimit-reset": reset }), res(200, { outAmount: "7" }));
assert.equal((await jup(q(), { fetchFn: f.fn, wait: nowait })).outAmount, "7");
assert.equal(waits.length, 1);
assert.ok(waits[0] > 25_000 && waits[0] <= 31_500, "pause until the reset, told to the listener");
setWaitListener(null);
f = fake(res(429, {}), res(429, {}), res(429, {}), res(429, {}));
await assert.rejects(jup(q(), { fetchFn: f.fn, wait: nowait }), /rate limit/);

// clearQuotes forgets remembered answers (Refresh)
clearQuotes();
f = fake(res(200, { outAmount: "9" }));
assert.equal((await jup(p, { fetchFn: f.fn, wait: nowait })).outAmount, "9");

console.log("ok jup");
