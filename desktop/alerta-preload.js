// Ponte do aviso de tela inteira: a página do aviso só pode dizer qual botão foi clicado.
const { contextBridge, ipcRenderer } = require("electron");
const OK = ["atender", "recusar", "abrir", "fechar"];
contextBridge.exposeInMainWorld("wmAviso", { escolher: a => ipcRenderer.send("wm-aviso-escolha", OK.includes(a) ? a : "fechar") });
