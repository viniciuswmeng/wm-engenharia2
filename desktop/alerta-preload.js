// Ponte do aviso de tela inteira: a página do aviso só pode dizer qual botão foi clicado.
const { contextBridge, ipcRenderer } = require("electron");
const OK = ["atender", "recusar", "abrir", "fechar"];
const valido = a => OK.includes(a) || /^tela:-?\d{1,3}$/.test(String(a));
contextBridge.exposeInMainWorld("wmAviso", { escolher: a => ipcRenderer.send("wm-aviso-escolha", valido(a) ? a : "fechar") });
