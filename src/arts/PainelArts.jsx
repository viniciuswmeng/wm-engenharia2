// Projetos → ARTs: controle de quais ARTs já foram emitidas, por projeto e disciplina.
// Projeto concluído sem ART (com PDF) gera alerta todo dia até registrar; a ART emitida aparece no Portal do Cliente.
import { useEffect, useMemo, useState } from "react";
import { MAX_MB, dispensarArt, excluirArt, faltaTabelaArts, linkPdf, listarArts, mudarVisibilidade, registrarArt, registrarNaLinhaDoTempo } from "./dados.js";
import { concluido, disciplinasArt, situacaoArts } from "./regras.js";
import { disciplinasParaProjeto, lerArt, sugerirProjetos } from "./lerArt.js";
import { nomeDisciplina } from "./nomes.js";

const K = { mar: "#0a2557", azul: "#1565d8", tx: "#0f1f3d", sub: "#6b7a90", borda: "#e6ecf4", fundo: "#f3f6fb", verde: "#15803d", verm: "#be123c", ambar: "#b45309" };
const btn = (tipo = "sec", x = {}) => ({ display: "inline-flex", alignItems: "center", gap: 6, borderRadius: 9, padding: "7px 12px", fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap",
  ...(tipo === "pri" ? { background: K.azul, color: "#fff", border: "none" } : tipo === "perigo" ? { background: "#fff", color: K.verm, border: "1px solid #fecdd3" } : { background: "#fff", color: K.mar, border: `1px solid ${K.borda}` }), ...x });
const inp = { border: `1px solid ${K.borda}`, borderRadius: 8, padding: "7px 10px", fontSize: 13.5, fontFamily: "inherit", color: K.tx, background: "#fff", width: "100%", boxSizing: "border-box" };
const rot = { fontSize: 11, fontWeight: 800, color: K.sub, textTransform: "uppercase", letterSpacing: .4, display: "block", marginBottom: 4 };
const fmtD = d => (d ? String(d).slice(0, 10).split("-").reverse().join("/") : "—");
const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

export default function PainelArts({ projetos, usuarios, usuarioAtual }) {
  const [arts, setArts] = useState(null);
  const [semTabela, setSemTabela] = useState(false);
  const [filtro, setFiltro] = useState("pendentes");
  const [busca, setBusca] = useState("");
  const [aberto, setAberto] = useState(null);
  const [sel, setSel] = useState([]);
  const [msg, setMsg] = useState(null);
  const [fila, setFila] = useState([]);        // PDFs de ART arrastados, um por vez para conferir
  const [leitura, setLeitura] = useState(null); // { file, dados } | { file, lendo } | { file, erro }
  const [sobre, setSobre] = useState(false);
  const gestor = ["admin", "gestor"].includes(usuarioAtual?.perfil);
  const avisar = (t, ok = true) => { setMsg({ t, ok }); setTimeout(() => setMsg(null), ok ? 6000 : 14000); };
  const carregar = async () => { try { setArts(await listarArts()); setSemTabela(false); } catch (e) { if (faltaTabelaArts(e)) setSemTabela(true); else avisar(e.message, false); setArts([]); } };
  // eslint-disable-next-line react-hooks/set-state-in-effect, react-hooks/exhaustive-deps -- carrega ao abrir
  useEffect(() => { carregar(); }, []);
  // vindo do sino/aviso: abre o projeto
  useEffect(() => {
    const ir = () => { const id = window.__wmArtFoco; if (!id) return; window.__wmArtFoco = null; setFiltro("todos"); setBusca(""); setAberto(id); setTimeout(() => document.getElementById("art-" + id)?.scrollIntoView({ behavior: "smooth", block: "center" }), 200); };
    ir(); window.addEventListener("wm-art-foco", ir);
    return () => window.removeEventListener("wm-art-foco", ir);
  }, []);

  const linhas = useMemo(() => (projetos || []).filter(p => p && p.id && String(p.status || "").toUpperCase() !== "CANCELADO").map(p => {
    const sit = situacaoArts(p, arts || []), conc = concluido(p);
    return { p, sit, conc, pend: conc ? sit.filter(s => !s.ok).length : 0, okN: sit.filter(s => s.ok).length };
  }), [projetos, arts]);
  const cont = useMemo(() => ({
    pendentes: linhas.filter(l => l.pend).length,
    andamento: linhas.filter(l => !l.conc).length,
    emdia: linhas.filter(l => l.conc && !l.pend).length,
    todos: linhas.length,
  }), [linhas]);
  const visiveis = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return linhas.filter(l => (filtro === "pendentes" ? l.pend : filtro === "andamento" ? !l.conc : filtro === "emdia" ? l.conc && !l.pend : true)
      && (!q || `${l.p.codigo} ${l.p.cliente} ${l.p.id}`.toLowerCase().includes(q)))
      .sort((a, b) => b.pend - a.pend || String(b.p.dataEntregaReal || "").localeCompare(String(a.p.dataEntregaReal || "")) || String(b.p.codigo).localeCompare(String(a.p.codigo)));
  }, [linhas, filtro, busca]);

  // fila de PDFs arrastados: lê o próximo quando não há nenhum em conferência
  useEffect(() => {
    if (leitura || !fila.length) return;
    const [file, ...resto] = fila;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- pega o próximo PDF da fila
    setFila(resto); setLeitura({ file, lendo: true });
    lerArt(file).then(dados => setLeitura({ file, dados })).catch(e => setLeitura({ file, erro: "Não consegui ler este PDF (" + (e?.message || e) + "). Use “Registrar ART emitida” no projeto e preencha à mão." }));
  }, [fila, leitura]);
  const receber = files => {
    const pdfs = [...(files || [])].filter(f => /\.pdf$/i.test(f.name) || f.type === "application/pdf");
    if (!pdfs.length) { avisar("Arraste o PDF da ART.", false); return; }
    setFila(f => [...f, ...pdfs].slice(0, 20));
  };

  const dispensarSelecionados = async () => {
    const motivo = window.prompt(`Dispensar a ART de ${sel.length} projeto(s) (todas as disciplinas pendentes).\nUse para projetos antigos já regularizados ou que não precisam de ART.\n\nMotivo:`, "Projeto antigo — ART emitida antes do controle no sistema");
    if (!motivo || !motivo.trim()) return;
    let n = 0;
    try {
      for (const id of sel) {
        const l = linhas.find(x => x.p.id === id); if (!l) continue;
        for (const s of l.sit.filter(x => !x.ok)) { await dispensarArt({ projetoId: id, disciplina: s.disciplina, motivo, por: usuarioAtual?.nome }); n++; }
      }
      avisar(`${n} ART(s) dispensada(s).`);
    } catch (e) { avisar(e.message, false); }
    setSel([]); carregar();
  };

  if (semTabela) return <div style={{ fontSize: 13.5, color: "#92400e", background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 10, padding: "12px 14px" }}>Para ativar o controle de ARTs, rode no Supabase o arquivo <b>supabase/arts.sql</b>.</div>;
  if (!arts) return <div style={{ color: K.sub, fontSize: 13 }}>Carregando…</div>;
  return (
    <div style={{ display: "grid", gap: 14, paddingBottom: 40 }}>
      <div>
        <h1 style={{ margin: 0, color: K.mar, fontSize: 26 }}>Controle de ARTs</h1>
        <div style={{ color: K.sub, fontSize: 13.5, marginTop: 4 }}>Projeto concluído sem ART emitida (com o PDF anexado) gera alerta todo dia. A ART anexada aparece no Portal do Cliente.</div>
      </div>
      {msg && <div role="status" style={{ fontSize: 13, fontWeight: 600, borderRadius: 10, padding: "9px 14px", color: msg.ok ? "#166534" : "#9f1239", background: msg.ok ? "#f0fdf4" : "#fff1f2", border: `1px solid ${msg.ok ? "#bbf7d0" : "#fecdd3"}` }}>{msg.t}</div>}
      <label onDragOver={e => { e.preventDefault(); setSobre(true); }} onDragLeave={() => setSobre(false)} onDrop={e => { e.preventDefault(); setSobre(false); receber(e.dataTransfer.files); }}
        style={{ display: "flex", alignItems: "center", gap: 14, border: `2px dashed ${sobre ? K.azul : "#9fb6d6"}`, background: sobre ? "#eff6ff" : "#fff", borderRadius: 14, padding: "14px 18px", cursor: "pointer" }}>
        <input type="file" accept="application/pdf,.pdf" multiple hidden onChange={e => { receber(e.target.files); e.target.value = ""; }} />
        <span style={{ fontSize: 30 }}>🧾</span>
        <span style={{ flex: 1 }}><b style={{ color: K.mar, fontSize: 15 }}>Arraste aqui o PDF da ART</b> <span style={{ color: K.sub, fontSize: 13 }}>(ou clique para escolher)</span>
          <div style={{ fontSize: 12.5, color: K.sub, marginTop: 2 }}>O sistema lê o número, o responsável, o contratante e as disciplinas, sugere o projeto e você só confere. Pode arrastar várias de uma vez.</div></span>
        {fila.length > 0 && <span style={{ fontSize: 12, color: K.azul, fontWeight: 700 }}>+{fila.length} na fila</span>}
      </label>
      {leitura && <ConferirArt leitura={leitura} linhas={linhas} arts={arts} usuarioAtual={usuarioAtual}
        onFechar={() => setLeitura(null)} onSalvo={t => { avisar(t); setLeitura(null); carregar(); }} avisar={avisar} />}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 10 }}>
        {[["pendentes", "Concluídos sem ART", cont.pendentes, cont.pendentes ? "#dc2626" : K.verde], ["emdia", "Concluídos com ART em dia", cont.emdia, K.verde], ["andamento", "Em andamento", cont.andamento, K.azul]].map(([k, r, n, cor]) => (
          <button key={k} type="button" onClick={() => setFiltro(k)} style={{ textAlign: "left", background: "#fff", border: `1.5px solid ${filtro === k ? cor : K.borda}`, borderRadius: 14, padding: "12px 14px", cursor: "pointer", fontFamily: "inherit" }}>
            <div style={{ fontSize: 28, fontWeight: 800, color: cor }}>{n}</div><div style={{ fontSize: 12.5, color: K.sub, fontWeight: 600 }}>{r}</div>
          </button>))}
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        {[["pendentes", "Pendentes"], ["emdia", "Em dia"], ["andamento", "Em andamento"], ["todos", "Todos"]].map(([k, l]) => <button key={k} type="button" onClick={() => setFiltro(k)} style={btn(filtro === k ? "pri" : "sec", { padding: "5px 10px" })}>{l} <small style={{ opacity: .75 }}>{cont[k]}</small></button>)}
        <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar código ou cliente…" style={{ ...inp, width: 220, flex: "0 1 220px" }} />
        <span style={{ flex: 1 }} />
        {filtro === "pendentes" && visiveis.length > 0 && <>
          <label style={{ fontSize: 12.5, color: K.sub, display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={sel.length === visiveis.length} onChange={e => setSel(e.target.checked ? visiveis.map(l => l.p.id) : [])} />Selecionar todos</label>
          {sel.length > 0 && <button type="button" onClick={dispensarSelecionados} style={btn()}>Dispensar {sel.length} selecionado(s)…</button>}
        </>}
      </div>
      {!visiveis.length && <div style={{ fontSize: 13.5, color: K.sub, background: K.fundo, borderRadius: 10, padding: "12px 14px" }}>{filtro === "pendentes" ? "Nenhuma ART pendente. 👏" : "Nenhum projeto neste filtro."}</div>}
      {visiveis.map(l => (
        <LinhaProjeto key={l.p.id} l={l} aberto={aberto === l.p.id} onAbrir={() => setAberto(a => (a === l.p.id ? null : l.p.id))}
          marcado={sel.includes(l.p.id)} onMarcar={filtro === "pendentes" ? v => setSel(s => (v ? [...s, l.p.id] : s.filter(x => x !== l.p.id))) : null}
          usuarios={usuarios} usuarioAtual={usuarioAtual} gestor={gestor} avisar={avisar} onMudou={carregar} />))}
    </div>
  );
}

function LinhaProjeto({ l, aberto, onAbrir, marcado, onMarcar, usuarios, usuarioAtual, gestor, avisar, onMudou }) {
  const { p, sit, conc, pend } = l;
  return (
    <div id={"art-" + p.id} style={{ background: "#fff", border: `1px solid ${pend ? "#fecaca" : K.borda}`, borderRadius: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", flexWrap: "wrap" }}>
        {onMarcar && <input type="checkbox" aria-label={`Selecionar ${p.codigo}`} checked={marcado} onChange={e => onMarcar(e.target.checked)} />}
        <button type="button" onClick={onAbrir} aria-expanded={aberto} style={{ flex: 1, minWidth: 220, display: "flex", alignItems: "center", gap: 10, border: "none", background: "none", cursor: "pointer", fontFamily: "inherit", textAlign: "left", padding: 0 }}>
          <span style={{ fontSize: 11.5, fontWeight: 700, borderRadius: 20, padding: "2px 9px", whiteSpace: "nowrap", ...(pend ? { background: "#fef2f2", color: "#dc2626" } : conc ? { background: "#f0fdf4", color: K.verde } : { background: "#eff6ff", color: K.azul }) }}>{pend ? `⚠ ${pend} ART pendente${pend > 1 ? "s" : ""}` : conc ? "✓ Em dia" : "Em andamento"}</span>
          <b style={{ color: K.tx, fontSize: 14 }}>{p.codigo || p.id}</b>
          <span style={{ color: K.sub, fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.cliente}</span>
        </button>
        <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
          {sit.map(s => <span key={s.disciplina} title={nomeDisciplina(s.disciplina)} style={{ fontSize: 11.5, fontWeight: 700, borderRadius: 6, padding: "2px 7px", ...(s.ok ? { background: "#f0fdf4", color: K.verde } : conc ? { background: "#fef2f2", color: "#dc2626" } : { background: K.fundo, color: K.sub }) }}>{s.ok ? "✓ " : ""}{s.disciplina}</span>)}
        </div>
        {p.dataEntregaReal && <span style={{ fontSize: 12, color: K.sub }}>concluído {fmtD(p.dataEntregaReal)}</span>}
      </div>
      {aberto && (
        <div style={{ padding: "0 14px 14px", display: "grid", gap: 10 }}>
          {sit.map(s => <Disciplina key={s.disciplina} p={p} s={s} todas={sit} todasArts={sit.flatMap(x => x.arts)} conc={conc} usuarios={usuarios} usuarioAtual={usuarioAtual} gestor={gestor} avisar={avisar} onMudou={onMudou} />)}
        </div>
      )}
    </div>
  );
}

function Disciplina({ p, s, todas, todasArts, conc, usuarios, usuarioAtual, gestor, avisar, onMudou }) {
  const [form, setForm] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const engenheiros = (usuarios || []).filter(u => u.ativo !== false).map(u => u.nome);
  const novo = () => setForm({ numero: "", responsavel: usuarioAtual?.nome || "", data: hoje(), arquivo: null, visivel: true, discs: [s.disciplina] });
  const outrasDa = a => todasArts.filter(x => x.arquivo_caminho && x.arquivo_caminho === a.arquivo_caminho && x.disciplina !== a.disciplina).map(x => x.disciplina);
  const salvar = async () => {
    setOcupado(true);
    try {
      await registrarArt({ projetoId: p.id, disciplinas: form.discs, numero: form.numero, responsavel: form.responsavel, dataEmissao: form.data, arquivo: form.arquivo, visivelCliente: form.visivel, por: usuarioAtual?.nome });
      const nomes = form.discs.map(nomeDisciplina).join(", ");
      if (form.visivel) await registrarNaLinhaDoTempo(p.id, `ART emitida — ${nomes}`, `ART nº ${form.numero.trim()} disponível para download nos documentos do projeto.`, usuarioAtual);
      setForm(null); avisar(`ART de ${nomes} registrada${form.visivel ? " e publicada no Portal do Cliente" : ""}.`); onMudou();
    } catch (e) { avisar(/projeto_arts_completa/.test(e.message || "") ? "Faltou o número ou o PDF." : e.message, false); }
    finally { setOcupado(false); }
  };
  const dispensar = async () => {
    const motivo = window.prompt(`Por que ${nomeDisciplina(s.disciplina)} de ${p.codigo} não precisa de ART?`, "");
    if (!motivo || !motivo.trim()) return;
    try { await dispensarArt({ projetoId: p.id, disciplina: s.disciplina, motivo, por: usuarioAtual?.nome }); avisar("Dispensa registrada."); onMudou(); } catch (e) { avisar(e.message, false); }
  };
  return (
    <div style={{ border: `1px solid ${!s.ok && conc ? "#fecaca" : K.borda}`, borderRadius: 10, padding: 10, background: !s.ok && conc ? "#fffafa" : K.fundo }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <b style={{ color: K.mar, fontSize: 14 }}>{nomeDisciplina(s.disciplina)}</b>
        <span style={{ fontSize: 12, fontWeight: 700, color: s.ok ? K.verde : conc ? "#dc2626" : K.sub }}>{s.ok ? "ART em dia" : conc ? "Falta emitir e anexar a ART" : "Projeto em andamento"}</span>
        <span style={{ flex: 1 }} />
        {!form && <button type="button" onClick={novo} style={btn(!s.ok ? "pri" : "sec")}>+ Registrar ART emitida</button>}
        {!form && !s.ok && <button type="button" onClick={dispensar} style={btn()} title="Quando essa disciplina não precisa de ART">Não precisa de ART…</button>}
      </div>
      {s.arts.map(a => (
        <div key={a.id} style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", background: "#fff", border: `1px solid ${K.borda}`, borderRadius: 8, padding: "7px 10px", marginTop: 8, fontSize: 13 }}>
          {a.situacao === "emitida" ? <>
            <span>🧾 <b>ART nº {a.numero}</b>{a.responsavel ? ` · ${a.responsavel}` : ""} · emitida {fmtD(a.data_emissao)}{outrasDa(a).length > 0 && <small style={{ color: K.azul, fontWeight: 700 }}> · também cobre {outrasDa(a).join(", ")}</small>}</span>
            <span style={{ flex: 1 }} />
            <button type="button" style={btn("sec", { padding: "3px 9px", fontSize: 12 })} onClick={async () => { try { window.open(await linkPdf(a.arquivo_caminho), "_blank", "noopener"); } catch (e) { avisar(e.message, false); } }}>Ver PDF</button>
            <label style={{ fontSize: 12, color: K.sub, display: "flex", gap: 5, alignItems: "center" }}><input type="checkbox" checked={!!a.visivel_cliente} onChange={async e => { try { await mudarVisibilidade(a, e.target.checked); onMudou(); } catch (er) { avisar(er.message, false); } }} />No portal do cliente</label>
          </> : <>
            <span style={{ color: K.sub }}>Dispensada: {a.motivo} <small>({a.criado_por || "—"}, {fmtD(a.created_at)})</small></span>
            <span style={{ flex: 1 }} />
          </>}
          {gestor && <button type="button" style={btn("perigo", { padding: "3px 9px", fontSize: 12 })} onClick={async () => { if (!window.confirm(a.situacao === "emitida" ? `Excluir o registro da ART nº ${a.numero}${outrasDa(a).length ? ` (ela também cobre ${outrasDa(a).join(", ")} — sai de todas)` : ""}? O PDF também é apagado e sai do portal.` : "Desfazer a dispensa?")) return; try { await excluirArt(a); onMudou(); } catch (e) { avisar(e.message, false); } }}>Excluir</button>}
        </div>))}
      {form && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 8, marginTop: 10, background: "#fff", border: `1px solid ${K.borda}`, borderRadius: 10, padding: 10 }}>
          <label><span style={rot}>Número da ART *</span><input value={form.numero} maxLength={40} onChange={e => setForm({ ...form, numero: e.target.value })} placeholder="Ex.: MG20260123456" style={inp} autoFocus /></label>
          <label><span style={rot}>Responsável técnico</span><input value={form.responsavel} maxLength={120} list="arts-eng" onChange={e => setForm({ ...form, responsavel: e.target.value })} style={inp} /><datalist id="arts-eng">{engenheiros.map(n => <option key={n} value={n} />)}</datalist></label>
          <label><span style={rot}>Data de emissão</span><input type="date" value={form.data} onChange={e => setForm({ ...form, data: e.target.value })} style={inp} /></label>
          {todas.length > 1 && <div style={{ gridColumn: "1/-1" }}><span style={rot}>Disciplinas cobertas por esta ART *</span>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{todas.map(t => { const on = form.discs.includes(t.disciplina); return (
              <label key={t.disciplina} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13, border: `1.5px solid ${on ? K.azul : K.borda}`, background: on ? "#eff6ff" : "#fff", borderRadius: 8, padding: "5px 9px", cursor: "pointer" }}>
                <input type="checkbox" checked={on} onChange={e => setForm({ ...form, discs: e.target.checked ? [...form.discs, t.disciplina] : form.discs.filter(x => x !== t.disciplina) })} />
                {nomeDisciplina(t.disciplina)}{t.ok && <small style={{ color: K.verde }}> (já tem)</small>}</label>); })}</div></div>}
          <label style={{ gridColumn: "1/-1" }}><span style={rot}>PDF da ART * (até {MAX_MB} MB)</span><input type="file" accept="application/pdf,.pdf" onChange={e => setForm({ ...form, arquivo: e.target.files?.[0] || null })} style={{ ...inp, padding: 6 }} /></label>
          <label style={{ gridColumn: "1/-1", display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}><input type="checkbox" checked={form.visivel} onChange={e => setForm({ ...form, visivel: e.target.checked })} />Mostrar no Portal do Cliente (o cliente pode baixar o PDF)</label>
          <div style={{ gridColumn: "1/-1", display: "flex", gap: 8 }}>
            <button type="button" disabled={ocupado || !form.numero.trim() || !form.arquivo || !form.discs.length} onClick={salvar} style={btn("pri", { opacity: ocupado || !form.numero.trim() || !form.arquivo ? .6 : 1 })}>{ocupado ? "Enviando…" : "Salvar ART"}</button>
            <button type="button" onClick={() => setForm(null)} style={btn()}>Cancelar</button>
          </div>
        </div>
      )}
    </div>
  );
}

// Aviso na hora em que um projeto vira "concluído" com ART pendente
export function AvisoArtConclusao({ projeto, pendentes, onRegistrar, onFechar }) {
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="avisoArtTit" style={{ position: "fixed", inset: 0, zIndex: 9000, background: "rgba(10,37,87,.6)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div style={{ background: "#fff", borderRadius: 16, maxWidth: 460, width: "100%", padding: 22, boxShadow: "0 30px 80px rgba(0,0,0,.35)", color: K.tx }}>
        <div style={{ fontSize: 34 }}>🧾</div>
        <h2 id="avisoArtTit" style={{ margin: "8px 0 6px", color: K.mar, fontSize: 20 }}>Projeto concluído: emita a ART</h2>
        <p style={{ margin: 0, fontSize: 14, color: K.sub, lineHeight: 1.5 }}><b style={{ color: K.tx }}>{projeto.codigo}</b>{projeto.cliente ? ` · ${projeto.cliente}` : ""} foi marcado como concluído e ainda não tem ART de <b style={{ color: "#dc2626" }}>{pendentes.map(nomeDisciplina).join(", ")}</b>. O sistema vai alertar todo dia até a ART ser registrada com o PDF.</p>
        <div style={{ display: "flex", gap: 8, marginTop: 18, flexWrap: "wrap" }}>
          <button type="button" onClick={onRegistrar} style={btn("pri")} autoFocus>Registrar ART agora</button>
          <button type="button" onClick={onFechar} style={btn()}>Depois</button>
        </div>
      </div>
    </div>
  );
}

// ── Conferência da ART lida do PDF ──
const Info = ({ r, v }) => (v ? <div style={{ fontSize: 13, lineHeight: 1.45 }}><span style={{ color: K.sub }}>{r}: </span><b style={{ color: K.tx, fontWeight: 600 }}>{v}</b></div> : null);
const Alerta = ({ cor = K.ambar, bg = "#fffbeb", children }) => <div style={{ fontSize: 13, fontWeight: 600, color: cor, background: bg, borderRadius: 8, padding: "7px 10px" }}>{children}</div>;
const tituloNome = s => String(s || "").toLowerCase().replace(/(^|\s)(\S)/g, (m, a, b) => a + b.toUpperCase()).replace(/\b(De|Da|Do|Das|Dos|E)\b/g, w => w.toLowerCase());
function ConferirArt({ leitura, linhas, arts, usuarioAtual, onFechar, onSalvo, avisar }) {
  const { file, dados, lendo, erro } = leitura;
  const projetos = useMemo(() => linhas.map(l => l.p), [linhas]);
  const sugestoes = useMemo(() => (dados ? sugerirProjetos(dados, projetos, disciplinasArt) : []), [dados, projetos]);
  const [projId, setProjId] = useState("");
  const [f, setF] = useState(null);
  const [conferi, setConferi] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const urlPdf = useMemo(() => (file ? URL.createObjectURL(file) : ""), [file]);
  useEffect(() => () => { if (urlPdf) URL.revokeObjectURL(urlPdf); }, [urlPdf]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- preenche com o que foi lido do PDF
  useEffect(() => { if (dados) { setProjId(sugestoes[0]?.p.id || ""); setF({ numero: dados.numero, responsavel: tituloNome(dados.responsavel), data: dados.dataRegistro || dados.dataContrato || hoje(), visivel: true, discs: [] }); setConferi(false); } }, [dados]); // eslint-disable-line react-hooks/exhaustive-deps
  const proj = projetos.find(p => p.id === projId) || null;
  const discsProj = proj ? disciplinasArt(proj) : [];
  // eslint-disable-next-line react-hooks/set-state-in-effect -- ao trocar de projeto, marca as disciplinas da ART que existem nele
  useEffect(() => { if (dados && proj) setF(x => (x ? { ...x, discs: disciplinasParaProjeto(dados.disciplinas, disciplinasArt(proj)) } : x)); setConferi(false); }, [projId]); // eslint-disable-line react-hooks/exhaustive-deps
  const sug = sugestoes.find(x => x.p.id === projId);
  const duplicada = dados?.numero ? (arts || []).find(a => a.situacao === "emitida" && String(a.numero).toUpperCase() === dados.numero.toUpperCase()) : null;
  const projDup = duplicada ? projetos.find(p => p.id === duplicada.projeto_id) : null;
  const foraDoProjeto = dados && proj ? dados.disciplinas.filter(d => !discsProj.includes(d) && !(d === "PF" && discsProj.includes("PE"))) : [];
  const pode = proj && f && f.numero.trim() && f.discs.length && conferi && !ocupado;
  const salvar = async () => {
    setOcupado(true);
    try {
      await registrarArt({ projetoId: proj.id, disciplinas: f.discs, numero: f.numero, responsavel: f.responsavel, dataEmissao: f.data, arquivo: file, visivelCliente: f.visivel, por: usuarioAtual?.nome });
      const nomes = f.discs.map(nomeDisciplina).join(", ");
      if (f.visivel) await registrarNaLinhaDoTempo(proj.id, `ART emitida — ${nomes}`, `ART nº ${f.numero.trim()} disponível para download nos documentos do projeto.`, usuarioAtual);
      onSalvo(`ART nº ${f.numero.trim()} registrada em ${proj.codigo} (${nomes})${f.visivel ? " e publicada no Portal do Cliente" : ""}.`);
    } catch (e) { avisar(e.message, false); setOcupado(false); }
  };
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="confArtTit" style={{ position: "fixed", inset: 0, zIndex: 9000, background: "rgba(10,37,87,.6)", display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "4vh 12px", overflowY: "auto" }}>
      <div style={{ background: "#fff", borderRadius: 16, maxWidth: 760, width: "100%", padding: 20, boxShadow: "0 30px 80px rgba(0,0,0,.35)", color: K.tx, display: "grid", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 26 }}>🧾</span>
          <div style={{ flex: 1, minWidth: 0 }}><h2 id="confArtTit" style={{ margin: 0, color: K.mar, fontSize: 19 }}>Conferir ART</h2><div style={{ fontSize: 12.5, color: K.sub, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{file?.name}</div></div>
          {urlPdf && <a href={urlPdf} target="_blank" rel="noreferrer" style={btn()}>Ver PDF</a>}
        </div>
        {lendo && <div style={{ color: K.sub, fontSize: 14, padding: "20px 0" }}>Lendo o PDF…</div>}
        {erro && <><Alerta cor={K.verm} bg="#fff1f2">{erro}</Alerta><div><button type="button" onClick={onFechar} style={btn()}>Fechar</button></div></>}
        {dados && f && <>
          {!dados.ehArt && <Alerta cor={K.verm} bg="#fff1f2">Este PDF não parece uma ART do CREA. Confira tudo com atenção antes de salvar.</Alerta>}
          {duplicada && <Alerta cor={K.verm} bg="#fff1f2">A ART nº {dados.numero} já está registrada{projDup ? ` em ${projDup.codigo}` : ""}. Só salve de novo se for outro projeto coberto pela mesma ART.</Alerta>}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(260px,1fr))", gap: 12 }}>
            <div style={{ background: K.fundo, borderRadius: 12, padding: 12, display: "grid", gap: 4, alignContent: "start" }}>
              <span style={rot}>Lido do PDF</span>
              <Info r="Contratante" v={dados.contratante} />
              {dados.proprietario && dados.proprietario !== dados.contratante && <Info r="Proprietário" v={dados.proprietario} />}
              <Info r="Obra" v={[dados.obraEndereco, [dados.obraCidade, dados.obraUf].filter(Boolean).join("/")].filter(Boolean).join(" · ")} />
              <Info r="Finalidade" v={dados.finalidade} />
              <Info r="Responsável" v={[tituloNome(dados.responsavel), dados.titulo && tituloNome(dados.titulo), dados.registro && `CREA ${dados.registro}`].filter(Boolean).join(" · ")} />
              <Info r="Tipo" v={dados.tipo && tituloNome(dados.tipo)} />
              <Info r="Valor" v={dados.valorArt && `R$ ${dados.valorArt}${dados.valorPago ? ` (pago R$ ${dados.valorPago})` : " — confira o pagamento"}`} />
              <Info r="Chave de autenticidade" v={dados.chave} />
              {dados.atividades.length > 0 && <div style={{ fontSize: 12, color: K.sub, marginTop: 4 }}><b>Atividades:</b><ul style={{ margin: "2px 0 0", paddingLeft: 16 }}>{dados.atividades.slice(0, 10).map((a, i) => <li key={i}>{a.replace(/^\d+\s*-\s*/, "")}</li>)}</ul></div>}
            </div>
            <div style={{ display: "grid", gap: 8, alignContent: "start" }}>
              <label><span style={rot}>Projeto *</span>
                <select value={projId} onChange={e => setProjId(e.target.value)} style={inp}>
                  <option value="">— escolha o projeto —</option>
                  {sugestoes.length > 0 && <optgroup label="Sugeridos pela ART">{sugestoes.slice(0, 6).map(x => <option key={x.p.id} value={x.p.id}>{x.p.codigo} · {x.p.cliente}</option>)}</optgroup>}
                  <optgroup label="Todos os projetos">{[...projetos].sort((a, b) => String(a.codigo).localeCompare(String(b.codigo))).map(p => <option key={p.id} value={p.id}>{p.codigo} · {p.cliente}</option>)}</optgroup>
                </select></label>
              {proj && (sug?.nomeOk
                ? <div style={{ fontSize: 12.5, color: K.verde, fontWeight: 600 }}>✓ {sug.motivos.join(" · ")}</div>
                : <Alerta>O contratante “{dados.contratante || dados.proprietario || "—"}” não aparece no cliente deste projeto ({proj.cliente}). Confirme se é o projeto certo.</Alerta>)}
              {!sugestoes.length && <div style={{ fontSize: 12.5, color: K.sub }}>Nenhum projeto com o nome do contratante — escolha na lista.</div>}
              <label><span style={rot}>Número da ART *</span><input value={f.numero} maxLength={40} onChange={e => setF({ ...f, numero: e.target.value })} style={inp} /></label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 150px", gap: 8 }}>
                <label><span style={rot}>Responsável técnico</span><input value={f.responsavel} maxLength={120} onChange={e => setF({ ...f, responsavel: e.target.value })} style={inp} /></label>
                <label><span style={rot}>Registrada em</span><input type="date" value={f.data} onChange={e => setF({ ...f, data: e.target.value })} style={inp} /></label>
              </div>
              {proj && <div><span style={rot}>Disciplinas cobertas *</span>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{discsProj.map(d => { const on = f.discs.includes(d); return (
                  <label key={d} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13, border: `1.5px solid ${on ? K.azul : K.borda}`, background: on ? "#eff6ff" : "#fff", borderRadius: 8, padding: "5px 9px", cursor: "pointer" }}>
                    <input type="checkbox" checked={on} onChange={e => setF({ ...f, discs: e.target.checked ? [...f.discs, d] : f.discs.filter(x => x !== d) })} />{nomeDisciplina(d)}</label>); })}</div>
                {dados.disciplinas.includes("PF") && discsProj.includes("PE") && !discsProj.includes("PF") && <div style={{ fontSize: 12, color: K.sub, marginTop: 4 }}>Fundação da ART entra no Projeto Estrutural.</div>}
                {foraDoProjeto.length > 0 && <div style={{ fontSize: 12, color: K.ambar, marginTop: 4 }}>A ART também cita {foraDoProjeto.map(nomeDisciplina).join(", ")}, que não está na equipe deste projeto.</div>}
                {!f.discs.length && <div style={{ fontSize: 12, color: K.verm, marginTop: 4 }}>Marque as disciplinas que esta ART cobre.</div>}
              </div>}
              <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}><input type="checkbox" checked={f.visivel} onChange={e => setF({ ...f, visivel: e.target.checked })} />Mostrar no Portal do Cliente</label>
            </div>
          </div>
          <label style={{ display: "flex", gap: 10, alignItems: "flex-start", fontSize: 14, fontWeight: 700, color: conferi ? K.verde : K.mar, background: conferi ? "#f0fdf4" : "#f8fafc", border: `1.5px solid ${conferi ? "#bbf7d0" : K.borda}`, borderRadius: 10, padding: "10px 12px", cursor: "pointer" }}>
            <input type="checkbox" checked={conferi} disabled={!proj} onChange={e => setConferi(e.target.checked)} style={{ marginTop: 3 }} />
            <span>Conferi: é o projeto certo{proj ? ` (${proj.codigo})` : ""} e os dados batem com a ART.</span></label>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
            <button type="button" onClick={onFechar} style={btn()}>Cancelar</button>
            <button type="button" disabled={!pode} onClick={salvar} style={btn("pri", { opacity: pode ? 1 : .55 })}>{ocupado ? "Salvando…" : "Confirmar e salvar ART"}</button>
          </div>
        </>}
      </div>
    </div>
  );
}
