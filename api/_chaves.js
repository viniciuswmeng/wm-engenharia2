// api/_chaves.js — chaves e tokens da API do Claude (compartilhado por /api/mcp e /api/oauth)
//
// • Chave fixa:  "wmk_<id>_<segredo>"  → na Vercel só o hash (WM_API_CHAVES="id:escopos:sha256hex;...").
// • Token OAuth: "wmo_<dados>.<assinatura>" (HMAC-SHA256 com segredo só do servidor). Guarda o id da chave
//   e o começo do hash dela: apagar ou trocar a chave na Vercel invalida na hora todos os tokens dela.
import { iguais } from "./_auth.js";

const enc = new TextEncoder();
export const b64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const deB64url = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), c => c.charCodeAt(0));

export async function sha256hex(txt) {
  const b = await crypto.subtle.digest("SHA-256", enc.encode(txt));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
}
export const sha256b64url = async txt => b64url(await crypto.subtle.digest("SHA-256", enc.encode(txt)));

export function chavesCadastradas() {
  return String(process.env.WM_API_CHAVES || "").split(/[;\n]+/).map(s => s.trim()).filter(Boolean).map(s => {
    const [id, escopos, hash] = s.split(":").map(x => (x || "").trim());
    return { id, escopos: (escopos || "").split("+").filter(e => ["leitura", "escrita"].includes(e)), hash: (hash || "").toLowerCase() };
  }).filter(c => /^[a-z0-9]{3,16}$/.test(c.id) && /^[0-9a-f]{64}$/.test(c.hash) && c.escopos.length);
}

// chave fixa digitada/enviada → { id, escopos, hash } ou null
export async function validarChave(texto) {
  const m = String(texto || "").trim().match(/^(wmk_([a-z0-9]{3,16})_[A-Za-z0-9_-]{32,64})$/);
  if (!m) return null;
  const c = chavesCadastradas().find(x => x.id === m[2]);
  if (!c) return null;
  return iguais(await sha256hex(m[1]), c.hash) ? c : null;
}

// ── assinatura dos tokens OAuth ──────────────────────────────────────────────
let _k = null;
async function chaveHmac() {
  const seg = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!seg) throw new Error("sem segredo do servidor");
  if (!_k) _k = await crypto.subtle.importKey("raw", enc.encode(`wm-oauth-v1:${seg}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
  return _k;
}
export async function assinar(dados) {
  const corpo = b64url(enc.encode(JSON.stringify(dados)));
  const sig = b64url(await crypto.subtle.sign("HMAC", await chaveHmac(), enc.encode(corpo)));
  return `wmo_${corpo}.${sig}`;
}
// devolve o conteúdo se a assinatura confere, o tipo é o esperado e não venceu
export async function verificar(token, tipo) {
  const m = String(token || "").match(/^wmo_([A-Za-z0-9_-]{10,4000})\.([A-Za-z0-9_-]{43})$/);
  if (!m) return null;
  try {
    const ok = await crypto.subtle.verify("HMAC", await chaveHmac(), deB64url(m[2]), enc.encode(m[1]));
    if (!ok) return null;
    const d = JSON.parse(new TextDecoder().decode(deB64url(m[1])));
    if (!d || d.t !== tipo || typeof d.exp !== "number" || d.exp < Math.floor(Date.now() / 1000)) return null;
    return d;
  } catch { return null; }
}
// a chave que originou o token ainda existe e é a mesma?
export function chaveViva(d) {
  const c = chavesCadastradas().find(x => x.id === d.k);
  return c && c.hash.slice(0, 16) === d.kh ? c : null;
}

// Authorization: Bearer … → { id, escopos, via } ou null
export async function autenticar(req) {
  const m = String(req.headers.get("authorization") || "").match(/^Bearer\s+(\S{20,4200})$/);
  if (!m) return null;
  if (m[1].startsWith("wmk_")) { const c = await validarChave(m[1]); return c ? { id: c.id, escopos: c.escopos, via: "chave" } : null; }
  const d = await verificar(m[1], "at");
  const c = d && chaveViva(d);
  return c ? { id: c.id, escopos: c.escopos, via: "oauth" } : null; // a permissão vale a da chave na Vercel (fonte única)
}
