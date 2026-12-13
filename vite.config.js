import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Content-Security-Policy for the built site only: our own code; token logos may come from
// any https host; quotes from Jupiter; the font from Google Fonts. It is added as a <meta>
// tag at build time because the dev server needs inline scripts and styles for hot reload.
// (Framing is blocked by the X-Frame-Options header in netlify.toml.)
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com",
  "img-src 'self' data: https:",
  "connect-src 'self' https://lite-api.jup.ag",
  "frame-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const cspMeta = {
  name: "csp-meta",
  apply: "build",
  transformIndexHtml: () => [{ tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: CSP }, injectTo: "head-prepend" }],
};

export default defineConfig({ plugins: [react(), cspMeta] });
