// Configurações → API do Claude (só gestores e admin)
// • Gera a chave do Claude AQUI no navegador: o segredo aparece uma vez e não é salvo em lugar nenhum.
//   Para a Vercel vai só a linha com o HASH (variável WM_API_CHAVES).
// • Interruptor que desliga a API na hora (config_sistema.api_claude).
// • Auditoria: tudo o que o Claude leu ou tentou fazer.
import { useCallback, useEffect, useState } from "react";
import { supabase } from "../supabase.js";

const K = { mar: "#0a2557", azul: "#1565d8", sub: "#6b7a90", borda: "#e6ecf4", tx: "#0f1f3d", verde: "#16a34a", verm: "#b91c1c" };
const COR = { ok: ["#dcfce7", "#166534"], erro: ["#fef3c7", "#92400e"], negado: ["#fee2e2", "#b91c1c"], limite: ["#fee2e2", "#b91c1c"] };
const btn = (pri, extra = {}) => ({ border: `1px solid ${pri ? K.azul : K.borda}`, background: pri ? K.azul : "#fff", color: pri ? "#fff" : K.mar, borderRadius: 9, padding: "7px 12px", fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", ...extra });
const mono = { fontFamily: "ui-monospace, Consolas, monospace", fontSize: 12, background: "#f6f8fb", border: `1px solid ${K.borda}`, borderRadius: 8, padding: "8px 10px", overflowWrap: "anywhere", userSelect: "all" };

const b64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function sha256hex(txt) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(txt));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
}

function Copiar({ texto, rotulo }) {
  const [ok, setOk] = useState(false);
  return <button type="button" style={btn(false, { padding: "5px 10px", fontSize: 12 })} onClick={async () => { try { await navigator.clipboard.writeText(texto); setOk(true); setTimeout(() => setOk(false), 1800); } catch { /* sem permissão */ } }}>{ok ? "Copiado ✓" : rotulo || "Copiar"}</button>;
}

export default function PainelApiClaude() {
  const [ativo, setAtivo] = useState(null);
  const [aud, setAud] = useState(null);
  const [erro, setErro] = useState("");
  const [idChave, setIdChave] = useState("claude1");
  const [perm, setPerm] = useState("leitura+escrita");
  const [nova, setNova] = useState(null); // { token, linha }
  const url = `${window.location.origin}/api/mcp`;

  const carregar = useCallback(async () => {
    setErro("");
    const [c, a] = await Promise.all([
      supabase.from("config_sistema").select("valor").eq("chave", "api_claude").maybeSingle(),
      supabase.from("api_auditoria").select("id,criado_em,chave_id,ferramenta,resultado,itens,parametros,erro,ip,duracao_ms").order("criado_em", { ascending: false }).limit(100),
    ]);
    setAtivo(c.data ? c.data.valor?.ativo !== false : true);
    if (a.error) setErro(/api_auditoria|schema cache|relation/i.test(a.error.message) ? "Rode o arquivo supabase/api_claude.sql no Supabase para ativar a API do Claude." : a.error.message);
    else setAud(a.data || []);
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- carrega ao abrir
  useEffect(() => { carregar(); }, [carregar]);

  async function alternar() {
    const novo = !ativo;
    if (!novo && !window.confirm("Desligar a API do Claude agora? Todas as chamadas passam a ser recusadas.")) return;
    const { error } = await supabase.from("config_sistema").upsert({ chave: "api_claude", valor: { ativo: novo }, atualizado_em: new Date().toISOString() });
    if (error) setErro(error.message); else setAtivo(novo);
  }

  async function gerar() {
    const id = idChave.trim().toLowerCase();
    if (!/^[a-z0-9]{3,16}$/.test(id)) { setErro("O nome da chave deve ter de 3 a 16 letras minúsculas ou números (ex.: claude1)."); return; }
    setErro("");
    const token = `wmk_${id}_${b64url(crypto.getRandomValues(new Uint8Array(32)))}`;
    setNova({ token, linha: `${id}:${perm}:${await sha256hex(token)}` });
  }

  return (
    <div>
      <h2 style={{ color: K.mar, margin: "0 0 4px", fontSize: 16, fontWeight: 700 }}>API do Claude</h2>
      <p style={{ color: K.sub, fontSize: 12.5, margin: "0 0 14px" }}>Acesso do Claude ao sistema por uma chave própria (separada do login Google). Lê projetos, contratos, parcelas e pendências; a escrita é limitada a <b>pedidos</b> (nota fiscal, pagamento) que só valem com a sua confirmação, e anotações. Tudo fica registrado abaixo.</p>
      {erro && <div role="alert" style={{ background: "#fef3c7", color: "#92400e", padding: "10px 12px", borderRadius: 9, fontSize: 13, marginBottom: 12 }}>{erro}</div>}

      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", border: `1px solid ${K.borda}`, borderRadius: 12, padding: "12px 14px", marginBottom: 12 }}>
        <span style={{ width: 10, height: 10, borderRadius: 5, background: ativo ? K.verde : K.verm }} />
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{ fontWeight: 700, color: K.tx, fontSize: 14 }}>{ativo == null ? "Carregando…" : ativo ? "API ligada" : "API desligada"}</div>
          <div style={{ fontSize: 12, color: K.sub }}>Endereço do servidor MCP: <code>{url}</code></div>
        </div>
        <Copiar texto={url} rotulo="Copiar endereço" />
        {ativo != null && <button type="button" onClick={alternar} style={btn(false, { color: ativo ? K.verm : K.verde, borderColor: ativo ? "#fecaca" : "#bbf7d0" })}>{ativo ? "Desligar agora" : "Ligar"}</button>}
      </div>

      <div style={{ border: `1px solid ${K.borda}`, borderRadius: 12, padding: "12px 14px", marginBottom: 12, display: "grid", gap: 10 }}>
        <div style={{ fontWeight: 700, color: K.tx, fontSize: 14 }}>Gerar chave de acesso</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <label style={{ fontSize: 12.5, color: K.sub }}>Nome da chave</label>
          <input value={idChave} onChange={e => setIdChave(e.target.value)} maxLength={16} aria-label="Nome da chave" style={{ border: `1px solid ${K.borda}`, borderRadius: 8, padding: "6px 9px", fontSize: 13, width: 140 }} />
          <select value={perm} onChange={e => setPerm(e.target.value)} aria-label="Permissão" style={{ border: `1px solid ${K.borda}`, borderRadius: 8, padding: "6px 9px", fontSize: 13 }}>
            <option value="leitura">Só leitura</option>
            <option value="leitura+escrita">Leitura + escrita limitada (pedidos com sua confirmação)</option>
          </select>
          <button type="button" onClick={gerar} style={btn(true)}>Gerar chave</button>
        </div>
        {nova && (
          <div style={{ display: "grid", gap: 10, background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 10, padding: 12 }}>
            <div style={{ fontSize: 13, color: "#92400e", fontWeight: 700 }}>⚠ A chave aparece só agora. Ela não fica salva no sistema. Não mande por chat nem e-mail.</div>
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: K.tx, marginBottom: 4 }}>1. Na Vercel → Settings → Environment Variables, variável <code>WM_API_CHAVES</code> (Preview e Production), cole esta linha (só o hash, não é segredo):</div>
              <div style={{ display: "flex", gap: 8, alignItems: "flex-start" }}><div style={{ ...mono, flex: 1 }}>{nova.linha}</div><Copiar texto={nova.linha} /></div>
              <div style={{ fontSize: 11.5, color: K.sub, marginTop: 3 }}>Para ter mais de uma chave, separe as linhas com ponto e vírgula. Para revogar, apague a linha e faça Redeploy.</div>
            </div>
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: K.tx, marginBottom: 4 }}>2. Depois do Redeploy, no Claude: Configurações → Conectores → adicionar conector personalizado com o endereço acima. Quando abrir a página "Conectar o Claude ao sistema da WM", cole esta chave:</div>
              <div style={{ display: "flex", gap: 8, alignItems: "flex-start" }}><div style={{ ...mono, flex: 1 }}>{nova.token}</div><Copiar texto={nova.token} /></div>
            </div>
            <button type="button" onClick={() => setNova(null)} style={btn(false, { justifySelf: "start" })}>Já guardei — esconder</button>
          </div>
        )}
      </div>

      <div style={{ fontSize: 12.5, color: K.sub, margin: "0 0 10px" }}>Os pedidos de nota e pagamento, o certificado e os dados fiscais ficam na aba <b>Notas fiscais</b>.</div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, margin: "4px 0 8px" }}>
        <div style={{ fontWeight: 700, color: K.tx, fontSize: 14, flex: 1 }}>Auditoria (últimas 100 chamadas)</div>
        <button type="button" onClick={carregar} style={btn(false, { padding: "5px 10px", fontSize: 12 })}>Atualizar</button>
      </div>
      {aud && (!aud.length ? <div style={{ color: K.sub, fontSize: 13, padding: 12 }}>Nenhuma chamada ainda.</div> :
        <div style={{ maxHeight: 420, overflowY: "auto", border: `1px solid ${K.borda}`, borderRadius: 10 }}>
          {aud.map(a => {
            const [bg, fg] = COR[a.resultado] || COR.erro;
            const par = a.parametros && Object.keys(a.parametros).length ? Object.entries(a.parametros).map(([k, v]) => `${k}: ${v}`).join(" · ") : "";
            return (
              <div key={a.id} style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "8px 12px", borderBottom: `1px solid ${K.borda}`, fontSize: 12.5 }}>
                <span style={{ background: bg, color: fg, borderRadius: 6, padding: "2px 7px", fontWeight: 700, fontSize: 11, whiteSpace: "nowrap" }}>{a.resultado}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, color: K.tx }}>{a.ferramenta}{par ? <span style={{ fontWeight: 400, color: K.sub }}> — {par}</span> : ""}</div>
                  <div style={{ color: K.sub, overflowWrap: "anywhere" }}>{new Date(a.criado_em).toLocaleString("pt-BR")} · chave {a.chave_id || "—"} · {a.itens} itens · {a.duracao_ms} ms · IP {a.ip}{a.erro ? ` · ${a.erro}` : ""}</div>
                </div>
              </div>
            );
          })}
        </div>)}
    </div>
  );
}
