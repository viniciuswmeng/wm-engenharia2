// Ponte mínima entre o sistema (página) e o app do Windows. A página NÃO ganha acesso ao Windows:
// só pode pedir o alerta de tela inteira ("chamar atenção" / chamada recebida), com texto curto.
const { contextBridge, ipcRenderer } = require("electron");
const txt = (s, n) => String(s == null ? "" : s).replace(/[\u0000-\u001f<>]/g, "").slice(0, n);
contextBridge.exposeInMainWorld("wmDesktop", {
  app: true,
  alertaTelaInteira: d => ipcRenderer.send("wm-alerta", { tipo: ["atencao", "voz", "video"].includes(d?.tipo) ? d.tipo : "atencao", de: txt(d?.de, 60) }),
  fecharAlerta: () => ipcRenderer.send("wm-alerta-fim"),
  mostrar: () => ipcRenderer.send("wm-mostrar"), // clique numa notificação: traz a janela do WM para a frente
});
