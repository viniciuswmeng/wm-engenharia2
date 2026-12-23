// Ponte mínima entre o sistema (página) e o app do Windows. A página NÃO ganha acesso ao Windows:
// só pode pedir o alerta de tela inteira, mostrar notificações nativas e trazer a janela para a frente.
const { contextBridge, ipcRenderer } = require("electron");
const txt = (s, n) => String(s == null ? "" : s).replace(/[\u0000-\u001f<>]/g, " ").slice(0, n);

const cliques = new Map();
ipcRenderer.on("wm-notif-clique", (_e, id) => { const f = cliques.get(id); if (f) { cliques.delete(id); try { f(); } catch { /* ok */ } } });
let seq = 0;

contextBridge.exposeInMainWorld("wmDesktop", {
  app: true,
  // NFS-e: o certificado e a emissão ficam neste computador (processo principal)
  nfse: {
    status: () => ipcRenderer.invoke("wm-nfse-status"),
    configurar: () => ipcRenderer.invoke("wm-nfse-configurar"),
    remover: () => ipcRenderer.invoke("wm-nfse-remover"),
    ambiente: a => ipcRenderer.invoke("wm-nfse-ambiente", a === 1 ? 1 : 2),
    numeracao: (serie, proximo) => ipcRenderer.invoke("wm-nfse-numeracao", { serie: String(serie || "").slice(0, 5), proximo: Number(proximo) }),
    pdf: (chave, ambiente, numero) => ipcRenderer.invoke("wm-nfse-pdf", { chave: String(chave || "").slice(0, 60), ambiente: ambiente === 1 ? 1 : 2, numero: String(numero || "").slice(0, 20) }),
    xml: (chave, ambiente, numero) => ipcRenderer.invoke("wm-nfse-xml", { chave: String(chave || "").slice(0, 60), ambiente: ambiente === 1 ? 1 : 2, numero: String(numero || "").slice(0, 20) }),
    emitir: (pedido, fiscal) => ipcRenderer.invoke("wm-nfse-emitir", JSON.parse(JSON.stringify({ pedido, fiscal }))),
  },
  alertaTelaInteira: d => ipcRenderer.send("wm-alerta", { tipo: ["atencao", "voz", "video"].includes(d?.tipo) ? d.tipo : "atencao", de: txt(d?.de, 60) }),
  fecharAlerta: () => ipcRenderer.send("wm-alerta-fim"),
  mostrar: () => ipcRenderer.send("wm-mostrar"),
  // botões Atender/Recusar do aviso de tela inteira
  aoAcaoAlerta: cb => {
    if (typeof cb !== "function") return () => {};
    const f = (_e, a) => { if (a === "atender" || a === "recusar") { try { cb(a); } catch { /* ok */ } } };
    ipcRenderer.on("wm-alerta-acao", f);
    return () => ipcRenderer.removeListener("wm-alerta-acao", f);
  },
  // notificação nativa do Windows: o clique abre a janela do WM (feito pelo próprio app, não pela página)
  _notificar: (titulo, corpo, fixa, silencio, aoClicar) => {
    const id = ++seq;
    if (typeof aoClicar === "function") cliques.set(id, aoClicar);
    ipcRenderer.send("wm-notificar", { id, titulo: txt(titulo, 120), corpo: txt(corpo, 300), fixa: !!fixa, silencio: !!silencio });
    return id;
  },
  _fecharNotif: id => { cliques.delete(id); ipcRenderer.send("wm-notif-fechar", Number(id) || 0); },
});

// Troca o Notification da página pelo nativo do app (mesma interface que o sistema já usa)
try {
  contextBridge.executeInMainWorld({ func: () => {
    const d = window.wmDesktop;
    if (!d || window.__wmNotifNativa) return;
    window.__wmNotifNativa = true;
    class NotificacaoWM extends EventTarget {
      constructor(titulo, o = {}) {
        super();
        this.title = titulo; this.body = o.body || ""; this.tag = o.tag || ""; this.onclick = null; this.onclose = null;
        this._id = d._notificar(titulo, this.body, !!o.requireInteraction, !!o.silent, () => {
          const ev = new Event("click"); this.dispatchEvent(ev); if (typeof this.onclick === "function") this.onclick(ev);
        });
      }
      close() { d._fecharNotif(this._id); }
      static get permission() { return "granted"; }
      static requestPermission(cb) { if (typeof cb === "function") cb("granted"); return Promise.resolve("granted"); }
    }
    window.Notification = NotificacaoWM;
  } });
} catch { /* versão sem executeInMainWorld: fica a notificação do Chromium */ }
