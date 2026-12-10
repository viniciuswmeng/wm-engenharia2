// Se uma tela do sistema não abrir (ex.: versão nova publicada no meio do uso), mostra um aviso só no lugar dela.
// O resto do sistema continua funcionando — principalmente uma chamada em andamento, que não pode cair.
import { Component } from "react";

export default class ProtecaoPagina extends Component {
  constructor(p) { super(p); this.state = { erro: null }; }
  static getDerivedStateFromError(erro) { return { erro }; }
  componentDidUpdate(ant) { if (ant.chave !== this.props.chave && this.state.erro) this.setState({ erro: null }); }
  componentDidCatch(e) { console.error("[WM] tela não abriu:", e); }
  render() {
    if (!this.state.erro) return this.props.children;
    const versao = /dynamically imported module|Importing a module script|preload|ChunkLoadError|Loading chunk/i.test(String(this.state.erro?.message || ""));
    const emChamada = !!window.__wmEmChamada;
    return (
      <div role="alert" style={{ margin: "40px auto", maxWidth: 520, background: "#fff", border: "1px solid #e6ecf4", borderRadius: 16, padding: "22px 24px", textAlign: "center", boxShadow: "0 10px 30px rgba(15,31,61,.08)" }}>
        <div style={{ fontSize: 34 }}>{versao ? "🔄" : "⚠️"}</div>
        <h2 style={{ margin: "8px 0 6px", fontSize: 18, color: "#0a2557" }}>{versao ? "Há uma versão nova do sistema" : "Esta tela não abriu"}</h2>
        <p style={{ margin: "0 0 14px", color: "#5b6b82", fontSize: 14 }}>
          {emChamada ? "Sua chamada continua normalmente. Para abrir esta tela, atualize o sistema depois de encerrar a chamada." : versao ? "Atualize para abrir esta tela." : "Tente atualizar o sistema."}
        </p>
        <button type="button" onClick={() => window.location.reload()} disabled={emChamada}
          style={{ border: 0, background: emChamada ? "#94a3b8" : "#1565d8", color: "#fff", borderRadius: 10, padding: "9px 18px", fontWeight: 700, cursor: emChamada ? "not-allowed" : "pointer" }}>
          {emChamada ? "Atualizar depois da chamada" : "Atualizar agora"}
        </button>
      </div>
    );
  }
}
