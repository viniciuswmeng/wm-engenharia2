// api/nota-manual.js — pedido de nota fiscal feito à mão pelo aprovador (pagamentos fora do e-mail do Pix).
// Só a sessão do aprovador; só cria o PEDIDO (a emissão segue no app do Windows).
import { membroDaEquipe } from "./_auth.js";
import { pedidoNotaManual, reprocessarPedidoNota } from "./mcp.js";
import { temChaveServico } from "./_sb.js";

export const config = { runtime: "edge" };
const APROVADORES = ["jonathanmartins.eng@gmail.com"];
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });

export default async function handler(req) {
  if (req.method !== "POST") return json({ erro: "Método não permitido." }, 405);
  if (!temChaveServico()) return json({ erro: "Servidor sem a chave do Supabase." }, 503);
  const m = await membroDaEquipe(req.headers.get("authorization"));
  if (!m || !APROVADORES.includes(String(m.email || "").toLowerCase())) return json({ erro: "Só o aprovador pode pedir notas." }, 403);
  const txt = await req.text();
  if (txt.length > 4000) return json({ erro: "Pedido grande demais." }, 413);
  let corpo; try { corpo = JSON.parse(txt); } catch { return json({ erro: "JSON inválido." }, 400); }
  try {
    if (corpo?.acao === "reprocessar") return json({ ok: true, pedido: await reprocessarPedidoNota(corpo.pedido_id, m.email, corpo.valor) });
    return json({ ok: true, pedido: await pedidoNotaManual(corpo, m.email) });
  }
  catch (e) { return json({ erro: String(e.message || e).slice(0, 300) }, 400); }
}
