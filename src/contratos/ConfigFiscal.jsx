// Configurações → Dados fiscais da WM (prestador da NFS-e). Ficam em config_sistema "fiscal_wm".
import { useEffect, useState } from "react";
import { supabase } from "../supabase.js";

const K = { mar: "#0a2557", sub: "#6b7a90", borda: "#e6ecf4" };
const FISCAL_PADRAO = { cnpj: "60.959.603/0001-47", razaoSocial: "Wilk Martins Engenharia Integrada LTDA", inscricaoMunicipal: "", regime: "Simples Nacional (ME/EPP)",
  codigoTributacao: "", codigoNbs: "", aliquotaIss: "", percentualTributosSN: "", municipio: "Governador Valadares", uf: "MG", ibge: "3127701", descricaoPadrao: "" };
const CAMPOS = [
  ["razaoSocial", "Razão social", 2], ["cnpj", "CNPJ"], ["inscricaoMunicipal", "Inscrição municipal"],
  ["regime", "Regime tributário", 1, ["Simples Nacional (ME/EPP)", "MEI", "Lucro Presumido", "Lucro Real"]],
  ["codigoTributacao", "Código de tributação nacional", 1, null, "Ex.: 07.01.01 — confirmar com o contador"], ["codigoNbs", "Código NBS (opcional)"],
  ["aliquotaIss", "Alíquota de ISS (%) — fora do Simples", 1, null, "Ex.: 2,00"], ["percentualTributosSN", "% aproximado de tributos do Simples (na nota)", 1, null, "Ex.: 6,00 — confirmar com o contador"], ["municipio", "Município de incidência"], ["uf", "UF"], ["ibge", "Código IBGE do município"],
  ["descricaoPadrao", "Descrição padrão do serviço (quando o contrato não tiver)", 2],
];
const inp = { border: `1px solid ${K.borda}`, borderRadius: 8, padding: "8px 10px", fontSize: 13.5, fontFamily: "inherit", width: "100%", boxSizing: "border-box" };

export default function ConfigFiscal() {
  const [v, setV] = useState(null), [msg, setMsg] = useState("");
  useEffect(() => {
    let vivo = true;
    supabase.from("config_sistema").select("valor").eq("chave", "fiscal_wm").maybeSingle().then(({ data }) => { if (vivo) setV({ ...FISCAL_PADRAO, ...(data?.valor || {}) }); });
    return () => { vivo = false; };
  }, []);
  async function salvar() {
    const limpo = Object.fromEntries(Object.keys(FISCAL_PADRAO).map(k => [k, String(v[k] ?? "").trim().slice(0, 300)]));
    if (limpo.aliquotaIss && !/^\d{1,2}([.,]\d{1,2})?$/.test(limpo.aliquotaIss)) { setMsg("Alíquota inválida (use algo como 2,00)."); return; }
    if (limpo.percentualTributosSN && !/^\d{1,2}([.,]\d{1,2})?$/.test(limpo.percentualTributosSN)) { setMsg("Percentual do Simples inválido (use algo como 6,00)."); return; }
    if (limpo.ibge && !/^\d{7}$/.test(limpo.ibge)) { setMsg("O código IBGE tem 7 números."); return; }
    const { error } = await supabase.from("config_sistema").upsert({ chave: "fiscal_wm", valor: limpo, atualizado_em: new Date().toISOString() });
    setMsg(error ? "Não salvou: " + error.message : "Salvo ✓");
  }
  if (!v) return <div style={{ color: K.sub, fontSize: 13 }}>Carregando dados fiscais…</div>;
  return (
    <div>
      <h2 style={{ color: K.mar, margin: "0 0 4px", fontSize: 16, fontWeight: 700 }}>Dados fiscais da WM (nota fiscal)</h2>
      <p style={{ color: K.sub, fontSize: 12.5, margin: "0 0 14px" }}>Dados do prestador usados para preparar a NFS-e nacional. Confirme código de tributação e alíquota com o contador.</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 12 }}>
        {CAMPOS.map(([k, rot, larg, ops, dica]) => (
          <label key={k} style={{ display: "flex", flexDirection: "column", gap: 5, fontSize: 12.5, fontWeight: 600, color: "#334155", gridColumn: larg === 2 ? "1 / -1" : undefined }}>{rot}
            {ops ? <select value={v[k]} onChange={e => setV(x => ({ ...x, [k]: e.target.value }))} style={inp}>{ops.map(o => <option key={o}>{o}</option>)}</select>
              : <input value={v[k]} onChange={e => setV(x => ({ ...x, [k]: e.target.value }))} placeholder={dica || ""} style={inp} />}
          </label>
        ))}
      </div>
      <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 12 }}>
        <button type="button" onClick={salvar} style={{ border: 0, background: "#1565d8", color: "#fff", borderRadius: 9, padding: "8px 16px", fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>Salvar dados fiscais</button>
        {msg && <span style={{ fontSize: 13, color: /✓/.test(msg) ? "#16a34a" : "#b91c1c" }}>{msg}</span>}
      </div>
    </div>
  );
}
