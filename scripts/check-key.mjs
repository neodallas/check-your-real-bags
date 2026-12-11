// Confirms the key in .env works (never prints the key itself).
import { apiKey, cgRaw } from "./env.mjs";

const key = apiKey();
console.log(`key present: ${key.length} chars`);
const ping = await cgRaw("/ping");
console.log("ping:", ping.status, JSON.stringify(ping.body));
const usage = await cgRaw("/key");
console.log("key info:", usage.status, JSON.stringify(usage.body));
