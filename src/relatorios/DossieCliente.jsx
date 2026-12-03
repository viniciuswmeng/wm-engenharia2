// Relatórios → Dossiê do cliente: escolhe o cliente e gera o PDF único de arquivo.
import { useMemo, useState } from "react";
import { chaveCliente, gerarDossie } from "./dossie.js";

const K = { mar: "#0a2557", azul: "#1565d8", tx: "#0f1f3d", sub: "#5f6f86", borda: "#dfe6f0", fundo: "#f5f7fb", verde: "#15803d", ambar: "#b45309" };
const concluido = p => ["CONCLUÍDO", "CONCLUIDO"].includes(String(p.status || "").toUpperCase()) || !!p.dataEntregaReal;
const baixar = (blob, nome) => { const u = URL.createObjectURL(blob), a = document.createElement("a"); a.href = u; a.download = nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 10000); };

export default function DossieCliente({ projetos, usuarios, registros, tarefas, usuarioAtual }) {
  const gestor = ["admin", "gestor"].includes(usuarioAtual?.perfil);
  const [busca, setBusca] = useState("");
  const [chave, setChave] = useState("");
  const [rodando, setRodando] = useState(false);
  const [log, setLog] = useState([]);
  const [res, setRes] = useState(null);
  const [erro, setErro] = useState("");

  const clientes = useMemo(() => {
    const m = new Map();
    projetos.filter(p => p.cliente && String(p.status || "").toUpperCase() !== "CANCELADO").forEach(p => {
      const k = chaveCliente(p.cliente);
      const c = m.get(k) || { chave: k, nome: p.cliente, projetos: [] };
      c.projetos.push(p); m.set(k, c);
    });
    return [...m.values()].map(c => ({ ...c, concl: c.projetos.filter(concluido).length, ultima: c.projetos.map(p => p.dataEntregaReal).filter(Boolean).sort().slice(-1)[0] || "" }))
      .sort((a, b) => (b.concl === b.projetos.length) - (a.concl === a.projetos.length) || String(b.ultima).localeCompare(String(a.ultima)) || a.nome.localeCompare(b.nome));
  }, [projetos]);
  const lista = clientes.filter(c => !busca.trim() || `${c.nome} ${c.projetos.map(p => p.codigo).join(" ")}`.toLowerCase().includes(busca.trim().toLowerCase()));
  const sel = clientes.find(c => c.chave === chave);
  const todosConc = sel && sel.concl === sel.projetos.length;

  const gerar = async () => {
    if (!sel) return;
    if (!todosConc && !window.confirm(`${sel.projetos.length - sel.concl} projeto(s) de ${sel.nome} ainda não estão concluídos. Gerar o dossiê mesmo assim?`)) return;
    setRodando(true); setErro(""); setRes(null); setLog([]);
    try {
      const r = await gerarDossie({ cliente: sel.nome, projetosCliente: sel.projetos, registros, tarefas, usuarios, gestor, usuarioNome: usuarioAtual?.nome, progresso: t => setLog(l => [...l.slice(-6), t]) });
      setRes(r); baixar(r.blob, r.nome);
    } catch (e) { setErro("Não foi possível gerar o dossiê: " + (e?.message || e)); }
    finally { setRodando(false); }
  };

  const campo = { border: "1px solid #d9e2ee", borderRadius: 10, padding: "9px 12px", fontSize: 14, width: "100%", background: "#fff", color: K.tx, boxSizing: "border-box" };
  return (
    <div style={{ display: "flex", gap: 20, alignItems: "flex-start", flexWrap: "wrap" }}>
      <div style={{ flex: "1 1 320px", maxWidth: 420, background: "#fff", border: `1px solid ${K.borda}`, borderRadius: 14, padding: 16, display: "grid", gap: 10 }}>
        <b style={{ color: K.mar, fontSize: 15 }}>Cliente</b>
        <input style={campo} placeholder="Buscar cliente ou código…" value={busca} onChange={e => setBusca(e.target.value)} />
        <div role="listbox" aria-label="Clientes" style={{ maxHeight: 440, overflowY: "auto", display: "grid", gap: 6 }}>
          {lista.map(c => { const ok = c.concl === c.projetos.length, on = c.chave === chave; return (
            <button key={c.chave} type="button" role="option" aria-selected={on} onClick={() => { setChave(c.chave); setRes(null); setErro(""); }}
              style={{ textAlign: "left", border: `1.5px solid ${on ? K.azul : K.borda}`, background: on ? "#eff6ff" : "#fff", borderRadius: 10, padding: "9px 11px", cursor: "pointer", fontFamily: "inherit" }}>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <b style={{ flex: 1, color: K.tx, fontSize: 13.5 }}>{c.nome}</b>
                <span style={{ fontSize: 11, fontWeight: 700, borderRadius: 20, padding: "2px 8px", ...(ok ? { background: "#f0fdf4", color: K.verde } : { background: "#fffbeb", color: K.ambar }) }}>{ok ? "Todos concluídos" : `${c.concl}/${c.projetos.length} concluídos`}</span>
              </div>
              <div style={{ fontSize: 12, color: K.sub, marginTop: 2 }}>{c.projetos.map(p => p.codigo).join(" · ")}</div>
            </button>); })}
          {!lista.length && <div style={{ fontSize: 13, color: K.sub }}>Nenhum cliente encontrado.</div>}
        </div>
      </div>

      <div style={{ flex: "2 1 440px", background: "#fff", border: `1px solid ${K.borda}`, borderRadius: 14, padding: 20, display: "grid", gap: 12 }}>
        <h2 style={{ margin: 0, color: K.mar, fontSize: 20 }}>Dossiê final do cliente</h2>
        <p style={{ margin: 0, fontSize: 13.5, color: K.sub, lineHeight: 1.55 }}>Um PDF único com tudo o que o sistema tem sobre os projetos do cliente, para salvar na pasta do Drive. Assim fica guardado mesmo se o sistema sair do ar um dia.</p>
        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: K.tx, lineHeight: 1.7 }}>
          <li>Dados de cada projeto: equipe, prazos, revisões, pausas, horas, tarefas{gestor ? ", financeiro e propostas" : ""}</li>
          <li>Projetos entregues em cartões com <b>link clicável e QR code</b> (os arquivos não são anexados)</li>
          <li>ARTs, contrato, termos e atas assinados — <b>os PDFs vão anexados no final</b>, com índice</li>
          <li>Cadastro e briefing do cliente, atas de reunião, histórico da obra e linha do tempo</li>
        </ul>
        {sel ? (
          <div style={{ background: K.fundo, borderRadius: 12, padding: "12px 14px", fontSize: 13.5 }}>
            <b style={{ color: K.mar }}>{sel.nome}</b> · {sel.projetos.length} projeto(s): {sel.projetos.map(p => p.codigo).join(", ")}
            {!todosConc && <div style={{ color: K.ambar, fontWeight: 600, marginTop: 4 }}>⚠ {sel.projetos.length - sel.concl} projeto(s) ainda não concluído(s). O dossiê costuma ser gerado quando tudo foi entregue.</div>}
          </div>
        ) : <div style={{ fontSize: 13.5, color: K.sub }}>Escolha o cliente à esquerda.</div>}
        <div><button type="button" disabled={!sel || rodando} onClick={gerar}
          style={{ border: "none", background: K.azul, color: "#fff", borderRadius: 10, padding: "11px 18px", fontWeight: 700, fontSize: 14.5, cursor: sel && !rodando ? "pointer" : "default", opacity: sel && !rodando ? 1 : .55, fontFamily: "inherit" }}>
          {rodando ? "Gerando…" : "Gerar dossiê em PDF"}</button></div>
        {rodando && <div role="status" style={{ fontSize: 12.5, color: K.sub, background: K.fundo, borderRadius: 8, padding: "8px 10px" }}>{log.map((l, i) => <div key={i}>{l}</div>)}</div>}
        {erro && <div role="alert" style={{ fontSize: 13, fontWeight: 600, color: "#9f1239", background: "#fff1f2", borderRadius: 8, padding: "8px 10px" }}>{erro}</div>}
        {res && (
          <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 10, padding: "10px 12px", fontSize: 13.5, color: "#166534", display: "grid", gap: 6 }}>
            <b>Dossiê gerado: {res.nome} ({res.paginas} páginas)</b>
            <span>{res.anexos.filter(a => a.bytes).length} documento(s) anexado(s){res.anexos.some(a => !a.bytes) ? ` · ${res.anexos.filter(a => !a.bytes).length} não puderam ser anexados (veja o índice no PDF)` : ""}.</span>
            <span>Salve o arquivo na pasta do cliente no Google Drive.</span>
            <div><button type="button" onClick={() => baixar(res.blob, res.nome)} style={{ border: "1px solid #bbf7d0", background: "#fff", color: "#166534", borderRadius: 8, padding: "6px 12px", fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>Baixar de novo</button></div>
          </div>
        )}
      </div>
    </div>
  );
}
