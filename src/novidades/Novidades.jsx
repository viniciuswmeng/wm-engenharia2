// Tela de abertura com novidades e avisos (equipe). Aparece ao entrar quando há item não visto.
import { useEffect, useState } from "react";
import { ativas, marcarVistas, naoVistas } from "./lista.js";

const CSS = `
@keyframes wmNovFundo { from { opacity: 0 } to { opacity: 1 } }
@keyframes wmNovCartao { from { opacity: 0; transform: translateY(28px) scale(.96) } to { opacity: 1; transform: none } }
@keyframes wmNovLogo { 0% { opacity: 0; transform: scale(.6) rotate(-8deg) } 60% { opacity: 1; transform: scale(1.08) } 100% { transform: scale(1) } }
@keyframes wmNovItem { from { opacity: 0; transform: translateX(26px) } to { opacity: 1; transform: none } }
@keyframes wmNovBrilho { 0%,100% { opacity: .35 } 50% { opacity: .8 } }
@media (prefers-reduced-motion: reduce) { .wm-nov * { animation: none !important } }
`;

function Copiar({ rotulo, valor }) {
  const [ok, setOk] = useState(false);
  return (
    <div style={{ marginTop: 12, background: "#f1f5fb", border: "1px solid #dbe5f3", borderRadius: 10, padding: "9px 10px", display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
      <span style={{ fontSize: 12, fontWeight: 700, color: "#6b7a90" }}>{rotulo}</span>
      <code style={{ flex: 1, minWidth: 160, fontSize: 12.5, color: "#0a2557", wordBreak: "break-all" }}>{valor}</code>
      <button type="button" onClick={() => { navigator.clipboard?.writeText(valor).then(() => { setOk(true); setTimeout(() => setOk(false), 1800); }); }}
        style={{ border: 0, background: "#0a2557", color: "#fff", borderRadius: 7, padding: "5px 11px", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>{ok ? "Copiado ✓" : "Copiar"}</button>
    </div>
  );
}

// todas=true: abre com todas as novidades ativas (botão "Novidades"); senão só as não vistas
export default function Novidades({ email, todas = false, aoFechar }) {
  const [itens] = useState(() => (todas ? ativas() : naoVistas(email)));
  const [i, setI] = useState(0);
  const fechar = () => { marcarVistas(email, itens.map(n => n.id)); aoFechar?.(); };
  useEffect(() => {
    const k = e => { if (e.key === "Escape") fechar(); if (e.key === "ArrowRight") setI(x => Math.min(x + 1, itens.length - 1)); if (e.key === "ArrowLeft") setI(x => Math.max(x - 1, 0)); };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  });
  if (!itens.length) { if (todas) aoFechar?.(); return null; }
  const n = itens[i], ultimo = i === itens.length - 1, aviso = n.tipo === "aviso";
  return (
    <div className="wm-nov" role="dialog" aria-modal="true" aria-label="Novidades do sistema"
      style={{ position: "fixed", inset: 0, zIndex: 9000, background: "rgba(6,21,54,.72)", backdropFilter: "blur(4px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, animation: "wmNovFundo .35s ease both", fontFamily: "Inter, 'Segoe UI', sans-serif" }}>
      <style>{CSS}</style>
      <div style={{ width: "min(560px, 100%)", maxHeight: "92dvh", overflow: "auto", background: "#fff", borderRadius: 22, boxShadow: "0 30px 80px rgba(0,0,0,.35)", animation: "wmNovCartao .5s cubic-bezier(.2,.8,.2,1) .1s both" }}>
        <div style={{ position: "relative", background: "linear-gradient(120deg,#0a2557,#143a7a)", padding: "22px 24px 18px", color: "#fff", overflow: "hidden" }}>
          <div aria-hidden="true" style={{ position: "absolute", right: -60, top: -60, width: 200, height: 200, borderRadius: "50%", border: "2px solid rgba(255,255,255,.12)", animation: "wmNovBrilho 3s ease-in-out infinite" }} />
          <div aria-hidden="true" style={{ position: "absolute", right: -20, top: -20, width: 120, height: 120, borderRadius: "50%", border: "2px solid rgba(255,255,255,.12)" }} />
          <img src="/Logo_Branco.png" alt="WM Engenharia" style={{ height: 34, animation: "wmNovLogo .7s ease .25s both" }} />
          <div style={{ marginTop: 10, fontSize: 12, fontWeight: 700, letterSpacing: 2, textTransform: "uppercase", color: "#8fb4f0" }}>Novidades do sistema</div>
          <div style={{ display: "flex", gap: 5, marginTop: 10 }}>
            {itens.map((x, k) => <button key={x.id} type="button" aria-label={`Item ${k + 1}`} onClick={() => setI(k)}
              style={{ height: 5, flex: 1, border: 0, borderRadius: 3, cursor: "pointer", background: k <= i ? "#fff" : "rgba(255,255,255,.25)", transition: "background .3s" }} />)}
          </div>
        </div>
        <div key={n.id} style={{ padding: "22px 24px 8px", animation: "wmNovItem .45s ease both" }}>
          <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
            <span style={{ fontSize: 30, width: 54, height: 54, borderRadius: 14, display: "flex", alignItems: "center", justifyContent: "center", background: aviso ? "#fff4e5" : "#eaf2ff", flex: "none" }}>{n.icone}</span>
            <div>
              <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: 1.5, textTransform: "uppercase", color: aviso ? "#c2410c" : "#1565d8" }}>{aviso ? "Aviso" : "Novidade"}</span>
              <h2 style={{ margin: "2px 0 0", fontSize: 21, lineHeight: 1.2, color: "#0f1f3d" }}>{n.titulo}</h2>
            </div>
          </div>
          <p style={{ margin: "14px 0 0", fontSize: 14.5, lineHeight: 1.55, color: "#334155" }}>{n.texto}</p>
          {n.pontos?.length > 0 && <ul style={{ margin: "10px 0 0", paddingLeft: 20, fontSize: 13.5, lineHeight: 1.55, color: "#334155" }}>{n.pontos.map((p, k) => <li key={k} style={{ marginTop: 4 }}>{p}</li>)}</ul>}
          {n.copiar && <Copiar rotulo={n.copiar.rotulo} valor={typeof n.copiar.valor === "function" ? n.copiar.valor() : n.copiar.valor} />}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "16px 24px 20px" }}>
          <span style={{ flex: 1, fontSize: 12.5, color: "#6b7a90" }}>{i + 1} de {itens.length}</span>
          {i > 0 && <button type="button" onClick={() => setI(i - 1)} style={{ border: "1px solid #dbe5f3", background: "#fff", borderRadius: 9, padding: "8px 14px", cursor: "pointer", fontFamily: "inherit", fontWeight: 600, color: "#0a2557" }}>Voltar</button>}
          {!ultimo && <button type="button" onClick={fechar} style={{ border: 0, background: "none", color: "#6b7a90", cursor: "pointer", fontFamily: "inherit", fontSize: 13 }}>Pular</button>}
          <button type="button" autoFocus onClick={() => (ultimo ? fechar() : setI(i + 1))} style={{ border: 0, background: "#0a2557", color: "#fff", borderRadius: 9, padding: "8px 18px", cursor: "pointer", fontFamily: "inherit", fontWeight: 700 }}>{ultimo ? "Entendi" : "Próximo"}</button>
        </div>
      </div>
    </div>
  );
}
