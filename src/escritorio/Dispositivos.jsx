// Escolha de microfone e câmera durante a chamada (fica guardada neste computador).
import { useEffect, useState } from "react";
import { listarDispositivos, lerDispositivos } from "./tela.js";

const SEL = { maxWidth: 210, minWidth: 0, border: "1px solid rgba(255,255,255,.3)", background: "#13213d", color: "#fff", borderRadius: 8, padding: "6px 8px", fontSize: 12.5, fontFamily: "inherit" };

export default function Dispositivos({ onMic, onCam, comCamera = true, emUso, versao }) {
  const [lista, setLista] = useState({ mics: [], cams: [] });
  const [esc, setEsc] = useState(lerDispositivos);
  const [trocando, setTrocando] = useState("");
  // mostra o aparelho que está REALMENTE em uso na chamada
  useEffect(() => {
    const u = emUso?.(); if (!u) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sincroniza com o aparelho aberto na chamada
    setEsc(x => { const n = { mic: u.mic || x.mic, cam: u.cam || x.cam }; return n.mic === x.mic && n.cam === x.cam ? x : n; });
  }, [versao, lista]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let vivo = true;
    const atualizar = () => listarDispositivos().then(l => { if (vivo) setLista(l); }).catch(() => {});
    atualizar();
    navigator.mediaDevices?.addEventListener?.("devicechange", atualizar);
    return () => { vivo = false; navigator.mediaDevices?.removeEventListener?.("devicechange", atualizar); };
  }, [versao]);
  const trocar = async (tipo, id, fn) => { setEsc(x => ({ ...x, [tipo]: id })); setTrocando(tipo); try { await fn?.(id); } finally { setTrocando(""); const u = emUso?.(); if (u?.[tipo]) setEsc(x => ({ ...x, [tipo]: u[tipo] })); } };
  const valor = (arr, id) => (arr.some(d => d.id === id) ? id : arr.find(d => d.id === "default")?.id || arr[0]?.id || "");
  return (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", justifyContent: "center", fontSize: 12.5, color: "#cbd5e1" }}>
      <label style={{ display: "inline-flex", gap: 4, alignItems: "center", minWidth: 0 }}>🎙
        <select aria-label="Microfone" value={valor(lista.mics, esc.mic)} style={SEL}
          disabled={trocando === "mic"} onChange={e => trocar("mic", e.target.value, onMic)}>
          {!lista.mics.length && <option value="">Microfone padrão</option>}
          {lista.mics.map(d => <option key={d.id} value={d.id}>{d.nome}</option>)}
        </select>
      </label>
      {comCamera && (
        <label style={{ display: "inline-flex", gap: 4, alignItems: "center", minWidth: 0 }}>📷
          <select aria-label="Câmera" value={valor(lista.cams, esc.cam)} style={SEL}
            disabled={trocando === "cam"} onChange={e => trocar("cam", e.target.value, onCam)}>
            {!lista.cams.length && <option value="">Câmera padrão</option>}
            {lista.cams.map(d => <option key={d.id} value={d.id}>{d.nome}</option>)}
          </select>
        </label>
      )}
      {trocando && <span style={{ color: "#93c5fd" }}>trocando…</span>}
    </div>
  );
}
