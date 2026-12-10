// Escolha de microfone e câmera durante a chamada (fica guardada neste computador).
import { useEffect, useState } from "react";
import { listarDispositivos, lerDispositivos } from "./tela.js";

const SEL = { maxWidth: 210, minWidth: 0, border: "1px solid rgba(255,255,255,.3)", background: "#13213d", color: "#fff", borderRadius: 8, padding: "6px 8px", fontSize: 12.5, fontFamily: "inherit" };

export default function Dispositivos({ onMic, onCam, comCamera = true }) {
  const [lista, setLista] = useState({ mics: [], cams: [] });
  const [esc, setEsc] = useState(lerDispositivos);
  useEffect(() => {
    let vivo = true;
    const atualizar = () => listarDispositivos().then(l => { if (vivo) setLista(l); }).catch(() => {});
    atualizar();
    navigator.mediaDevices?.addEventListener?.("devicechange", atualizar);
    return () => { vivo = false; navigator.mediaDevices?.removeEventListener?.("devicechange", atualizar); };
  }, []);
  const valor = (arr, id) => (arr.some(d => d.id === id) ? id : arr.find(d => d.id === "default")?.id || arr[0]?.id || "");
  return (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", justifyContent: "center", fontSize: 12.5, color: "#cbd5e1" }}>
      <label style={{ display: "inline-flex", gap: 4, alignItems: "center", minWidth: 0 }}>🎙
        <select aria-label="Microfone" value={valor(lista.mics, esc.mic)} style={SEL}
          onChange={e => { const id = e.target.value; setEsc(x => ({ ...x, mic: id })); onMic?.(id); }}>
          {!lista.mics.length && <option value="">Microfone padrão</option>}
          {lista.mics.map(d => <option key={d.id} value={d.id}>{d.nome}</option>)}
        </select>
      </label>
      {comCamera && (
        <label style={{ display: "inline-flex", gap: 4, alignItems: "center", minWidth: 0 }}>📷
          <select aria-label="Câmera" value={valor(lista.cams, esc.cam)} style={SEL}
            onChange={e => { const id = e.target.value; setEsc(x => ({ ...x, cam: id })); onCam?.(id); }}>
            {!lista.cams.length && <option value="">Câmera padrão</option>}
            {lista.cams.map(d => <option key={d.id} value={d.id}>{d.nome}</option>)}
          </select>
        </label>
      )}
    </div>
  );
}
