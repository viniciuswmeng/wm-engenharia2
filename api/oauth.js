// api/oauth.js — login do conector do Claude (OAuth 2.1 + PKCE), sem guardar nada no banco
//
// O Claude abre /oauth/authorize; você cola a CHAVE de acesso (wmk_…, gerada em Configurações → API do Claude);
// o sistema devolve ao Claude um token próprio, assinado, com validade, que só vale enquanto a chave existir na Vercel.
//   /.well-known/oauth-protected-resource  → quem protege o /api/mcp
//   /.well-known/oauth-authorization-server → endereços do login
//   /oauth/register  → registro do cliente (só aceita os endereços de retorno do Claude)
//   /oauth/authorize → página de autorização
//   /oauth/token     → troca o código pelo token (e renova)
import { assinar, verificar, validarChave, chaveViva, sha256hex, sha256b64url } from "./_chaves.js";
import { cabecalhosSb, temChaveServico } from "./_sb.js";
import { registrar, ipDe } from "./_seguranca.js";

export const config = { runtime: "edge" };

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const ESCOPOS = ["leitura", "escrita"];
const VIDA_CODIGO = 300, VIDA_ACESSO = 7 * 86400, VIDA_RENOVA = 90 * 86400;
const agora = () => Math.floor(Date.now() / 1000);

const json = (obj, status = 200, extra = {}) => new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*", ...extra } });
const erroOAuth = (erro, desc, status = 400) => json({ error: erro, error_description: desc }, status);

// só os retornos do próprio Claude (site e app) e do Claude Code no computador (loopback)
function retornoPermitido(u) {
  try {
    const x = new URL(u);
    if (x.protocol === "https:" && ["claude.ai", "claude.com"].includes(x.hostname) && x.pathname === "/api/mcp/auth_callback" && !x.search && !x.hash) return true;
    if (x.protocol === "http:" && ["localhost", "127.0.0.1"].includes(x.hostname) && !x.hash) return true;
    return false;
  } catch { return false; }
}

async function auditar(reg) {
  if (!SUPABASE_URL || !temChaveServico()) return;
  try {
    await fetch(`${SUPABASE_URL}/rest/v1/api_auditoria`, { method: "POST", headers: cabecalhosSb({ "Content-Type": "application/json", Prefer: "return=minimal" }),
      body: JSON.stringify({ chave_id: reg.chave || "", ferramenta: reg.ferramenta, escopo: "", parametros: reg.parametros || {}, resultado: reg.resultado, erro: (reg.erro || "").slice(0, 300), ip: reg.ip || "" }) });
  } catch { /* não bloqueia o login */ }
}
async function tentativasFalhas(ip) {
  try {
    const desde = new Date(Date.now() - 15 * 60000).toISOString();
    const r = await fetch(`${SUPABASE_URL}/rest/v1/api_auditoria?select=id&ferramenta=eq.(oauth)%20autorizar&resultado=eq.negado&ip=eq.${encodeURIComponent(ip)}&criado_em=gte.${desde}`, { headers: cabecalhosSb({ Prefer: "count=exact", Range: "0-0" }) });
    return Number((r.headers.get("content-range") || "").split("/")[1]) || 0;
  } catch { return 0; }
}

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function pagina(campos, erro = "") {
  const ocultos = Object.entries(campos).map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join("");
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Autorizar o Claude · WM Engenharia</title>
<style>body{margin:0;font-family:system-ui,"Segoe UI",sans-serif;background:#f1f5fb;color:#0f1f3d;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:16px;box-sizing:border-box}
.c{background:#fff;border:1px solid #e6ecf4;border-radius:18px;padding:28px;max-width:460px;width:100%;box-shadow:0 20px 50px rgba(10,37,87,.08)}
h1{font-size:20px;margin:0 0 6px;color:#0a2557}p{color:#5b6b82;font-size:14px;line-height:1.5;margin:0 0 14px}
ul{margin:0 0 16px;padding-left:18px;color:#334155;font-size:13.5px;line-height:1.6}
label{font-size:13px;font-weight:700;display:block;margin-bottom:6px}
input[type=password]{width:100%;box-sizing:border-box;border:1px solid #cbd5e1;border-radius:10px;padding:11px 12px;font:14px ui-monospace,Consolas,monospace}
button{margin-top:14px;width:100%;border:0;border-radius:10px;padding:12px;background:#1565d8;color:#fff;font:700 15px system-ui,"Segoe UI",sans-serif;cursor:pointer}
.e{background:#fee2e2;color:#991b1b;border-radius:10px;padding:10px 12px;font-size:13px;margin-bottom:12px}small{display:block;margin-top:12px;color:#8a97ab;font-size:12px}</style></head>
<body><form class="c" method="post" action="/oauth/authorize" autocomplete="off">
<h1>Conectar o Claude ao sistema da WM</h1>
<p>O Claude está pedindo acesso ao sistema da WM Engenharia com permissão de:</p>
<ul><li><b>Leitura</b>: projetos, contratos, parcelas e pendências</li><li><b>Escrita limitada</b> (se a chave permitir): só cria pedidos de nota e de pagamento, que valem depois da sua confirmação, e anotações</li><li>Tudo fica registrado em Configurações → API do Claude</li></ul>
${erro ? `<div class="e" role="alert">${esc(erro)}</div>` : ""}
<label for="chave">Chave de acesso (wmk_…)</label>
<input id="chave" name="chave" type="password" required autofocus spellcheck="false" placeholder="wmk_claude1_…">
${ocultos}<button type="submit">Autorizar</button>
<small>Gere a chave em Configurações → API do Claude. Para cortar o acesso, apague a chave na Vercel ou desligue a API no sistema.</small>
</form></body></html>`;
  return new Response(html, { status: erro ? 401 : 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self' https://claude.ai https://claude.com http://localhost:* http://127.0.0.1:*; frame-ancestors 'none'; base-uri 'none'",
    "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer" } });
}

async function lerForm(req) {
  const tipo = req.headers.get("content-type") || "";
  const txt = (await req.text()).slice(0, 8192);
  if (tipo.includes("application/json")) { try { return JSON.parse(txt) || {}; } catch { return {}; } }
  return Object.fromEntries(new URLSearchParams(txt));
}
async function lerCliente(id) {
  const d = await verificar(id, "cli");
  return d && Array.isArray(d.r) && d.r.every(retornoPermitido) ? d : null;
}

export default async function handler(req) {
  if (!SUPABASE_URL || !temChaveServico()) return json({ error: "server_error", error_description: "Servidor não configurado." }, 503);
  const url = new URL(req.url), origem = url.origin;
  const rota = url.searchParams.get("r") || ({ "oauth-protected-resource": "prm", "oauth-authorization-server": "as" }[(url.pathname.match(/\.well-known\/([a-z-]+)/) || [])[1]]) || (url.pathname.match(/^\/oauth\/(register|authorize|token)$/) || [])[1] || "";
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,POST", "Access-Control-Allow-Headers": "content-type, authorization, mcp-protocol-version" } });

  if (rota === "prm") return json({ resource: `${origem}/api/mcp`, authorization_servers: [origem], bearer_methods_supported: ["header"], scopes_supported: ESCOPOS, resource_name: "WM Engenharia" });
  if (rota === "as") return json({
    issuer: origem, authorization_endpoint: `${origem}/oauth/authorize`, token_endpoint: `${origem}/oauth/token`, registration_endpoint: `${origem}/oauth/register`,
    response_types_supported: ["code"], grant_types_supported: ["authorization_code", "refresh_token"], code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"], scopes_supported: ESCOPOS,
  });

  // registro dinâmico do cliente: o id do cliente é assinado e carrega os retornos permitidos
  if (rota === "register") {
    if (req.method !== "POST") return erroOAuth("invalid_request", "Use POST.", 405);
    const b = await lerForm(req);
    const uris = Array.isArray(b.redirect_uris) ? b.redirect_uris.slice(0, 5).map(String) : [];
    if (!uris.length || !uris.every(retornoPermitido)) {
      await registrar(req, "dados_invalidos", { origem: "oauth_register", uris: uris.slice(0, 3) });
      return erroOAuth("invalid_redirect_uri", "Endereço de retorno não permitido.");
    }
    const nome = String(b.client_name || "Claude").slice(0, 60);
    const client_id = await assinar({ t: "cli", r: uris, n: nome, exp: agora() + 10 * 365 * 86400 });
    return json({ client_id, client_id_issued_at: agora(), client_name: nome, redirect_uris: uris, token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] }, 201);
  }

  if (rota === "authorize") {
    const p = req.method === "POST" ? await lerForm(req) : Object.fromEntries(url.searchParams);
    const campos = { response_type: p.response_type || "", client_id: p.client_id || "", redirect_uri: p.redirect_uri || "", code_challenge: p.code_challenge || "", code_challenge_method: p.code_challenge_method || "", state: p.state || "", scope: p.scope || "", resource: p.resource || "" };
    if (Object.values(campos).some(v => String(v).length > 4200)) return new Response("Requisição inválida.", { status: 400 });
    const cli = await lerCliente(campos.client_id);
    // sem cliente/retorno válidos não se redireciona para lugar nenhum
    if (!cli || !cli.r.includes(campos.redirect_uri)) return new Response("Conector não reconhecido. Remova e adicione o conector de novo no Claude.", { status: 400, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    const voltar = (params) => { const u = new URL(campos.redirect_uri); Object.entries({ ...params, state: campos.state || undefined, iss: origem }).forEach(([k, v]) => v != null && u.searchParams.set(k, v)); return Response.redirect(u.toString(), 302); };
    if (campos.response_type !== "code") return voltar({ error: "unsupported_response_type" });
    if (campos.code_challenge_method !== "S256" || !/^[A-Za-z0-9_-]{43,128}$/.test(campos.code_challenge)) return voltar({ error: "invalid_request", error_description: "PKCE S256 obrigatório" });
    if (req.method !== "POST") return pagina(campos);

    const ip = ipDe(req);
    if (await tentativasFalhas(ip) >= 5) return pagina(campos, "Muitas tentativas erradas. Espere 15 minutos.");
    const chave = await validarChave(p.chave);
    if (!chave) {
      await auditar({ ferramenta: "(oauth) autorizar", resultado: "negado", ip, erro: "chave inválida" });
      await registrar(req, "api_negado", { origem: "oauth_authorize" });
      return pagina(campos, "Chave inválida ou revogada.");
    }
    const escopos = chave.escopos.filter(e => ESCOPOS.includes(e));
    const code = await assinar({ t: "code", c: await sha256hex(campos.client_id), r: campos.redirect_uri, cc: campos.code_challenge, k: chave.id, kh: chave.hash.slice(0, 16), s: escopos, exp: agora() + VIDA_CODIGO });
    await auditar({ chave: chave.id, ferramenta: "(oauth) autorizar", resultado: "ok", ip, parametros: { cliente: cli.n } });
    return voltar({ code });
  }

  if (rota === "token") {
    if (req.method !== "POST") return erroOAuth("invalid_request", "Use POST.", 405);
    const b = await lerForm(req);
    const emitir = async (k, kh, s, cHash) => ({
      access_token: await assinar({ t: "at", k, kh, s, exp: agora() + VIDA_ACESSO }),
      token_type: "Bearer", expires_in: VIDA_ACESSO, scope: s.join(" "),
      refresh_token: await assinar({ t: "rt", k, kh, s, c: cHash, exp: agora() + VIDA_RENOVA }),
    });
    if (b.grant_type === "authorization_code") {
      const d = await verificar(b.code, "code");
      if (!d) return erroOAuth("invalid_grant", "Código inválido ou vencido.");
      if (!b.client_id || d.c !== await sha256hex(String(b.client_id)) || d.r !== b.redirect_uri) return erroOAuth("invalid_grant", "Código não pertence a este cliente.");
      if (!/^[A-Za-z0-9._~-]{43,128}$/.test(b.code_verifier || "") || await sha256b64url(b.code_verifier) !== d.cc) return erroOAuth("invalid_grant", "PKCE não confere.");
      if (!chaveViva(d)) return erroOAuth("invalid_grant", "A chave foi revogada.");
      return json(await emitir(d.k, d.kh, d.s, d.c));
    }
    if (b.grant_type === "refresh_token") {
      const d = await verificar(b.refresh_token, "rt");
      if (!d || (b.client_id && d.c !== await sha256hex(String(b.client_id)))) return erroOAuth("invalid_grant", "Renovação inválida ou vencida.");
      if (!chaveViva(d)) return erroOAuth("invalid_grant", "A chave foi revogada.");
      return json(await emitir(d.k, d.kh, d.s, d.c));
    }
    return erroOAuth("unsupported_grant_type", "Tipo de concessão não suportado.");
  }
  return json({ error: "not_found" }, 404);
}
