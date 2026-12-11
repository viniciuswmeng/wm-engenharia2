// Ponte da janela de senha do certificado: só devolve o que foi digitado.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("wmCert", { senha: v => ipcRenderer.send("wm-cert-senha", typeof v === "string" ? v.slice(0, 200) : null) });
