// Apresentação animada do modelo 3D (alternativa ao visualizador técnico).
// Visual de maquete: cores de concreto/terreno/água, sombras, transições de câmera entre vistas,
// volta 360°, animação de construção, tour automático, camadas, transparência, corte por altura e etiquetas.
// Usada no link do cliente (/modelo/:token quando o modelo está em "Apresentação animada")
// e pela equipe para configurar a apresentação (editavel).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { criarVisualizador, PALETA_APRES } from "./motor.js";
import { hex } from "./categorias.js";

const VISTAS_PADRAO = [
  { id: "iso", nome: "Geral" }, { id: "frente", nome: "Frente" }, { id: "direita", nome: "Lateral direita" }, { id: "fundos", nome: "Fundos" },
  { id: "esquerda", nome: "Lateral esquerda" }, { id: "iso2", nome: "Geral (oposta)" }, { id: "baixo", nome: "Por baixo" }, { id: "topo", nome: "Planta" },
];
const uid = () => Math.random().toString(36).slice(2, 9);
const configVazia = () => ({ modo: "animada", titulo: "", subtitulo: "", nota: "", vistas: [], etiquetas: [], ocultas: [], transparencia: {} });

const S = {
  painel: { position: "absolute", left: 16, top: 16, width: 310, maxHeight: "calc(100% - 32px)", overflow: "auto", background: "rgba(255,255,255,.92)", backdropFilter: "blur(10px)", border: "1px solid #d3d8de", borderRadius: 14, padding: "16px 16px 12px", boxShadow: "0 10px 30px rgba(0,0,0,.12)", color: "#1b1f24", zIndex: 3 },
  h2: { fontSize: 12.5, fontWeight: 700, margin: "14px 0 6px", color: "#5b636d", textTransform: "uppercase", letterSpacing: .4 },
  bt: on => ({ font: "inherit", fontSize: 13.5, minHeight: 36, padding: "0 11px", borderRadius: 9, border: `1px solid ${on ? "#1565d8" : "#d3d8de"}`, background: on ? "#e8f0fd" : "#fff", color: on ? "#0a3d91" : "#1b1f24", cursor: "pointer", fontWeight: on ? 700 : 500 }),
  lay: { display: "flex", alignItems: "center", gap: 9, minHeight: 32, cursor: "pointer", userSelect: "none", borderRadius: 8, padding: "0 6px", margin: "0 -6px", fontSize: 13.5 },
  campo: { width: "100%", boxSizing: "border-box", border: "1px solid #d3d8de", borderRadius: 8, padding: "7px 9px", fontSize: 13.5, fontFamily: "inherit", color: "#1b1f24", background: "#fff" },
  tag: { position: "absolute", pointerEvents: "none", fontSize: 13, fontWeight: 700, padding: "3px 8px", borderRadius: 6, background: "rgba(20,22,26,.82)", color: "#fff", whiteSpace: "nowrap", transform: "translate(-50%,-130%)", zIndex: 2 },
};

export default function Apresentacao3D({ carregar, config: configInicial, editavel = false, onSalvar, onFechar, linkTecnico, cabecalho }) {
  const caixa = useRef(null), viz = useRef(null), tagsRef = useRef({});
  const [cfg, setCfg] = useState(() => ({ ...configVazia(), ...(configInicial || {}) }));
  const [status, setStatus] = useState("Carregando modelo…");
  const [cats, setCats] = useState([]);
  const [ocultas, setOcultas] = useState(() => new Set(configInicial?.ocultas || []));
  const [transp, setTransp] = useState(() => ({ ...(configInicial?.transparencia || {}) }));
  const [catTransp, setCatTransp] = useState("");
  const [corte, setCorte] = useState(100);
  const [lim, setLim] = useState({ min: -5, max: 5, auto: 0 });
  const [terreno, setTerrenoSt] = useState(() => {
    const t = configInicial?.terreno || {};
    return { ativo: t.ativo !== false, nivel: Number.isFinite(Number(t.nivel)) && t.nivel !== null ? Number(t.nivel) : (Number.isFinite(Number(configInicial?.nivelTerreno)) && configInicial?.nivelTerreno !== null ? Number(configInicial.nivelTerreno) : null), inclinacao: Number(t.inclinacao) || 0, direcao: Number(t.direcao) || 0 };
  });
  const mudarTerreno = o => setTerrenoSt(t => { const n = { ...t, ...o }; viz.current?.setTerreno(n); return n; });
  const [vistaAtiva, setVistaAtiva] = useState("iso");
  const [girando, setGirando] = useState(false);
  const [tour, setTour] = useState(false);
  const [aberto, setAberto] = useState(() => window.innerWidth >= 760);
  const [pegando, setPegando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState("");
  const tourRef = useRef(null);
  const estreita = typeof window !== "undefined" && window.innerWidth < 760;

  const irVista = useCallback((v, animar = true) => {
    const z = viz.current; if (!z) return;
    setVistaAtiva(v.id || v);
    if (v.pos && v.alvo) z.animarCamera(v.pos, v.alvo, animar ? 1100 : 1);
    else z.enquadrar(v.id || v, { animar });
  }, []);

  // monta o visualizador e carrega o(s) modelo(s)
  useEffect(() => {
    const z = criarVisualizador(caixa.current, {}); viz.current = z;
    let vivo = true;
    (async () => {
      try {
        await carregar(z, t => vivo && setStatus(t));
        if (!vivo) return;
        const todas = new Map();
        z.modelos().forEach(m => m.categorias.forEach(c => { const a = todas.get(c.nome); todas.set(c.nome, { ...c, qtd: (a?.qtd || 0) + c.qtd }); }));
        const lista = [...todas.values()].sort((a, b) => b.qtd - a.qtd);
        setCats(lista);
        const oc = new Set(configInicial?.ocultas || []); if (todas.has("Ambientes") && !configInicial?.ocultas) oc.add("Ambientes");
        setOcultas(oc); z.setFiltros({ categorias: [...oc] });
        const tr = { ...(configInicial?.transparencia || {}) }; if (todas.has("Terreno") && tr.Terreno == null) tr.Terreno = 0.15;
        setTransp(tr); Object.entries(tr).forEach(([c, v]) => z.setAlphaCategoria(c, 1 - v));
        setCatTransp(todas.has("Terreno") ? "Terreno" : lista[0]?.nome || "");
        setLim(z.limitesTerreno());
        z.setTerreno(terreno);
        z.setApresentacao(true);
        const inicial = configInicial?.vistas?.[0];
        if (inicial) z.animarCamera(inicial.pos, inicial.alvo, 1); else z.enquadrar("iso");
        setVistaAtiva(inicial?.id || "iso");
        setStatus("");
        if (!editavel) setTimeout(() => vivo && z.construir(5200), 350); // abertura animada para o cliente
      } catch (e) { if (vivo) setStatus("Não foi possível abrir o modelo: " + (e?.message || e)); }
    })();
    return () => { vivo = false; clearInterval(tourRef.current); z.dispose?.(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // etiquetas acompanham a câmera
  useEffect(() => {
    const z = viz.current; if (!z) return undefined;
    const atualizar = () => (cfg.etiquetas || []).forEach(t => {
      const d = tagsRef.current[t.id]; if (!d) return;
      const p = z.projetar(t.p); d.style.display = p.visivel ? "block" : "none"; d.style.left = p.x + "px"; d.style.top = p.y + "px";
    });
    const des = z.aoRenderizar(atualizar); z.redesenhar(); return des;
  }, [cfg.etiquetas, status]);

  const vistas = useMemo(() => [...(cfg.vistas || []).map(v => ({ ...v, propria: true })), ...VISTAS_PADRAO], [cfg.vistas]);

  const pararTour = () => { clearInterval(tourRef.current); tourRef.current = null; setTour(false); };
  const alternarTour = () => {
    const z = viz.current; if (!z) return;
    if (tour) { pararTour(); return; }
    z.setGirar(false); setGirando(false); setTour(true);
    const seq = [...(cfg.vistas || []), ...VISTAS_PADRAO.filter(v => v.id !== "baixo")];
    let i = 0; irVista(seq[0]);
    tourRef.current = setInterval(() => { i = (i + 1) % seq.length; irVista(seq[i]); }, 4200);
  };
  // qualquer arrasto do visitante interrompe o tour
  useEffect(() => {
    const el = caixa.current; if (!el) return undefined;
    const f = () => { if (tourRef.current) pararTour(); };
    el.addEventListener("pointerdown", f); el.addEventListener("wheel", f, { passive: true });
    return () => { el.removeEventListener("pointerdown", f); el.removeEventListener("wheel", f); };
  }, []);

  const alternarCamada = (nome, on) => {
    const n = new Set(ocultas); if (on) n.delete(nome); else n.add(nome);
    setOcultas(n); viz.current?.setFiltros({ categorias: [...n] });
  };
  const mudarTransp = (cat, v) => { const t = { ...transp, [cat]: v }; if (!v) delete t[cat]; setTransp(t); viz.current?.setAlphaCategoria(cat, 1 - v); };
  const mudarCorte = v => { setCorte(v); viz.current?.setCorte(v >= 100 ? null : v / 100); };

  // ── edição (equipe) ──
  const salvarVista = () => {
    const nome = window.prompt("Nome desta vista (ex.: Piscina e casa de máquinas):", ""); if (!nome?.trim()) return;
    const c = viz.current.cameraAtual();
    setCfg(x => ({ ...x, vistas: [...(x.vistas || []), { id: "v" + uid(), nome: nome.trim().slice(0, 40), ...c }].slice(0, 12) }));
  };
  const addEtiqueta = () => {
    setPegando(true); setMsg("Clique no ponto do modelo onde a etiqueta vai ficar.");
    viz.current.pegarPonto(p => {
      setPegando(false); setMsg("");
      if (!p) return;
      const texto = window.prompt("Texto da etiqueta (ex.: Piscina):", ""); if (!texto?.trim()) return;
      setCfg(x => ({ ...x, etiquetas: [...(x.etiquetas || []), { id: "t" + uid(), texto: texto.trim().slice(0, 40), p: p.map(n => Math.round(n * 1000) / 1000) }].slice(0, 20) }));
    });
  };
  const salvar = async () => {
    setSalvando(true); setMsg("");
    try { await onSalvar({ ...cfg, ocultas: [...ocultas], transparencia: transp, terreno }); setMsg("Apresentação salva."); }
    catch (e) { setMsg("Não foi possível salvar: " + (e?.message || e)); }
    finally { setSalvando(false); }
  };

  const nomeVista = vistas.find(v => v.id === vistaAtiva)?.nome;
  return (
    <div style={{ position: "relative", width: "100%", height: "100%", background: "linear-gradient(#dfe7ee, #eef2f5 60%, #e3e8ec)", overflow: "hidden", fontFamily: "'Archivo', system-ui, sans-serif" }}>
      <div ref={caixa} style={{ position: "absolute", inset: 0 }} />
      {(cfg.etiquetas || []).map(t => <div key={t.id} ref={d => { tagsRef.current[t.id] = d; }} style={{ ...S.tag, display: "none" }}>{t.texto}</div>)}
      {status && <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: "#5b636d", fontSize: 15, fontWeight: 600, pointerEvents: "none", zIndex: 4 }}>{status}</div>}
      {msg && <div role="status" style={{ position: "absolute", top: 14, left: "50%", transform: "translateX(-50%)", background: "#0a2557", color: "#fff", borderRadius: 10, padding: "8px 14px", fontSize: 13.5, fontWeight: 600, zIndex: 5 }}>{msg}</div>}

      <aside style={estreita ? { ...S.painel, left: 8, right: 8, top: "auto", bottom: "calc(8px + env(safe-area-inset-bottom, 0px))", width: "auto", maxHeight: aberto ? "55%" : 64 } : S.painel} aria-label="Opções da apresentação">
        {cabecalho}
        <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            {editavel
              ? <input value={cfg.titulo} maxLength={80} onChange={e => setCfg({ ...cfg, titulo: e.target.value })} placeholder="Título (ex.: Residência Gabriela)" style={{ ...S.campo, fontSize: 17, fontWeight: 800 }} />
              : <h1 style={{ fontSize: 22, lineHeight: 1.1, margin: "0 0 4px", fontWeight: 800 }}>{cfg.titulo || "Modelo 3D"}</h1>}
            {editavel
              ? <input value={cfg.subtitulo} maxLength={160} onChange={e => setCfg({ ...cfg, subtitulo: e.target.value })} placeholder="Subtítulo (ex.: Estrutura em concreto armado · bairro)" style={{ ...S.campo, marginTop: 6, fontSize: 12.5 }} />
              : cfg.subtitulo && <p style={{ color: "#5b636d", fontSize: 13, margin: "0 0 4px" }}>{cfg.subtitulo}</p>}
          </div>
          {estreita && <button type="button" onClick={() => setAberto(a => !a)} style={S.bt(false)}>{aberto ? "Fechar" : "Opções"}</button>}
        </div>

        {(aberto || !estreita) && <>
          <h2 style={S.h2}>Vistas</h2>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {vistas.map(v => (
              <span key={v.id} style={{ display: "inline-flex" }}>
                <button type="button" onClick={() => { pararTour(); irVista(v); }} style={S.bt(vistaAtiva === v.id)}>{v.nome}</button>
                {editavel && v.propria && <button type="button" aria-label={`Remover vista ${v.nome}`} onClick={() => setCfg(x => ({ ...x, vistas: x.vistas.filter(y => y.id !== v.id) }))} style={{ ...S.bt(false), padding: "0 8px", marginLeft: 2, color: "#be123c" }}>×</button>}
              </span>))}
          </div>
          {editavel && <button type="button" onClick={salvarVista} style={{ ...S.bt(false), marginTop: 6, width: "100%", borderStyle: "dashed" }}>+ Salvar a vista atual como vista da apresentação</button>}

          <h2 style={S.h2}>Animações</h2>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            <button type="button" onClick={alternarTour} style={S.bt(tour)}>{tour ? "■ Parar tour" : "▶ Tour automático"}</button>
            <button type="button" onClick={() => { pararTour(); const z = viz.current; const g = !z.girando(); z.setGirar(g); setGirando(g); }} style={S.bt(girando)}>⟳ Volta 360°</button>
            <button type="button" onClick={() => { pararTour(); viz.current?.construir(6000); }} style={S.bt(false)}>▲ Construção</button>
          </div>

          <h2 style={S.h2}>Camadas</h2>
          <div>
            {cats.map(c => (
              <label key={c.nome} style={S.lay}>
                <input type="checkbox" checked={!ocultas.has(c.nome)} onChange={e => alternarCamada(c.nome, e.target.checked)} style={{ width: 17, height: 17, accentColor: "#1565d8", margin: 0 }} />
                <span style={{ width: 15, height: 15, borderRadius: 4, flex: "none", border: "1px solid rgba(0,0,0,.15)", background: hex(PALETA_APRES[c.nome] ?? c.cor) }} />
                <span style={{ flex: 1 }}>{c.nome}</span><span style={{ fontSize: 11.5, color: "#8a929c" }}>{c.qtd}</span>
              </label>))}
          </div>

          {cats.length > 0 && <>
            <label style={{ display: "block", fontSize: 12.5, color: "#5b636d", marginTop: 10 }}>Transparência de
              <select value={catTransp} onChange={e => setCatTransp(e.target.value)} style={{ ...S.campo, display: "inline-block", width: "auto", padding: "2px 6px", marginLeft: 6, fontSize: 12.5 }}>
                {cats.map(c => <option key={c.nome} value={c.nome}>{c.nome}</option>)}
              </select></label>
            <input type="range" min="0" max="95" value={Math.round((transp[catTransp] || 0) * 100)} onChange={e => mudarTransp(catTransp, Number(e.target.value) / 100)} aria-label={`Transparência de ${catTransp}`} style={{ width: "100%", accentColor: "#1565d8" }} />
          </>}
          <h2 style={S.h2}>Terreno</h2>
          <label style={S.lay}><input type="checkbox" checked={terreno.ativo} onChange={e => mudarTerreno({ ativo: e.target.checked })} style={{ width: 17, height: 17, accentColor: "#1565d8", margin: 0 }} />
            <span style={{ flex: 1 }}>Terreno do sistema</span><span style={{ fontSize: 11.5, color: "#8a929c" }}>{terreno.ativo ? "ligado" : "desligado"}</span></label>
          {!terreno.ativo && <p style={{ fontSize: 12, color: "#5b636d", margin: "2px 0 6px" }}>Desligado: aparece só a topografia do próprio IFC (camada Terreno), se houver.</p>}
          {terreno.ativo && <>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, color: "#5b636d", marginTop: 6 }} htmlFor="ap-terreno">Nível
              <input type="number" step="0.05" value={(terreno.nivel ?? lim.auto).toFixed(2)} onChange={e => mudarTerreno({ nivel: Number(e.target.value) })} aria-label="Nível do terreno em metros" style={{ ...S.campo, width: 84, padding: "2px 6px", fontSize: 12.5 }} />
              m acima da base{terreno.nivel == null ? " (topo das fundações)" : ""}</label>
            <input id="ap-terreno" type="range" min={lim.min} max={lim.max} step="0.05" value={terreno.nivel ?? lim.auto} onChange={e => mudarTerreno({ nivel: Number(e.target.value) })} style={{ width: "100%", accentColor: "#1565d8" }} />
            <label style={{ display: "block", fontSize: 12.5, color: "#5b636d" }} htmlFor="ap-incl">Inclinação: <b>{terreno.inclinacao.toFixed(1).replace(".", ",")}%</b></label>
            <input id="ap-incl" type="range" min="-40" max="40" step="0.5" value={terreno.inclinacao} onChange={e => mudarTerreno({ inclinacao: Number(e.target.value) })} style={{ width: "100%", accentColor: "#1565d8" }} />
            {terreno.inclinacao !== 0 && <>
              <label style={{ display: "block", fontSize: 12.5, color: "#5b636d" }} htmlFor="ap-dir">Direção da descida: <b>{Math.round(terreno.direcao)}°</b></label>
              <input id="ap-dir" type="range" min="0" max="359" step="1" value={terreno.direcao} onChange={e => mudarTerreno({ direcao: Number(e.target.value) })} style={{ width: "100%", accentColor: "#1565d8" }} />
            </>}
            {(terreno.nivel != null || terreno.inclinacao !== 0) && <button type="button" onClick={() => mudarTerreno({ nivel: null, inclinacao: 0, direcao: 0 })} style={{ ...S.bt(false), minHeight: 28, fontSize: 12, marginBottom: 4 }}>Voltar ao padrão (plano, no topo das fundações)</button>}
          </>}
          <label style={{ display: "block", fontSize: 12.5, color: "#5b636d", marginTop: 6 }} htmlFor="ap-corte">Cortar acima do nível: <b>{corte >= 100 ? "tudo visível" : `${corte}% da altura`}</b></label>
          <input id="ap-corte" type="range" min="0" max="100" value={corte} onChange={e => mudarCorte(Number(e.target.value))} style={{ width: "100%", accentColor: "#1565d8" }} />

          {editavel ? <>
            <h2 style={S.h2}>Etiquetas no modelo</h2>
            {(cfg.etiquetas || []).map(t => (
              <div key={t.id} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, marginBottom: 4 }}>
                <span style={{ flex: 1 }}>{t.texto}</span>
                <button type="button" aria-label={`Remover etiqueta ${t.texto}`} onClick={() => setCfg(x => ({ ...x, etiquetas: x.etiquetas.filter(y => y.id !== t.id) }))} style={{ ...S.bt(false), minHeight: 28, padding: "0 8px", color: "#be123c" }}>×</button>
              </div>))}
            <button type="button" disabled={pegando} onClick={addEtiqueta} style={{ ...S.bt(pegando), width: "100%", borderStyle: "dashed" }}>{pegando ? "Clique no modelo…" : "+ Adicionar etiqueta"}</button>
            <h2 style={S.h2}>Nota para o cliente</h2>
            <textarea rows={3} maxLength={800} value={cfg.nota} onChange={e => setCfg({ ...cfg, nota: e.target.value })} placeholder="Ex.: Modelo preliminar, sem armaduras." style={{ ...S.campo, resize: "vertical" }} />
            <p style={{ fontSize: 12, color: "#5b636d", margin: "8px 0" }}>As camadas desligadas e a transparência ficam salvas como estão agora. A primeira vista salva é a de abertura.</p>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" disabled={salvando} onClick={salvar} style={{ ...S.bt(true), flex: 1, background: "#1565d8", color: "#fff", border: "none" }}>{salvando ? "Salvando…" : "Salvar apresentação"}</button>
              {onFechar && <button type="button" onClick={onFechar} style={S.bt(false)}>Fechar</button>}
            </div>
          </> : <>
            {cfg.nota && <p style={{ fontSize: 12.5, color: "#5b636d", borderTop: "1px solid #d3d8de", marginTop: 12, paddingTop: 9, whiteSpace: "pre-wrap" }}>{cfg.nota}</p>}
            {linkTecnico && <a href={linkTecnico} style={{ display: "inline-block", marginTop: 8, fontSize: 12.5, color: "#1565d8", fontWeight: 600 }}>Abrir o modo técnico (propriedades, medidas)</a>}
          </>}
        </>}
      </aside>
      {!estreita && <div style={{ position: "absolute", right: 16, bottom: 14, fontSize: 12.5, color: "#5b636d", background: "rgba(255,255,255,.9)", padding: "6px 10px", borderRadius: 8, border: "1px solid #d3d8de", zIndex: 2 }}>
        {nomeVista ? <b style={{ color: "#1b1f24" }}>{nomeVista} · </b> : null}Arraste para girar · botão direito para mover · role para aproximar</div>}
    </div>
  );
}
