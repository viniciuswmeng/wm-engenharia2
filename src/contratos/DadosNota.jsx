// Contrato → "Dados para a nota fiscal" (NFS-e nacional): telefone, endereço separado (com CEP), descrição e retenções.
import { useState } from "react";
import { InpC, SecC } from "../nucleo.jsx";

const UFS = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];
const linha = { display: "flex", flexWrap: "wrap", gap: 16, marginTop: 16 };
const enderecoTexto = n => [[n.logradouro, n.numero].filter(Boolean).join(", "), n.complemento, n.bairro, n.cep ? "CEP " + n.cep : "", [n.municipio, n.uf].filter(Boolean).join("/")].filter(Boolean).join(", ");
const sugestaoDescricao = form => {
  const s = (form.servicos || []).join(", ");
  return s ? `Elaboração de ${s}${form.descricaoEdificacao ? " de edificação " + form.descricaoEdificacao : ""}${form.cidadeUF ? ", em " + form.cidadeUF : ""}.` : "";
};

export default function DadosNota({ form, set }) {
  const n = form.nota || {};
  const [cepMsg, setCepMsg] = useState("");
  const setN = (k, v) => set("nota", { ...(form.nota || {}), [k]: v });
  async function buscarCep() {
    const cep = String(n.cep || "").replace(/\D/g, "");
    if (cep.length !== 8) { setCepMsg("CEP deve ter 8 números."); return; }
    setCepMsg("Buscando…");
    try {
      const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
      const d = await r.json();
      if (!r.ok || d.erro) { setCepMsg("CEP não encontrado."); return; }
      const novo = { ...(form.nota || {}), cep: `${cep.slice(0, 5)}-${cep.slice(5)}`, logradouro: d.logradouro || n.logradouro || "", bairro: d.bairro || n.bairro || "",
        municipio: d.localidade || "", uf: d.uf || "", ibge: d.ibge || "" };
      set("nota", novo);
      setCepMsg("Endereço preenchido. Confira o número.");
    } catch { setCepMsg("Sem conexão com a busca de CEP. Preencha à mão."); }
  }
  const completo = enderecoTexto(n);
  return (
    <>
      <SecC titulo="Dados para a nota fiscal"/>
      <div style={{ fontSize: 12.5, color: "#64748b", marginTop: 6 }}>Usados para preparar a NFS-e. Não aparecem no texto do contrato.</div>
      <div style={linha}>
        <InpC label="Telefone / WhatsApp" val={form.telefone || ""} onChange={v => set("telefone", v)} placeholder="(33) 9 9999-9999"/>
        <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
          <InpC label="CEP" val={n.cep || ""} onChange={v => setN("cep", v)} placeholder="00000-000"/>
          <button type="button" onClick={buscarCep} style={{ border: "1px solid #cbd5e1", background: "#fff", borderRadius: 8, padding: "9px 12px", cursor: "pointer", fontFamily: "inherit", fontWeight: 600, marginBottom: 1 }}>Buscar CEP</button>
        </div>
      </div>
      {cepMsg && <div style={{ fontSize: 12, color: "#475569", marginTop: 6 }}>{cepMsg}</div>}
      <div style={linha}>
        <InpC label="Logradouro (Rua/Av.)" val={n.logradouro || ""} onChange={v => setN("logradouro", v)} placeholder="Rua..." full/>
      </div>
      <div style={linha}>
        <InpC label="Número" val={n.numero || ""} onChange={v => setN("numero", v)} placeholder="123"/>
        <InpC label="Complemento" val={n.complemento || ""} onChange={v => setN("complemento", v)} placeholder="Apto, sala..."/>
        <InpC label="Bairro" val={n.bairro || ""} onChange={v => setN("bairro", v)}/>
      </div>
      <div style={linha}>
        <InpC label="Município" val={n.municipio || ""} onChange={v => setN("municipio", v)}/>
        <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13, fontWeight: 600, color: "#334155" }}>UF
          <select value={n.uf || ""} onChange={e => setN("uf", e.target.value)} style={{ border: "1px solid #cbd5e1", borderRadius: 8, padding: "9px 10px", fontFamily: "inherit", fontSize: 14 }}>
            <option value="">—</option>{UFS.map(u => <option key={u}>{u}</option>)}
          </select>
        </label>
        <InpC label="Código IBGE do município" val={n.ibge || ""} onChange={v => setN("ibge", v.replace(/\D/g, "").slice(0, 7))} placeholder="Preenchido pelo CEP"/>
      </div>
      {completo && !form.endereco && (
        <button type="button" onClick={() => set("endereco", completo)} style={{ marginTop: 10, border: 0, background: "none", color: "#1565d8", cursor: "pointer", fontFamily: "inherit", fontWeight: 600, padding: 0 }}>
          Usar como endereço do contratante: {completo}
        </button>
      )}
      <div style={linha}>
        <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13, fontWeight: 600, color: "#334155", flex: "1 1 100%" }}>Descrição do serviço na nota
          <textarea value={n.descricao || ""} onChange={e => setN("descricao", e.target.value.slice(0, 1000))} rows={2} placeholder={sugestaoDescricao(form) || "Ex.: Elaboração de projeto elétrico residencial."}
            style={{ border: "1px solid #cbd5e1", borderRadius: 8, padding: "9px 10px", fontFamily: "inherit", fontSize: 14, resize: "vertical" }}/>
          {!n.descricao && sugestaoDescricao(form) && <button type="button" onClick={() => setN("descricao", sugestaoDescricao(form))} style={{ alignSelf: "flex-start", border: 0, background: "none", color: "#1565d8", cursor: "pointer", fontFamily: "inherit", fontWeight: 600, padding: 0 }}>Usar a sugestão</button>}
        </label>
      </div>
      <div style={{ ...linha, alignItems: "center" }}>
        <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13.5, color: "#334155" }}>
          <input type="checkbox" checked={!!n.issRetido} onChange={e => setN("issRetido", e.target.checked)}/> ISS retido pelo tomador
        </label>
        <InpC label="Outras retenções (se houver)" val={n.retencoes || ""} onChange={v => setN("retencoes", v.slice(0, 200))} placeholder="Ex.: IRRF 1,5%"/>
      </div>
    </>
  );
}
