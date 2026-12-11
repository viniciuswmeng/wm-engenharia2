// Certificado digital e ambiente da NFS-e — só no app do Windows (o certificado fica no computador, nunca no servidor).
import { useEffect, useState } from "react";
import { nfseApp } from "./nfseApp.js";

const K = { mar: "#0a2557", sub: "#6b7a90", borda: "#e6ecf4", tx: "#0f1f3d" };
const btn = (pri, extra = {}) => ({ border: `1px solid ${pri ? "#1565d8" : K.borda}`, background: pri ? "#1565d8" : "#fff", color: pri ? "#fff" : K.mar, borderRadius: 9, padding: "6px 12px", fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", ...extra });

export default function CertificadoNfse() {
  const api = nfseApp();
  const [st, setSt] = useState(null), [erro, setErro] = useState(""), [num, setNum] = useState({ serie: "", proximo: "" });
  useEffect(() => {
    if (!api) return;
    api.status().then(s => { setSt(s); if (s) setNum({ serie: s.serie, proximo: String(s.proximo) }); }).catch(e => setErro(e.message));
  }, [api]);
  if (!api) return (
    <div style={{ border: `1px solid ${K.borda}`, borderRadius: 12, padding: "12px 14px", marginBottom: 12, fontSize: 13, color: K.sub }}>
      <b style={{ color: K.tx }}>Emissão da NFS-e:</b> feita pelo <b>app do Windows</b> (versão 1.0.8 ou mais nova), onde fica o certificado digital. Abra o sistema pelo app para configurar o certificado e emitir.
    </div>);
  const rodar = async f => { setErro(""); try { const s = await f(); if (s && !s.cancelado) { setSt(s); setNum({ serie: s.serie, proximo: String(s.proximo) }); } } catch (e) { setErro(String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "")); } };
  const venc = st?.validoAte ? new Date(st.validoAte) : null;
  // eslint-disable-next-line react-hooks/purity -- dias até o vencimento, a partir de agora
  const dias = venc ? Math.ceil((venc - Date.now()) / 864e5) : null;
  return (
    <div style={{ border: `1px solid ${K.borda}`, borderRadius: 12, padding: "12px 14px", marginBottom: 12, display: "grid", gap: 10 }}>
      <div style={{ fontWeight: 700, color: K.tx, fontSize: 14 }}>Emissão da NFS-e neste computador</div>
      {erro && <div role="alert" style={{ background: "#fee2e2", color: "#991b1b", padding: "8px 10px", borderRadius: 8, fontSize: 13 }}>{erro}</div>}
      {st && (st.configurado ? (
        <div style={{ fontSize: 13, color: K.tx }}>🔐 Certificado: <b>{st.titular}</b>{st.cnpj ? ` · CNPJ ${st.cnpj}` : ""} · válido até {venc.toLocaleDateString("pt-BR")}
          {dias != null && dias <= 30 && <span style={{ color: "#b91c1c", fontWeight: 700 }}> · vence em {dias} dias</span>}
          <div style={{ fontSize: 12, color: K.sub }}>Guardado só neste computador, criptografado pelo Windows.</div></div>
      ) : <div style={{ fontSize: 13, color: K.sub }}>Nenhum certificado configurado neste computador.</div>)}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" style={btn(true)} onClick={() => rodar(api.configurar)}>{st?.configurado ? "Trocar certificado" : "Configurar certificado (.pfx)"}</button>
        {st?.configurado && <button type="button" style={btn(false, { color: "#b91c1c" })} onClick={() => rodar(api.remover)}>Remover</button>}
      </div>
      {st && (
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end", fontSize: 12.5, color: "#334155" }}>
          <label style={{ display: "grid", gap: 4, fontWeight: 600 }}>Ambiente
            <select value={st.ambiente} onChange={e => rodar(() => api.ambiente(Number(e.target.value)))} style={{ border: `1px solid ${K.borda}`, borderRadius: 8, padding: "6px 8px", fontSize: 13, background: st.ambiente === 1 ? "#fee2e2" : "#ecfdf5" }}>
              <option value={2}>Teste (Produção Restrita, sem valor fiscal)</option>
              <option value={1}>PRODUÇÃO (nota de verdade)</option>
            </select></label>
          <label style={{ display: "grid", gap: 4, fontWeight: 600 }}>Série da DPS
            <input value={num.serie} onChange={e => setNum(n => ({ ...n, serie: e.target.value.replace(/\D/g, "").slice(0, 5) }))} style={{ width: 70, border: `1px solid ${K.borda}`, borderRadius: 8, padding: "6px 8px" }} /></label>
          <label style={{ display: "grid", gap: 4, fontWeight: 600 }}>Próximo número
            <input value={num.proximo} onChange={e => setNum(n => ({ ...n, proximo: e.target.value.replace(/\D/g, "").slice(0, 15) }))} style={{ width: 100, border: `1px solid ${K.borda}`, borderRadius: 8, padding: "6px 8px" }} /></label>
          <button type="button" style={btn(false)} onClick={() => rodar(() => api.numeracao(num.serie, Number(num.proximo)))}>Salvar numeração</button>
        </div>
      )}
    </div>
  );
}
