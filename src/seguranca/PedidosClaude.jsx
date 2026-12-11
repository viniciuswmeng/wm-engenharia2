// Pedidos criados pelo Claude (nota fiscal / pagamento). Só o aprovador confirma (a regra está no banco).
import { useCallback, useEffect, useState } from "react";
import { supabase } from "../supabase.js";
import { nfseApp } from "./nfseApp.js";

const K = { mar: "#0a2557", sub: "#6b7a90", borda: "#e6ecf4", tx: "#0f1f3d" };
const ROT = { aguardando_confirmacao: ["Aguardando você", "#dbeafe", "#1e40af"], precisa_revisao: ["Revisar", "#fef3c7", "#92400e"], confirmado: ["Confirmado", "#dcfce7", "#166534"],
  recusado: ["Recusado", "#f1f5f9", "#475569"], emitida: ["Nota emitida", "#dcfce7", "#166534"], aplicado: ["Pagamento baixado", "#dcfce7", "#166534"], cancelado: ["Cancelado", "#f1f5f9", "#475569"] };
const brl = v => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataBR = iso => (iso ? iso.split("-").reverse().join("/") : "—");

function Detalhe({ p }) {
  const d = p.dados || {}, t = d.tomador || {}, e = t.endereco || {};
  const L = p.tipo === "nota"
    ? [["Cliente", t.nome], ["CPF/CNPJ", t.cpfCnpj], ["E-mail / telefone", [t.email, t.telefone].filter(Boolean).join(" · ")],
       ["Endereço", [e.logradouro, e.numero, e.bairro, e.municipio && `${e.municipio}/${e.uf}`, e.cep].filter(Boolean).join(", ")],
       ["Serviço", d.servico?.descricao], ["Tributação", [d.servico?.codigoTributacaoNacional, d.tributacao?.aliquotaIss && `ISS ${d.tributacao.aliquotaIss}%`, d.tributacao?.issRetido && "ISS retido"].filter(Boolean).join(" · ")],
       ["Contrato", d.contrato ? `${d.contrato.titulo || "#" + d.contrato.id} (total ${brl(d.contrato.valorTotal)})` : ""], ["Parcela", p.parcela ? `${p.parcela}${d.parcela?.descricao ? " — " + d.parcela.descricao : ""}` : "valor total"]]
    : [["Cliente", d.cliente], ["Projeto", d.codigo], ["Parcela", `${p.parcela} — ${d.parcelaDescricao || ""} (${brl(d.valorParcela)})`], ["Pago em", dataBR(d.data)], ["Pagador", d.pagador], ["Origem", p.origem]];
  return (
    <table style={{ fontSize: 12.5, marginTop: 6, borderCollapse: "collapse" }}>
      <tbody>{L.filter(([, v]) => v).map(([k, v]) => <tr key={k}><td style={{ color: K.sub, padding: "2px 12px 2px 0", verticalAlign: "top", whiteSpace: "nowrap" }}>{k}</td><td style={{ color: K.tx, overflowWrap: "anywhere" }}>{v}</td></tr>)}</tbody>
    </table>
  );
}

export default function PedidosClaude() {
  const [lista, setLista] = useState(null), [erro, setErro] = useState(""), [aberto, setAberto] = useState(null), [ocupado, setOcupado] = useState("");
  const carregar = useCallback(async () => {
    const { data, error } = await supabase.from("api_pedidos").select("*").order("criado_em", { ascending: false }).limit(60);
    if (error) setErro(/api_pedidos|schema cache|relation/i.test(error.message) ? "Rode o arquivo supabase/api_claude_etapa3.sql no Supabase para ativar os pedidos." : error.message);
    else { setErro(""); setLista(data || []); }
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- carrega ao abrir
  useEffect(() => { carregar(); }, [carregar]);
  async function decidir(p, decisao) {
    let motivo = "";
    if (decisao === "recusar") { motivo = window.prompt("Motivo da recusa (opcional):", "") ?? null; if (motivo === null) return; }
    else if (!window.confirm(p.tipo === "nota" ? `Confirmar o pedido de nota de ${brl(p.valor)}? A nota fica liberada para emissão.` : `Confirmar o pagamento de ${brl(p.valor)}? A parcela ${p.parcela} será marcada como paga.`)) return;
    setOcupado(p.id);
    const { error } = await supabase.rpc("decidir_pedido_api", { p_id: p.id, p_decisao: decisao, p_motivo: motivo || "" });
    setOcupado("");
    if (error) { window.alert(error.message); return; }
    carregar();
  }
  // emite no app do Windows (certificado local) e grava número/chave no pedido
  async function emitirNota(p) {
    const api = nfseApp(); if (!api) return;
    setOcupado(p.id);
    try {
      const { data: cfg } = await supabase.from("config_sistema").select("valor").eq("chave", "fiscal_wm").maybeSingle();
      const r = await api.emitir(p, cfg?.valor || {});
      const { error } = await supabase.rpc("registrar_emissao_pedido", { p_id: p.id, p_numero: r.numero || "", p_chave: r.chave, p_data: r.data, p_ambiente: r.ambiente, p_dps: r.dps || "" });
      if (error) window.alert(`A nota foi emitida (chave ${r.chave}), mas não consegui registrar no sistema: ${error.message}\nClique em Emitir de novo: o app não emite duas vezes, só registra.`);
      else window.alert(r.ambiente === 2 ? `Nota de TESTE emitida (sem valor fiscal). Nº ${r.numero || "—"}.` : `NFS-e nº ${r.numero} emitida e registrada.${r.pdf ? " O PDF foi salvo em Documentos\\NFS-e WM." : ""}`);
    } catch (e) { window.alert(String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "")); }
    setOcupado(""); carregar();
  }
  const pend = (lista || []).filter(p => ["aguardando_confirmacao", "precisa_revisao"].includes(p.status));
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, margin: "4px 0 8px" }}>
        <div style={{ fontWeight: 700, color: K.tx, fontSize: 14, flex: 1 }}>Pedidos do Claude {pend.length > 0 && <span style={{ background: "#dc2626", color: "#fff", borderRadius: 999, padding: "1px 8px", fontSize: 12, marginLeft: 4 }}>{pend.length}</span>}</div>
        <button type="button" onClick={carregar} style={{ border: `1px solid ${K.borda}`, background: "#fff", borderRadius: 8, padding: "5px 10px", fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}>Atualizar</button>
      </div>
      {erro && <div role="alert" style={{ background: "#fef3c7", color: "#92400e", padding: "10px 12px", borderRadius: 9, fontSize: 13 }}>{erro}</div>}
      {lista && !lista.length && <div style={{ color: K.sub, fontSize: 13, padding: 8 }}>Nenhum pedido ainda.</div>}
      {lista && lista.length > 0 && (
        <div style={{ border: `1px solid ${K.borda}`, borderRadius: 10, maxHeight: 520, overflowY: "auto" }}>
          {lista.map(p => {
            const [rot, bg, fg] = ROT[p.status] || [p.status, "#f1f5f9", "#475569"];
            const decidivel = ["aguardando_confirmacao", "precisa_revisao"].includes(p.status);
            const nome = p.tipo === "nota" ? p.dados?.tomador?.nome : p.dados?.cliente;
            return (
              <div key={p.id} style={{ padding: "10px 12px", borderBottom: `1px solid ${K.borda}`, background: decidivel ? "#fbfdff" : "#fff" }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <span style={{ fontSize: 16 }}>{p.tipo === "nota" ? "🧾" : "💰"}</span>
                  <b style={{ color: K.tx, fontSize: 13.5 }}>{p.tipo === "nota" ? "Nota fiscal" : "Pagamento"} · {brl(p.valor)}</b>
                  <span style={{ color: K.sub, fontSize: 12.5, flex: 1, minWidth: 120 }}>{nome || "—"} · {new Date(p.criado_em).toLocaleString("pt-BR")}</span>
                  <span style={{ background: bg, color: fg, borderRadius: 6, padding: "2px 8px", fontWeight: 700, fontSize: 11.5 }}>{rot}</span>
                  <button type="button" onClick={() => setAberto(a => (a === p.id ? null : p.id))} style={{ border: 0, background: "none", color: "#1565d8", cursor: "pointer", fontFamily: "inherit", fontSize: 12.5 }}>{aberto === p.id ? "menos" : "detalhes"}</button>
                </div>
                {(p.alertas || []).length > 0 && <ul style={{ margin: "6px 0 0", paddingLeft: 18, color: "#92400e", fontSize: 12.5 }}>{p.alertas.map((a, i) => <li key={i}>{a}</li>)}</ul>}
                {aberto === p.id && <Detalhe p={p} />}
                {p.observacao && aberto === p.id && <div style={{ fontSize: 12, color: K.sub, marginTop: 4 }}>Obs.: {p.observacao}</div>}
                {p.tipo === "nota" && p.status === "confirmado" && (nfseApp()
                  ? <button type="button" disabled={ocupado === p.id} onClick={() => emitirNota(p)} style={{ marginTop: 8, border: 0, background: "#0a2557", color: "#fff", borderRadius: 8, padding: "6px 14px", fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>🧾 Emitir NFS-e</button>
                  : <div style={{ fontSize: 12, color: K.sub, marginTop: 6 }}>Para emitir, abra o sistema pelo app do Windows.</div>)}
                {(p.resultado?.testes || []).length > 0 && <div style={{ fontSize: 11.5, color: K.sub, marginTop: 4 }}>Testes: {p.resultado.testes.map(t => `nº ${t.numero || "—"} (${dataBR(t.data)})`).join(", ")}</div>}
                {p.status === "emitida" && <div style={{ fontSize: 12.5, marginTop: 4 }}>NFS-e nº <b>{p.resultado?.numero}</b> de {dataBR(p.resultado?.data)}{p.resultado?.linkPdf && /^https:\/\//.test(p.resultado.linkPdf) && <> · <a href={p.resultado.linkPdf} target="_blank" rel="noopener noreferrer">PDF</a></>}</div>}
                {p.decidido_em && <div style={{ fontSize: 11.5, color: K.sub, marginTop: 3 }}>Decidido por {p.decidido_por} em {new Date(p.decidido_em).toLocaleString("pt-BR")}{p.motivo_decisao ? ` · ${p.motivo_decisao}` : ""}</div>}
                {decidivel && (
                  <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                    <button type="button" disabled={ocupado === p.id} onClick={() => decidir(p, "confirmar")} style={{ border: 0, background: "#16a34a", color: "#fff", borderRadius: 8, padding: "6px 14px", fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>✔ Confirmar</button>
                    <button type="button" disabled={ocupado === p.id} onClick={() => decidir(p, "recusar")} style={{ border: "1px solid #fecaca", background: "#fff", color: "#b91c1c", borderRadius: 8, padding: "6px 14px", fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>✖ Recusar</button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
