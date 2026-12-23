// Pedidos criados pelo Claude (nota fiscal / pagamento). Só o aprovador confirma (a regra está no banco).
import { useCallback, useEffect, useState } from "react";
import { supabase, cabecalhoAuth } from "../supabase.js";
import DadosNota from "../contratos/DadosNota.jsx";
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

// Nota de pagamento já recebido fora do e-mail do Pix (projetos antigos/concluídos): escolhe contrato e parcela,
// informa valor e data; o servidor monta os dados da nota como no fluxo do Pix e cria o pedido.
const hojeBR = () => new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
function NotaManual({ aoCriar, fechar }) {
  const [contratos, setContratos] = useState(null), [cid, setCid] = useState(""), [parcelas, setParcelas] = useState([]);
  const [parc, setParc] = useState(""), [valor, setValor] = useState(""), [pagoEm, setPagoEm] = useState(hojeBR()), [obs, setObs] = useState("");
  const [msg, setMsg] = useState(""), [enviando, setEnviando] = useState(false);
  const [projetos, setProjetos] = useState(null), [projSel, setProjSel] = useState(""), [ligando, setLigando] = useState(false);
  const [projBusca, setProjBusca] = useState(""), [aditivo, setAditivo] = useState("");
  useEffect(() => {
    supabase.from("contratos").select("id,titulo,dados").order("updated_at", { ascending: false }).limit(500)
      .then(({ data, error }) => { if (error) setMsg(error.message); else setContratos((data || []).filter(c => !/\bintec\b/i.test(`${c.titulo} ${c.dados?.nome}`))); });
  }, []);
  const contrato = (contratos || []).find(c => String(c.id) === cid);
  const semProjeto = !!contrato && !contrato.dados?._fluxo?.projetoId;
  useEffect(() => {
    if (projetos) return;
    supabase.from("projetos").select("id,codigo,cliente").order("codigo", { ascending: false }).limit(1000)
      .then(({ data }) => setProjetos((data || []).filter(p => !/\bintec\b/i.test(`${p.codigo} ${p.cliente}`))));
  }, [projetos]);
  // escolher pelo projeto: acha o contrato ligado a ele
  const contratosDoProjeto = projBusca ? (contratos || []).filter(c => String(c.dados?._fluxo?.projetoId || "") === projBusca) : [];
  const escolherProjeto = id => {
    setProjBusca(id); setMsg("");
    const l = id ? (contratos || []).filter(c => String(c.dados?._fluxo?.projetoId || "") === id) : [];
    if (l.length) setCid(String(l[0].id)); else if (id) { setCid(""); setProjSel(id); }
  };
  // liga o contrato ao projeto (grava em contratos.dados._fluxo.projetoId, como o "Anexar contrato" faz)
  async function ligarProjeto() {
    if (!contrato || !projSel) return;
    setLigando(true); setMsg("");
    const dados = { ...contrato.dados, _fluxo: { ...(contrato.dados?._fluxo || {}), projetoId: projSel } };
    const { error } = await supabase.from("contratos").update({ dados, updated_at: new Date().toISOString() }).eq("id", contrato.id);
    setLigando(false);
    if (error) return setMsg("Não consegui ligar ao projeto: " + error.message);
    setContratos(l => l.map(c => (c.id === contrato.id ? { ...c, dados } : c)));
    setProjSel("");
    supabase.from("projetos").select("id,parcelas").eq("id", projSel).maybeSingle().then(({ data }) => setParcelas(Array.isArray(data?.parcelas) ? data.parcelas : []));
  }
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- limpa ao trocar de contrato
    setParcelas([]); setParc(""); setValor(contrato ? String(contrato.dados?.valorTotal || "") : "");
    const pid = contrato?.dados?._fluxo?.projetoId; if (!pid) return;
    supabase.from("projetos").select("id,codigo,parcelas").eq("id", pid).maybeSingle().then(({ data }) => setParcelas(Array.isArray(data?.parcelas) ? data.parcelas : []));
  }, [cid]); // eslint-disable-line react-hooks/exhaustive-deps
  const escolherParcela = v => {
    setParc(v);
    if (v === "aditivo") { setValor(""); return; }
    const x = parcelas[Number(v) - 1];
    if (x) { setValor(String(x.valor ?? "")); if (x.pago && x.pagoEm) setPagoEm(x.pagoEm); }
    else setValor(String(contrato?.dados?.valorTotal || ""));
  };
  async function enviar() {
    const v = Number(String(valor).replace(/\./g, "").replace(",", ".")) || Number(valor);
    if (!cid) return setMsg(projBusca ? "Este projeto ainda não tem contrato no sistema: escolha o contrato abaixo (ou importe em Contratos)." : "Escolha o contrato.");
    if (parc === "aditivo" && aditivo.trim().length < 3) return setMsg("Descreva o aditivo (o que foi contratado a mais).");
    if (!(v > 0)) return setMsg("Informe o valor recebido.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(pagoEm) || pagoEm > hojeBR()) return setMsg("Data do pagamento inválida.");
    setEnviando(true); setMsg("");
    try {
      const r = await fetch("/api/nota-manual", { method: "POST", headers: { "Content-Type": "application/json", ...(await cabecalhoAuth()) },
        body: JSON.stringify({ contrato_id: String(cid), ...(parc === "aditivo" ? { aditivo: aditivo.trim() } : parc ? { parcela: Number(parc) } : {}), valor: v, pago_em: pagoEm, ...(obs.trim() ? { observacao: obs.trim() } : {}) }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.erro || `Erro ${r.status}`);
      aoCriar(j.pedido);
    } catch (e) { setMsg(e.message); } finally { setEnviando(false); }
  }
  const campo = { border: `1px solid ${K.borda}`, borderRadius: 8, padding: "7px 9px", fontFamily: "inherit", fontSize: 13, width: "100%", boxSizing: "border-box" };
  const rot = { display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5, fontWeight: 600, color: K.tx };
  return (
    <div style={{ border: `1px solid #bfdbfe`, background: "#f8fbff", borderRadius: 10, padding: 12, marginBottom: 10, display: "grid", gap: 10 }}>
      <div style={{ fontWeight: 700, fontSize: 13.5, color: K.tx }}>Nota de pagamento já recebido</div>
      <div style={{ fontSize: 12.5, color: K.sub }}>Para Pix ou depósitos que não passaram pelo aviso automático (ex.: pagos antes do sistema). Os dados da nota saem do contrato; contrato antigo, importe antes em Contratos → "Importar contrato antigo".</div>
      <label style={rot}>Projeto (opcional: escolhe o contrato ligado a ele)
        <select value={projBusca} onChange={e => escolherProjeto(e.target.value)} style={campo}>
          <option value="">{projetos ? "— escolher pelo contrato —" : "Carregando projetos…"}</option>
          {(projetos || []).map(p => <option key={p.id} value={p.id}>{p.codigo} · {p.cliente}</option>)}
        </select>
      </label>
      {projBusca && contratosDoProjeto.length === 0 && <div style={{ fontSize: 12, color: "#92400e" }}>Este projeto não tem contrato ligado. Escolha o contrato do cliente abaixo e clique em "Ligar ao projeto", ou importe o contrato em Contratos.</div>}
      {contratosDoProjeto.length > 1 && <div style={{ fontSize: 12, color: K.sub }}>Este projeto tem {contratosDoProjeto.length} contratos ligados: confira qual está selecionado.</div>}
      <label style={rot}>Contrato
        <select value={cid} onChange={e => setCid(e.target.value)} style={campo}>
          <option value="">{contratos ? "— escolha —" : "Carregando…"}</option>
          {(contratos || []).map(c => <option key={c.id} value={c.id}>{c.titulo || c.dados?.nome || c.id}</option>)}
        </select>
      </label>
      {semProjeto && (
        <div style={{ background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 8, padding: "8px 10px", display: "grid", gap: 6 }}>
          <span style={{ fontSize: 12.5, color: "#92400e" }}>Este contrato não está ligado a um projeto. Ligue para usar as parcelas do financeiro (e para o Pix achar o contrato depois):</span>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <select value={projSel} onChange={e => setProjSel(e.target.value)} style={{ ...campo, flex: 1, minWidth: 200, width: "auto" }}>
              <option value="">{projetos ? "— escolha o projeto —" : "Carregando projetos…"}</option>
              {(projetos || []).map(p => <option key={p.id} value={p.id}>{p.codigo} · {p.cliente}</option>)}
            </select>
            <button type="button" disabled={!projSel || ligando} onClick={ligarProjeto} style={{ border: 0, background: "#0a2557", color: "#fff", borderRadius: 8, padding: "7px 12px", fontWeight: 700, cursor: projSel ? "pointer" : "default", opacity: projSel ? 1 : .5, fontFamily: "inherit" }}>{ligando ? "Ligando…" : "Ligar ao projeto"}</button>
          </div>
        </div>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10 }}>
        <label style={rot}>Parcela
          <select value={parc} onChange={e => escolherParcela(e.target.value)} style={campo} disabled={!cid}>
            <option value="">{parcelas.length ? "Contrato inteiro" : "Contrato inteiro (sem parcelas no projeto)"}</option>
            {parcelas.map((x, i) => <option key={i} value={i + 1}>{i + 1}. {x.desc || `Parcela ${i + 1}`} · {brl(x.valor)}{x.pago ? " · paga" : ""}</option>)}
            <option value="aditivo">➕ Aditivo contratual / serviço extra</option>
          </select>
        </label>
        <label style={rot}>Valor recebido (R$)<input value={valor} onChange={e => setValor(e.target.value)} inputMode="decimal" style={campo} /></label>
        <label style={rot}>Pago em<input type="date" value={pagoEm} max={hojeBR()} onChange={e => setPagoEm(e.target.value)} style={campo} /></label>
      </div>
      {parc === "aditivo" && <label style={rot}>O que é o aditivo (entra na descrição da nota)
        <input value={aditivo} maxLength={300} onChange={e => setAditivo(e.target.value)} placeholder="Ex.: inclusão do projeto de SPDA conforme aditivo de 10/12/2026" style={campo} /></label>}
      <label style={rot}>Observação (opcional)<input value={obs} maxLength={300} onChange={e => setObs(e.target.value)} placeholder="Ex.: Pix do Inter, pagador Fulano" style={campo} /></label>
      {msg && <div role="alert" style={{ color: "#b91c1c", fontSize: 12.5 }}>{msg}</div>}
      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" disabled={enviando} onClick={enviar} style={{ border: 0, background: "#0a2557", color: "#fff", borderRadius: 8, padding: "7px 14px", fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>{enviando ? "Criando…" : "Criar pedido de nota"}</button>
        <button type="button" onClick={fechar} style={{ border: `1px solid ${K.borda}`, background: "#fff", borderRadius: 8, padding: "7px 14px", cursor: "pointer", fontFamily: "inherit" }}>Cancelar</button>
      </div>
    </div>
  );
}

// PDF da nota (DANFSe): no app do Windows baixa com o certificado e abre; no navegador, leva à consulta pública
function BotaoPdf({ r }) {
  const [ocup, setOcup] = useState("");
  if (!r?.chave) return null;
  const api = nfseApp();
  const baixar = async tipo => {
    setOcup(tipo);
    try { await api[tipo](r.chave, Number(r.ambiente) === 1 ? 1 : 2, r.numero); }
    catch (e) { window.alert(String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "")); }
    setOcup("");
  };
  const estilo = { marginLeft: 6, border: `1px solid ${K.borda}`, background: "#fff", color: "#0a2557", borderRadius: 7, padding: "3px 10px", fontWeight: 700, fontSize: 12, cursor: "pointer", fontFamily: "inherit", textDecoration: "none", display: "inline-block" };
  if (!api?.pdf) return <a href={`https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=${encodeURIComponent(r.chave)}`} target="_blank" rel="noopener noreferrer" style={estilo} title="Sem o app do Windows (versão 1.0.10 ou mais nova), o PDF e o XML saem pela consulta pública da Receita">📄 PDF / XML (consulta pública)</a>;
  return <>
    <button type="button" disabled={!!ocup} style={estilo} onClick={() => baixar("pdf")}>{ocup === "pdf" ? "Baixando…" : "📄 Baixar PDF"}</button>
    {api.xml
      ? <button type="button" disabled={!!ocup} style={estilo} onClick={() => baixar("xml")}>{ocup === "xml" ? "Baixando…" : "🗂️ Baixar XML"}</button>
      : <span style={{ marginLeft: 6, fontSize: 11.5, color: K.sub }}>XML: atualize o app para a 1.0.10</span>}
  </>;
}

// Completa no próprio pedido o que falta no contrato (telefone, endereço da nota, descrição…):
// grava no contrato e refaz os dados do pedido no servidor.
function CompletarNota({ p, aoSalvar, fechar }) {
  const [form, setForm] = useState(null), [msg, setMsg] = useState(""), [salvando, setSalvando] = useState(false);
  const [valor, setValor] = useState(String(p.valor ?? ""));
  useEffect(() => {
    supabase.from("contratos").select("id,dados").eq("id", p.contrato_id).maybeSingle()
      .then(({ data, error }) => { if (error || !data) setMsg(error?.message || "Contrato não encontrado."); else setForm({ ...data.dados, nota: { ...(data.dados?.nota || {}) } }); });
  }, [p.contrato_id]);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  async function salvar() {
    setSalvando(true); setMsg("");
    try {
      const { data: atual, error: e1 } = await supabase.from("contratos").select("dados").eq("id", p.contrato_id).maybeSingle();
      if (e1 || !atual) throw new Error(e1?.message || "Contrato não encontrado.");
      // só os campos do tomador/nota; o resto do contrato fica como está no banco
      const dados = { ...atual.dados, nomeCompleto: form.nomeCompleto || "", cpfCnpj: form.cpfCnpj || "", tipoPessoa: form.tipoPessoa || atual.dados?.tipoPessoa,
        email: form.email || "", telefone: form.telefone || "", endereco: form.endereco || "", nota: { ...(atual.dados?.nota || {}), ...form.nota } };
      const v = Number(String(valor).replace(/\./g, "").replace(",", ".")) || Number(valor);
      if (!(v > 0)) throw new Error("Informe o valor da nota.");
      const { error } = await supabase.from("contratos").update({ dados, updated_at: new Date().toISOString() }).eq("id", p.contrato_id);
      if (error) throw new Error(error.message);
      const r = await fetch("/api/nota-manual", { method: "POST", headers: { "Content-Type": "application/json", ...(await cabecalhoAuth()) }, body: JSON.stringify({ acao: "reprocessar", pedido_id: p.id, valor: v }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.erro || `Erro ${r.status}`);
      aoSalvar(j.pedido);
    } catch (e) { setMsg(e.message); } finally { setSalvando(false); }
  }
  return (
    <div style={{ marginTop: 8, border: "1px solid #fde68a", background: "#fffdf5", borderRadius: 10, padding: 12 }}>
      <div style={{ fontWeight: 700, fontSize: 13, color: K.tx, marginBottom: 6 }}>Editar os dados da nota</div>
      <div style={{ fontSize: 12, color: K.sub, marginBottom: 8 }}>Os dados do cliente ficam salvos no contrato (valem para as próximas notas também). Use "Buscar CEP" para preencher município e código IBGE.{p.status === "confirmado" && <b> Este pedido já estava confirmado: ao salvar, ele volta para Revisar e você confirma de novo.</b>}</div>
      {!form ? <div style={{ fontSize: 12.5, color: msg ? "#b91c1c" : K.sub }}>{msg || "Carregando contrato…"}</div> : <>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 10, marginBottom: 10 }}>
          {[["nomeCompleto", "Nome / razão social do tomador"], ["cpfCnpj", "CPF/CNPJ"], ["email", "E-mail"]].map(([k, r]) => (
            <label key={k} style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5, fontWeight: 600, color: K.tx }}>{r}
              <input value={form[k] || ""} onChange={e => set(k, e.target.value)} style={{ border: `1px solid ${K.borda}`, borderRadius: 8, padding: "7px 9px", fontFamily: "inherit", fontSize: 13 }} /></label>))}
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5, fontWeight: 600, color: K.tx }}>Tipo
            <select value={form.tipoPessoa || "fisica"} onChange={e => set("tipoPessoa", e.target.value)} style={{ border: `1px solid ${K.borda}`, borderRadius: 8, padding: "7px 9px", fontFamily: "inherit", fontSize: 13 }}>
              <option value="fisica">Pessoa física</option><option value="juridica">Pessoa jurídica</option></select></label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5, fontWeight: 600, color: K.tx }}>Valor desta nota (R$)
            <input value={valor} onChange={e => setValor(e.target.value)} inputMode="decimal" style={{ border: `1px solid ${K.borda}`, borderRadius: 8, padding: "7px 9px", fontFamily: "inherit", fontSize: 13 }} /></label>
        </div>
        <DadosNota form={form} set={set} />
        {msg && <div role="alert" style={{ color: "#b91c1c", fontSize: 12.5, marginTop: 6 }}>{msg}</div>}
        <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
          <button type="button" disabled={salvando} onClick={salvar} style={{ border: 0, background: "#0a2557", color: "#fff", borderRadius: 8, padding: "7px 14px", fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>{salvando ? "Salvando…" : "Salvar e atualizar o pedido"}</button>
          <button type="button" onClick={fechar} style={{ border: `1px solid ${K.borda}`, background: "#fff", borderRadius: 8, padding: "7px 14px", cursor: "pointer", fontFamily: "inherit" }}>Cancelar</button>
        </div>
      </>}
    </div>
  );
}

export default function PedidosClaude() {
  const [lista, setLista] = useState(null), [erro, setErro] = useState(""), [aberto, setAberto] = useState(null), [ocupado, setOcupado] = useState("");
  const [manual, setManual] = useState(false), [aviso, setAviso] = useState(""), [completando, setCompletando] = useState(null);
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
        <button type="button" onClick={() => { setManual(m => !m); setAviso(""); }} style={{ border: 0, background: "#0a2557", color: "#fff", borderRadius: 8, padding: "5px 10px", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>+ Nota de pagamento recebido</button>
        <button type="button" onClick={carregar} style={{ border: `1px solid ${K.borda}`, background: "#fff", borderRadius: 8, padding: "5px 10px", fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}>Atualizar</button>
      </div>
      {manual && <NotaManual fechar={() => setManual(false)} aoCriar={p => { setManual(false); setAviso(p.status === "confirmado" ? `Pedido de nota de ${brl(p.valor)} criado e já confirmado: é só emitir pelo app do Windows.` : `Pedido de nota de ${brl(p.valor)} criado para revisar: ${(p.alertas || []).join(" ")}`); setAberto(p.id); carregar(); }} />}
      {aviso && <div role="status" style={{ background: "#ecfdf5", color: "#065f46", padding: "9px 12px", borderRadius: 9, fontSize: 13, marginBottom: 8 }}>{aviso}</div>}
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
                {p.tipo === "nota" && (decidivel || p.status === "confirmado") && p.contrato_id && completando !== p.id && ((falta) =>
                  <button type="button" onClick={() => setCompletando(p.id)} style={{ marginTop: 6, border: `1px solid ${falta ? "#f59e0b" : K.borda}`, background: falta ? "#fffbeb" : "#fff", color: falta ? "#92400e" : "#0a2557", borderRadius: 8, padding: "5px 11px", fontWeight: 700, fontSize: 12.5, cursor: "pointer", fontFamily: "inherit" }}>✏️ {falta ? "Preencher o que falta" : "Editar dados"}</button>)((p.dados?.faltando || []).length > 0)}
                {completando === p.id && <CompletarNota p={p} fechar={() => setCompletando(null)} aoSalvar={np => { setCompletando(null); { const f = (np.alertas || []).filter(x => /^Falta: /.test(x)).map(x => x.slice(7)); setAviso(f.length ? `Salvo. Ainda falta: ${f.join(", ")}.` : "Dados da nota completos. Confira e confirme o pedido."); } carregar(); }} />}
                {aberto === p.id && <Detalhe p={p} />}
                {p.observacao && aberto === p.id && <div style={{ fontSize: 12, color: K.sub, marginTop: 4 }}>Obs.: {p.observacao}</div>}
                {p.tipo === "nota" && p.status === "confirmado" && (nfseApp()
                  ? <button type="button" disabled={ocupado === p.id} onClick={() => emitirNota(p)} style={{ marginTop: 8, border: 0, background: "#0a2557", color: "#fff", borderRadius: 8, padding: "6px 14px", fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>🧾 Emitir NFS-e</button>
                  : <div style={{ fontSize: 12, color: K.sub, marginTop: 6 }}>Para emitir, abra o sistema pelo app do Windows.</div>)}
                {(p.resultado?.testes || []).length > 0 && <div style={{ fontSize: 11.5, color: K.sub, marginTop: 4 }}>Testes: {p.resultado.testes.map(t => `nº ${t.numero || "—"} (${dataBR(t.data)})`).join(", ")}</div>}
                {p.status === "emitida" && <div style={{ fontSize: 12.5, marginTop: 4 }}>NFS-e nº <b>{p.resultado?.numero}</b> de {dataBR(p.resultado?.data)}{p.resultado?.linkPdf && /^https:\/\//.test(p.resultado.linkPdf) && <> · <a href={p.resultado.linkPdf} target="_blank" rel="noopener noreferrer">PDF</a></>}
                  {" "}<BotaoPdf r={p.resultado} /></div>}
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
