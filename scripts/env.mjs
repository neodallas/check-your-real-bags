// Reads COINGECKO_API_KEY from .env without printing it.
import { readFileSync } from "node:fs";

export function apiKey() {
  let text = "";
  try {
    text = readFileSync(new URL("../.env", import.meta.url), "utf8");
  } catch {
    throw new Error(".env not found");
  }
  const line = text.split(/\r?\n/).find((l) => l.trim().startsWith("COINGECKO_API_KEY="));
  const key = line ? line.split("=").slice(1).join("=").trim().replace(/^["']|["']$/g, "") : "";
  if (!key) throw new Error("COINGECKO_API_KEY is empty in .env");
  return key;
}

export const BASE = "https://pro-api.coingecko.com/api/v3";

export async function cgRaw(path, params = {}) {
  const qs = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null)
  ).toString();
  const t0 = Date.now();
  const res = await fetch(`${BASE}${path}${qs ? `?${qs}` : ""}`, {
    headers: { accept: "application/json", "x-cg-pro-api-key": apiKey() },
  });
  const body = await res.json().catch(() => null);
  return { status: res.status, ms: Date.now() - t0, body };
}
