// Dossiê final do cliente: um PDF único com tudo o que o sistema tem sobre os projetos de um cliente
// (dados, equipe, prazos, financeiro, horas, tarefas, entregas com link/QR, ARTs, documentos assinados,
// atas, cadastro, histórico e linha do tempo) + os PDFs assinados/ARTs anexados no final.
// Feito para arquivo: salvar manualmente na pasta do Drive, caso o sistema saia do ar um dia.
import QRCode from "qrcode";
import { supabase } from "../supabase.js";
import { pdfAssinadoDe } from "../portal/assinaturaDados.js";

const ORIGEM = "https://sistema.wmengenhariaintegrada.com.br";
const BUCKET = "obras-arquivos";
const AZUL = [21, 101, 216], MAR = [10, 37, 87], SUB = [95, 111, 134], CLARO = [243, 246, 251];

const script = src => new Promise((ok, erro) => {
  if (document.querySelector(`script[src="${src}"]`)) { const t = setInterval(() => { if ((src.includes("pdf-lib") && window.PDFLib) || (src.includes("autotable") && window.jspdf?.jsPDF?.API?.autoTable) || (src.includes("jspdf-2") && window.jspdf)) { clearInterval(t); ok(); } }, 50); return; }
  const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => erro(new Error("Não foi possível carregar " + src)); document.head.appendChild(s);
});
async function libs() {
  if (!window.jspdf) await script("/vendor/jspdf-2.5.1.umd.min.js");
  if (!window.jspdf?.jsPDF?.API?.autoTable) await script("/vendor/jspdf-autotable-3.8.2.min.js");
  if (!window.PDFLib) await script("/vendor/pdf-lib-1.17.1.min.js");
  return { jsPDF: window.jspdf.jsPDF, PDFLib: window.PDFLib };
}

const norm = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
export const chaveCliente = nome => norm(nome);
const fD = d => { if (!d) return "—"; const s = String(d); const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[3]}/${m[2]}/${m[1]}`; const t = new Date(d); return isNaN(t) ? s : t.toLocaleDateString("pt-BR"); };
const fDH = d => { const t = new Date(d); return isNaN(t) ? fD(d) : t.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }); };
const fR = v => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fH = min => { const m = Math.round(Number(min) || 0); return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`; };
// texto seguro para a fonte padrão do PDF (sem emojis / símbolos fora do Latin-1)
const T = s => String(s == null ? "" : s).replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, "-").replace(/\u2026/g, "...").replace(/[^\t\n\r\u0020-\u00ff]/g, "").trim();

// ── 1. Coleta ──────────────────────────────────────────────────────────────
async function opcional(p) { try { const { data, error } = await p; return error ? [] : data || []; } catch { return []; } }

export async function coletarDossie({ projetosCliente, registros = [], tarefas = [], usuarios = [], gestor, progresso = () => {} }) {
  const ids = projetosCliente.map(p => p.id);
  progresso("Buscando dados dos projetos…");
  const [linhas, docs, arts, linhaTempo, obrasTodas, modelos, apres, contratos, orcamentos] = await Promise.all([
    opcional(supabase.from("projetos").select("*").in("id", ids)),
    opcional(supabase.from("documentos_assinatura").select("*").in("projeto_id", ids).order("created_at")),
    opcional(supabase.from("projeto_arts").select("*").in("projeto_id", ids).order("data_emissao")),
    opcional(supabase.from("atualizacoes_projeto").select("*").in("projeto_id", ids).order("created_at")),
    opcional(supabase.from("obras").select("id,nome,empresa,dados")),
    opcional(supabase.from("modelos_ifc").select("*").in("projeto_id", ids)),
    opcional(supabase.from("apresentacoes_interiores").select("projeto_id,versao,status,publicada_em,respondida_em").in("projeto_id", ids)),
    gestor ? opcional(supabase.from("contratos").select("id,titulo,dados,updated_at")) : [],
    gestor ? opcional(supabase.from("orcamentos").select("*")) : [],
  ]);
  const obras = obrasTodas.filter(o => { const wm = o.dados?.wm; const lista = Array.isArray(wm) ? wm : wm ? [wm] : []; return lista.some(x => ids.includes(String(x))); });
  const briefings = obras.length ? await opcional(supabase.from("obras_briefing").select("*").in("obra_id", obras.map(o => o.id))) : [];
  const nomeCli = norm(projetosCliente[0]?.cliente);
  const menciona = obj => { const t = norm(JSON.stringify(obj || {})); return ids.some(id => t.includes(norm(id))) || (nomeCli.length > 4 && t.includes(nomeCli)); };
  return {
    projetos: projetosCliente.map(p => ({ ...p, _raw: linhas.find(l => l.id === p.id) || {} })),
    docs: docs.filter(d => !["rascunho", "cancelado"].includes(d.status)),
    arts, linhaTempo, obras, briefings, modelos, apres,
    contratos: contratos.filter(menciona), orcamentos: orcamentos.filter(menciona),
    registros: registros.filter(r => ids.includes(r.projetoId || r.projeto_id)),
    tarefas: tarefas.filter(t => ids.includes(t.projetoId || t.projeto_id)),
    usuarios,
  };
}

// ── 2. Anexos (PDFs) ───────────────────────────────────────────────────────
async function baixar(url) { const r = await fetch(url); if (!r.ok) throw new Error("download " + r.status); return new Uint8Array(await r.arrayBuffer()); }
async function urlStorage(caminho) { const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(caminho, 600); if (error) throw error; return data.signedUrl; }

export async function coletarAnexos(d, progresso = () => {}) {
  const lista = [];
  const codigo = id => d.projetos.find(p => p.id === id)?.codigo || id;
  // documentos assinados pelo sistema (contrato, termos, atas) — com a folha de assinaturas
  for (const doc of d.docs.filter(x => x.status === "assinado" && x.token)) {
    progresso(`Anexando: ${doc.titulo}…`);
    try { const { blob } = await pdfAssinadoDe(doc.token); lista.push({ titulo: doc.titulo, grupo: { contrato: "Contrato assinado", termo: "Termo assinado", ata: "Ata assinada" }[doc.tipo] || "Documento assinado", projeto: codigo(doc.projeto_id), bytes: new Uint8Array(await blob.arrayBuffer()) }); }
    catch (e) { lista.push({ titulo: doc.titulo, grupo: "Documento assinado", projeto: codigo(doc.projeto_id), erro: e.message }); }
  }
  // atas assinadas no módulo de obras
  for (const o of d.obras) for (const a of (o.dados?.atas || [])) {
    const ult = Array.isArray(a.signed) && a.signed.length ? a.signed[a.signed.length - 1] : null;
    if (!ult || !/^[^/\\]+$/.test(String(ult.file || "")) || String(ult.file).includes("..")) continue;
    const titulo = `Ata de reunião nº ${a.num || "?"}${a.subject ? " - " + a.subject : ""}`;
    if (d.docs.some(x => x.tipo === "ata" && x.status === "assinado" && norm(x.titulo) === norm(titulo))) continue; // já veio acima
    progresso(`Anexando: ${titulo}…`);
    try { lista.push({ titulo, grupo: "Ata assinada", projeto: o.nome, bytes: await baixar(await urlStorage(`atas_assinadas/${ult.file}`)) }); }
    catch (e) { lista.push({ titulo, grupo: "Ata assinada", projeto: o.nome, erro: e.message }); }
  }
  // ARTs (uma por arquivo, mesmo cobrindo várias disciplinas)
  const vistos = new Set();
  for (const a of d.arts.filter(x => x.situacao === "emitida" && x.arquivo_caminho)) {
    if (vistos.has(a.arquivo_caminho)) continue; vistos.add(a.arquivo_caminho);
    const discs = d.arts.filter(x => x.arquivo_caminho === a.arquivo_caminho).map(x => x.disciplina).join(", ");
    progresso(`Anexando ART nº ${a.numero}…`);
    try { lista.push({ titulo: `ART nº ${a.numero} (${discs})`, grupo: "ART", projeto: codigo(a.projeto_id), bytes: await baixar(await urlStorage(a.arquivo_caminho)) }); }
    catch (e) { lista.push({ titulo: `ART nº ${a.numero}`, grupo: "ART", projeto: codigo(a.projeto_id), erro: e.message }); }
  }
  return lista;
}

// ── 3. Relatório (jsPDF) ───────────────────────────────────────────────────
const qr = txt => QRCode.toDataURL(txt, { margin: 1, width: 240, errorCorrectionLevel: "M" });
async function imagem(url) { try { const b = await (await fetch(url)).blob(); return await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); }); } catch { return null; } }

function achatar(obj, pre = "", out = [], prof = 0) {
  if (obj == null || prof > 4 || out.length > 400) return out;
  if (typeof obj !== "object") { const v = T(obj); if (v && v.length < 600) out.push([T(pre), v]); return out; }
  if (Array.isArray(obj)) { if (obj.every(x => typeof x !== "object")) { const v = T(obj.join(", ")); if (v) out.push([T(pre), v]); } else obj.forEach((x, i) => achatar(x, `${pre} ${i + 1}`, out, prof + 1)); return out; }
  for (const [k, v] of Object.entries(obj)) {
    if (/^(id|token|_|imagem|img|foto|data:|base64|signed|hash)/i.test(k) || (typeof v === "string" && v.startsWith("data:"))) continue;
    achatar(v, pre ? `${pre} > ${k}` : k, out, prof + 1);
  }
  return out;
}

export async function montarRelatorioPdf(d, { cliente, gestor, usuarioNome, anexos }) {
  const { jsPDF } = await libs();
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = 210, M = 16, LW = W - 2 * M;
  let y = 0;
  const nomeU = id => d.usuarios.find(u => u.id === id)?.nome || id || "—";
  const novaPagina = () => { doc.addPage(); y = 22; };
  const espaco = h => { if (y + h > 280) novaPagina(); };
  const titulo = (t, sub) => {
    espaco(22);
    doc.setFillColor(...AZUL); doc.rect(M, y - 4.5, 1.6, 7, "F");
    doc.setFont("helvetica", "bold"); doc.setFontSize(14); doc.setTextColor(...MAR); doc.text(T(t), M + 4, y + 0.5);
    y += 6;
    if (sub) { doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(...SUB); doc.text(doc.splitTextToSize(T(sub), LW), M, y); y += 5; }
    y += 2;
  };
  const sub = t => { espaco(12); doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.setTextColor(...MAR); doc.text(T(t), M, y); y += 5.5; };
  const par = (t, tam = 9.5) => { const l = doc.splitTextToSize(T(t), LW); espaco(l.length * 4.4 + 2); doc.setFont("helvetica", "normal"); doc.setFontSize(tam); doc.setTextColor(30, 40, 60); doc.text(l, M, y); y += l.length * 4.4 + 2; };
  const tabela = (cab, linhas, opc = {}) => {
    if (!linhas.length) { par(opc.vazio || "Nada registrado."); return; }
    doc.autoTable({ startY: y, head: cab ? [cab.map(T)] : undefined, body: linhas.map(l => l.map(c => T(c))), margin: { left: M, right: M, top: 22, bottom: 18 }, theme: "grid",
      styles: { font: "helvetica", fontSize: 8.4, cellPadding: 1.8, textColor: [30, 40, 60], lineColor: [222, 230, 240], lineWidth: 0.2, overflow: "linebreak" },
      headStyles: { fillColor: MAR, textColor: 255, fontStyle: "bold" }, alternateRowStyles: { fillColor: [248, 250, 253] }, columnStyles: opc.colunas || {},
      ...(opc.chaveValor ? { columnStyles: { 0: { cellWidth: 52, fontStyle: "bold", textColor: MAR }, ...(opc.colunas || {}) } } : {}) });
    y = doc.lastAutoTable.finalY + 6;
  };
  const link = (rot, url) => { espaco(6); doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(...SUB); doc.text(T(rot) + ": ", M, y); const w = doc.getTextWidth(T(rot) + ": "); doc.setTextColor(...AZUL); doc.textWithLink(T(url).slice(0, 110), M + w, y, { url }); y += 5; };
  // cartão com "print" da entrega: ícone de pasta, dados, link clicável e QR code
  const cartao = async ({ titulo: tt, linhas, url, rodape }) => {
    const h = Math.max(42, 16 + linhas.length * 4.6);
    espaco(h + 4);
    doc.setDrawColor(214, 224, 238); doc.setFillColor(...CLARO); doc.roundedRect(M, y, LW, h, 3, 3, "FD");
    doc.setFillColor(...AZUL); doc.roundedRect(M + 5, y + 6, 13, 9, 1.2, 1.2, "F"); doc.roundedRect(M + 5, y + 4.2, 6, 3, 0.8, 0.8, "F");
    doc.setFont("helvetica", "bold"); doc.setFontSize(10.5); doc.setTextColor(...MAR); doc.text(doc.splitTextToSize(T(tt), LW - 72)[0], M + 22, y + 9);
    doc.setFont("helvetica", "normal"); doc.setFontSize(8.6); doc.setTextColor(50, 62, 84);
    linhas.forEach((l, i) => doc.text(doc.splitTextToSize(T(l), LW - 72)[0], M + 22, y + 15 + i * 4.6));
    if (url) {
      const q = await qr(url); doc.addImage(q, "PNG", M + LW - 38, y + 4, 34, 34);
      doc.setFontSize(7.6); doc.setTextColor(...AZUL); doc.textWithLink("Abrir no navegador", M + LW - 37, y + h - 2.5, { url });
    }
    if (rodape) { doc.setFontSize(7.4); doc.setTextColor(...SUB); doc.text(doc.splitTextToSize(T(rodape), LW - 72)[0], M + 22, y + h - 3); }
    y += h + 5;
  };

  // ── Capa ──
  const logo = await imagem("/Logo_Branco.png");
  doc.setFillColor(...MAR); doc.rect(0, 0, W, 297, "F");
  doc.setFillColor(...AZUL); doc.rect(0, 210, W, 3, "F");
  if (logo) { try { doc.addImage(logo, "PNG", M, 24, 42, 0); } catch { /* sem logo */ } }
  doc.setTextColor(255); doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.text("WM ENGENHARIA INTEGRADA", M, 84);
  doc.setFontSize(30); doc.text("Dossiê final", M, 104); doc.text("do cliente", M, 117);
  doc.setFontSize(18); doc.setFont("helvetica", "normal"); doc.text(doc.splitTextToSize(T(cliente), LW), M, 138);
  doc.setFontSize(10.5); doc.setTextColor(190, 205, 228);
  doc.text(doc.splitTextToSize(T(`Projetos: ${d.projetos.map(p => p.codigo).join(", ")}`), LW), M, 156);
  doc.text(T(`Gerado em ${new Date().toLocaleString("pt-BR")} por ${usuarioNome || "-"}`), M, 226);
  doc.text(doc.splitTextToSize("Documento de arquivo gerado pelo sistema WM com todas as informações registradas sobre os projetos deste cliente. Os projetos entregues aparecem com link e QR code; os documentos assinados e as ARTs estão anexados no final.", LW), M, 234);

  // ── Resumo ──
  novaPagina();
  const conc = d.projetos.filter(p => ["CONCLUÍDO", "CONCLUIDO"].includes(String(p.status).toUpperCase()) || p.dataEntregaReal).length;
  const minutos = d.registros.reduce((s, r) => s + (Number(r.duracaoMin) || 0) + (Number(r.minutosExtras) || 0), 0);
  const parc = d.projetos.flatMap(p => (p._raw.parcelas || p.parcelas || []));
  const totalC = parc.reduce((s, x) => s + (Number(x.valor) || 0), 0), pago = parc.filter(x => x.pago || x.status === "pago" || x.recebido || x.dataPagamento).reduce((s, x) => s + (Number(x.valor) || 0), 0);
  titulo("Resumo", `Cliente: ${cliente}`);
  tabela(null, [
    ["Projetos", `${d.projetos.length} (${conc} concluído${conc === 1 ? "" : "s"})`],
    ["Período", `${fD(d.projetos.map(p => p.dataContrato).filter(Boolean).sort()[0])} a ${fD(d.projetos.map(p => p.dataEntregaReal).filter(Boolean).sort().slice(-1)[0])}`],
    ["Documentos assinados", String(d.docs.filter(x => x.status === "assinado").length)],
    ["ARTs emitidas", String(new Set(d.arts.filter(a => a.situacao === "emitida").map(a => a.arquivo_caminho)).size)],
    ["Atas de reunião", String(d.obras.reduce((s, o) => s + (o.dados?.atas || []).length, 0))],
    ["Horas registradas", fH(minutos)],
    ["Tarefas", String(d.tarefas.length)],
    ...(gestor && parc.length ? [["Valor contratado (parcelas)", fR(totalC)], ["Recebido", fR(pago)]] : []),
    ["Anexos neste PDF", String(anexos.filter(a => a.bytes).length)],
  ], { chaveValor: true });

  // ── Projetos ──
  for (const p of d.projetos) {
    const r = p._raw;
    novaPagina();
    titulo(`Projeto ${p.codigo}`, p.cliente);
    tabela(null, [
      ["Código", p.codigo], ["Tipo", p.tipo], ["Status", p.status], ["Ano", p.ano],
      ["Responsável", [p.responsavel, p.coresponsavel, p.coresponsavel2, p.coresponsavel3].filter(Boolean).map(nomeU).join(", ")],
      ["Data do contrato", fD(p.dataContrato)], ["Prazo", p.prazo ? `${p.prazo} dias` : "—"],
      ["Entrega prevista", fD(p.dataEntregaPrevista)], ["Entrega realizada", fD(p.dataEntregaReal)], ["Progresso", `${p.progresso || 0}%`],
      ["Revisão", [p.revisaoMandado && "enviada para revisão", p.revisaoFeita && "revisada", p.revisaoCorrigida && "corrigida", p.revisaoResponsavel && `por ${nomeU(p.revisaoResponsavel)}`].filter(Boolean).join(", ") || "—"],
      ["Observações internas", p.obs || "—"], ["Observações ao cliente", p.obs_cliente || "—"],
    ], { chaveValor: true });
    if ((p.disciplinas || []).length) { sub("Equipe e disciplinas"); tabela(["Profissional", "Disciplinas", "Situação"], p.disciplinas.map(m => [m.usuarioNome || nomeU(m.usuarioId || m.usuario), (m.disciplinas || []).join(", ") || m.id || "—", [m.status, m.entregue && "entregue", m.dataEntrega && fD(m.dataEntrega)].filter(Boolean).join(" · ") || "—"])); }
    if ((p.pausas || []).length) { sub("Pausas"); tabela(["Início", "Fim", "Motivo"], p.pausas.map(x => [fD(x.inicio), fD(x.fim), x.motivo || x.obs || "—"])); }
    if (gestor && (r.parcelas || p.parcelas || []).length) { sub("Financeiro (parcelas)"); tabela(["Parcela", "Valor", "Vencimento", "Situação"], (r.parcelas || p.parcelas).map((x, i) => [x.descricao || x.nome || `${i + 1}ª`, fR(x.valor), fD(x.vencimento || x.data), x.pago || x.status === "pago" || x.recebido ? `pago ${fD(x.dataPagamento || x.pagoEm)}`.trim() : (x.status || "em aberto")])); }
    const regs = d.registros.filter(x => (x.projetoId || x.projeto_id) === p.id);
    if (regs.length) {
      sub("Horas registradas por pessoa");
      const por = {}; regs.forEach(x => { const k = nomeU(x.usuarioId || x.usuario_id || x.usuario); por[k] = (por[k] || 0) + (Number(x.duracaoMin) || 0) + (Number(x.minutosExtras) || 0); });
      tabela(["Pessoa", "Horas"], Object.entries(por).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, fH(v)]));
    }
    const tfs = d.tarefas.filter(x => (x.projetoId || x.projeto_id) === p.id);
    if (tfs.length) { sub("Tarefas"); tabela(["Tarefa", "Responsável", "Prazo", "Situação"], tfs.map(t => [t.titulo || t.texto || "—", nomeU(t.responsavel || t.para), fD(t.prazo || t.data), t.status || "—"])); }

    // entregas: cartões com link + QR
    const ent = Array.isArray(r.entregas_portal) ? r.entregas_portal : [];
    sub("Projetos entregues");
    if (!ent.length && !p.driveEntregaveis) par("Nenhuma entrega publicada no portal.");
    for (const e of ent) {
      const arqs = (e.arquivos || []);
      await cartao({ titulo: `${e.tipo === "final" ? "Entrega final" : "Entrega parcial"} - ${e.titulo || "Projeto"}`, url: e.pastaLink || (arqs[0] ? `https://drive.google.com/file/d/${arqs[0].id}/view` : ""),
        linhas: [`Data: ${fD(e.data)}${e.nota ? " · " + e.nota : ""}`, `${arqs.length} arquivo(s): ${arqs.slice(0, 4).map(a => a.nome).join(", ")}${arqs.length > 4 ? "..." : ""}`],
        rodape: e.pastaLink ? `Pasta: ${e.pastaLink}` : "" });
      if (arqs.length) tabela(["Arquivo", "Pasta", "Link"], arqs.map(a => [a.nome, a.pasta || "—", `https://drive.google.com/file/d/${a.id}/view`]), { colunas: { 2: { textColor: AZUL, cellWidth: 70 } } });
    }
    if (p.driveEntregaveis) await cartao({ titulo: "Pasta de entregáveis no Google Drive", linhas: ["Todos os arquivos entregues deste projeto"], url: p.driveEntregaveis, rodape: p.driveEntregaveis });
    if (p.driveUrl) link("Pasta do projeto (Drive)", p.driveUrl);
    if (p.token_cliente) link("Portal do cliente", `${ORIGEM}/cliente/${p.token_cliente}`);
    const mods = d.modelos.filter(m => m.projeto_id === p.id);
    mods.forEach(m => link(`Modelo 3D - ${m.nome || m.titulo || "IFC"}`, m.token ? `${ORIGEM}/modelo/${m.token}` : (m.link || "")));
    const ap = d.apres.filter(a => a.projeto_id === p.id);
    if (ap.length && p.token_cliente) link(`Apresentação de interiores (versão ${ap[ap.length - 1].versao})`, `${ORIGEM}/apresentacao/${p.token_cliente}`);
  }

  // ── ARTs ──
  novaPagina(); titulo("ARTs (Anotações de Responsabilidade Técnica)", "Os PDFs das ARTs emitidas estão anexados no final deste documento.");
  tabela(["Projeto", "Disciplina", "Situação", "Número", "Responsável", "Data"], d.arts.map(a => [d.projetos.find(p => p.id === a.projeto_id)?.codigo || a.projeto_id, a.disciplina, a.situacao === "emitida" ? "emitida" : `dispensada: ${a.motivo}`, a.numero || "—", a.responsavel || "—", fD(a.data_emissao)]), { vazio: "Nenhuma ART registrada." });

  // ── Documentos assinados ──
  titulo("Documentos para assinatura (contrato, termos, atas)", "Os documentos assinados estão anexados no final, com a folha de assinaturas e o código de verificação.");
  tabela(["Projeto", "Tipo", "Documento", "Código", "Situação", "Signatários", "Concluído"], d.docs.map(x => [d.projetos.find(p => p.id === x.projeto_id)?.codigo || x.projeto_id, x.tipo, x.titulo, x.codigo || "—", x.status, (x.signatarios || []).map(s => s.nome).join(", "), fDH(x.concluido_em)]), { vazio: "Nenhum documento enviado para assinatura." });

  // ── Obras: cadastro, atas, histórico ──
  for (const o of d.obras) {
    const od = o.dados || {};
    novaPagina(); titulo(`Obra: ${o.nome || o.id}`, o.empresa || "");
    const cad = achatar(Object.fromEntries(Object.entries(od).filter(([k, v]) => !["atas", "log", "wm", "checks", "check", "anexos", "fotos", "modelos"].includes(k) && (typeof v !== "object" || (v && !Array.isArray(v) && Object.keys(v).length < 40)))));
    if (cad.length) { sub("Cadastro da obra / cliente"); tabela(null, cad.slice(0, 120), { chaveValor: true }); }
    const atas = od.atas || [];
    sub(`Atas de reunião (${atas.length})`);
    for (const a of atas) {
      tabela(null, [
        ["Ata", `nº ${a.num || "?"} - ${fD(a.date)}${a.subject ? " - " + a.subject : ""}`],
        ["Participantes", (a.parts || []).map(r => `${r.name}${r.role ? " (" + r.role + ")" : ""}`).join(", ") || "—"],
        ["Pauta", a.pauta || "—"], ["Decisões", a.dec || "—"],
        ["Encaminhamentos", (a.acts || []).map(x => `${x.what}${x.who ? " (" + x.who + ")" : ""}${x.due ? " até " + fD(x.due) : ""}`).join("; ") || "—"],
        ["Próxima reunião", a.next || "—"], ["Assinada", Array.isArray(a.signed) && a.signed.length ? `sim (${fD(a.signed[a.signed.length - 1].date)})` : "não"],
      ], { chaveValor: true });
    }
    const brs = d.briefings.filter(b => b.obra_id === o.id);
    for (const b of brs) { sub(`Formulário de cadastro (briefing) - ${b.resposta?.status || "pendente"}`); tabela(null, achatar(b.resposta?.respostas || b.resposta?.valores || b.resposta || {}).slice(0, 250), { chaveValor: true, vazio: "Sem respostas." }); }
    const log = od.log || [];
    if (log.length) { sub("Histórico da obra"); tabela(["Data", "Disciplina", "Tipo", "Registro"], log.slice().sort((a, b) => String(a.date).localeCompare(String(b.date))).map(l => [fD(l.date), l.disc || "—", l.type || "—", l.text || "—"])); }
  }

  // ── Linha do tempo ──
  novaPagina(); titulo("Linha do tempo dos projetos", "Atualizações registradas no sistema (as marcadas como internas não aparecem para o cliente).");
  tabela(["Data", "Projeto", "Atualização", "Autor", "Cliente vê"], d.linhaTempo.map(u => [fDH(u.created_at), d.projetos.find(p => p.id === u.projeto_id)?.codigo || u.projeto_id, `${u.titulo || ""}${u.descricao ? " - " + u.descricao : ""}`, u.autor_nome || "—", u.visivel_cliente === false ? "não" : "sim"]), { vazio: "Nenhuma atualização registrada." });

  // ── Comercial ──
  if (gestor && (d.orcamentos.length || d.contratos.length)) {
    titulo("Propostas e contratos (comercial)");
    if (d.orcamentos.length) tabela(["Proposta", "Situação", "Total", "Data"], d.orcamentos.map(o => [o.dados?.titulo || o.dados?.numero || o.id, o.status || "—", fR(o.total), fD(o.created_at)]));
    if (d.contratos.length) tabela(["Contrato", "Atualizado"], d.contratos.map(c => [c.titulo || c.id, fD(c.updated_at)]));
  }

  // ── Índice de anexos (página própria; os anexos começam logo depois) ──
  novaPagina(); titulo("Índice de anexos", "Cada anexo começa com uma folha de identificação. Anexos que não puderam ser incluídos aparecem com o motivo.");
  const inicio = doc.getNumberOfPages() + 1;
  let pg = inicio;
  const idx = anexos.map((a, i) => { const ini = pg; pg += a.bytes ? 1 + (a.paginas || 1) : 1; return [String(i + 1), a.grupo, a.titulo, a.projeto || "—", a.bytes ? `pág. ${ini}` : `não anexado (${a.erro || "erro"})`]; });
  tabela(["#", "Tipo", "Documento", "Projeto", "Página"], idx, { vazio: "Nenhum documento para anexar." });
  return new Uint8Array(doc.output("arraybuffer"));
}

// ── 4. Juntar tudo + rodapé numerado ───────────────────────────────────────
export async function gerarDossie({ cliente, projetosCliente, registros, tarefas, usuarios, gestor, usuarioNome, progresso = () => {} }) {
  const { PDFLib } = await libs();
  const { PDFDocument, StandardFonts, rgb } = PDFLib;
  const d = await coletarDossie({ projetosCliente, registros, tarefas, usuarios, gestor, progresso });
  const anexos = await coletarAnexos(d, progresso);
  // conta páginas de cada anexo antes (para o índice)
  for (const a of anexos) if (a.bytes) { try { a.pdf = await PDFDocument.load(a.bytes, { ignoreEncryption: true }); a.paginas = a.pdf.getPageCount(); } catch (e) { a.erro = "PDF ilegível: " + e.message; a.bytes = null; } }
  progresso("Montando o relatório…");
  const rel = await montarRelatorioPdf(d, { cliente, gestor, usuarioNome, anexos });
  progresso("Juntando os anexos…");
  const final = await PDFDocument.load(rel);
  const fonte = await final.embedFont(StandardFonts.Helvetica), negr = await final.embedFont(StandardFonts.HelveticaBold);
  const L = s => T(s).replace(/[^\u0020-\u00ff]/g, "");
  for (const [i, a] of anexos.entries()) {
    if (!a.bytes) continue;
    const sep = final.addPage([595.28, 841.89]);
    sep.drawRectangle({ x: 0, y: 0, width: 595.28, height: 841.89, color: rgb(10 / 255, 37 / 255, 87 / 255) });
    sep.drawText(L(`ANEXO ${i + 1}`), { x: 46, y: 560, size: 14, font: negr, color: rgb(.62, .74, .92) });
    sep.drawText(L(a.grupo), { x: 46, y: 528, size: 26, font: negr, color: rgb(1, 1, 1) });
    L(a.titulo).match(/.{1,60}(\s|$)/g)?.slice(0, 4).forEach((ln, k) => sep.drawText(ln.trim(), { x: 46, y: 494 - k * 20, size: 15, font: fonte, color: rgb(1, 1, 1) }));
    sep.drawText(L(`Projeto: ${a.projeto || "-"}  ·  ${a.paginas} página(s)`), { x: 46, y: 400, size: 11, font: fonte, color: rgb(.75, .82, .92) });
    try { (await final.copyPages(a.pdf, a.pdf.getPageIndices())).forEach(pg => final.addPage(pg)); }
    catch (e) { sep.drawText(L("Não foi possível anexar o arquivo: " + e.message).slice(0, 90), { x: 46, y: 370, size: 10, font: fonte, color: rgb(1, .8, .8) }); }
  }
  const total = final.getPageCount();
  final.getPages().forEach((pg, i) => {
    if (i === 0) return;
    const { width } = pg.getSize();
    const txt = L(`Dossiê do cliente ${cliente} · WM Engenharia Integrada · página ${i + 1} de ${total}`).slice(0, 120);
    pg.drawText(txt, { x: Math.max(20, (width - fonte.widthOfTextAtSize(txt, 7.5)) / 2), y: 12, size: 7.5, font: fonte, color: rgb(.45, .5, .58) });
  });
  final.setTitle(L(`Dossiê final do cliente - ${cliente}`)); final.setAuthor("WM Engenharia Integrada"); final.setCreator("Sistema WM");
  const bytes = await final.save();
  return { blob: new Blob([bytes], { type: "application/pdf" }), paginas: total, anexos, nome: `Dossie_WM_${L(cliente).replace(/[^\w-]+/g, "_").slice(0, 60)}_${new Date().toISOString().slice(0, 10)}.pdf` };
}
