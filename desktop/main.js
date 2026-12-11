// WM Engenharia — app de computador (Windows). É uma janela do sistema online
// (sistema.wmengenhariaintegrada.com.br) que fica na bandeja do Windows: com a janela fechada,
// chamadas, "chamar atenção", chat e alertas continuam chegando.
// Segurança: a página não tem acesso ao Node/Windows (contextIsolation + sandbox, sem nodeIntegration);
// só o domínio do sistema (e o login do Google/Supabase) abre dentro do app — o resto abre no navegador.
const { app, BrowserWindow, Tray, Menu, shell, nativeImage, session, desktopCapturer, Notification, ipcMain, screen } = require("electron");
const path = require("path");

const URL_SISTEMA = "https://sistema.wmengenhariaintegrada.com.br/";
const DOMINIO = "sistema.wmengenhariaintegrada.com.br";
// login (Google / Supabase) e conexão do Google Drive abrem dentro do app
const DENTRO = [DOMINIO, "accounts.google.com", "accounts.youtube.com", "oauth2.googleapis.com"];
const dentro = u => { try { const h = new URL(u).hostname; return new URL(u).protocol === "https:" && (DENTRO.includes(h) || h.endsWith(".supabase.co") || h.endsWith(".google.com")); } catch { return false; } };
const doSistema = u => { try { const x = new URL(u); return x.protocol === "https:" && x.hostname === DOMINIO; } catch { return false; } };

let janela = null, bandeja = null, saindo = false;
const nfse = require("./nfse.js");
const icone = nativeImage.createFromPath(path.join(__dirname, "icone.png"));

if (!app.requestSingleInstanceLock()) app.quit(); // só um WM aberto por vez
app.on("second-instance", () => mostrar());
const AUMID = "br.com.wmengenhariaintegrada.sistema";
app.setAppUserModelId(AUMID); // notificações do Windows com nome e ícone do WM
// o Windows só mostra as notificações de um app instalado se o atalho do menu Iniciar tiver a mesma identidade
function atalhoMenuIniciar() {
  if (process.platform !== "win32" || !app.isPackaged) return;
  const lnk = path.join(app.getPath("appData"), "Microsoft", "Windows", "Start Menu", "Programs", "WM Engenharia.lnk");
  try { shell.writeShortcutLink(lnk, require("fs").existsSync(lnk) ? "update" : "create", { target: process.execPath, appUserModelId: AUMID, icon: process.execPath, iconIndex: 0, description: "WM Engenharia" }); } catch { /* segue */ }
}

function mostrar() {
  if (!janela) return criarJanela();
  if (janela.isMinimized()) janela.restore();
  janela.show(); janela.focus();
}

function criarJanela() {
  janela = new BrowserWindow({
    width: 1400, height: 900, minWidth: 900, minHeight: 600, show: false, icon: icone, backgroundColor: "#0d1e35", title: "WM Engenharia",
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, spellcheck: true, backgroundThrottling: false, autoplayPolicy: "no-user-gesture-required" },
  });
  janela.setMenu(null);
  janela.loadURL(URL_SISTEMA);
  janela.once("ready-to-show", () => { if (!process.argv.includes("--oculto")) janela.show(); });

  // links: o que é do sistema/login fica no app; o resto abre no navegador padrão
  janela.webContents.setWindowOpenHandler(({ url }) => {
    if (dentro(url)) return { action: "allow", overrideBrowserWindowOptions: { width: 520, height: 680, autoHideMenuBar: true, icon: icone, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } } };
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  janela.webContents.on("will-navigate", (e, url) => { if (!dentro(url)) { e.preventDefault(); if (/^https?:\/\//.test(url)) shell.openExternal(url); } });

  // se a página travar, cair ou não carregar (sem internet ao ligar o PC), o app se recupera sozinho
  let travouEm = 0, tentativas = 0;
  janela.webContents.on("render-process-gone", () => { setTimeout(() => janela?.webContents.reload(), 1500); });
  janela.webContents.on("unresponsive", () => { travouEm = Date.now(); setTimeout(() => { if (travouEm && Date.now() - travouEm >= 12000 && janela) janela.webContents.forcefullyCrashRenderer(); }, 12500); });
  janela.webContents.on("responsive", () => { travouEm = 0; });
  janela.webContents.on("did-fail-load", (e, codigo, desc, url, principal) => {
    if (!principal || codigo === -3) return; // -3 = carregamento cancelado (normal)
    tentativas++; setTimeout(() => janela?.loadURL(URL_SISTEMA), Math.min(60000, 3000 * tentativas));
  });
  janela.webContents.on("did-finish-load", () => { tentativas = 0; });

  // o sistema pisca o título quando chega chamada / "chamar atenção": pisca também na barra de tarefas
  janela.on("page-title-updated", () => { if (!janela.isFocused()) janela.flashFrame(true); });
  janela.on("focus", () => janela.flashFrame(false));

  // fechar = esconder na bandeja (continua recebendo avisos); sair pelo menu da bandeja
  janela.on("close", e => {
    if (saindo) return;
    e.preventDefault(); janela.hide();
    if (!app.avisouBandeja && Notification.isSupported()) {
      app.avisouBandeja = true;
      new Notification({ title: "O WM continua aberto", body: "Ele fica na bandeja (perto do relógio) para você receber chamadas e avisos. Para sair, clique com o botão direito no ícone → Sair.", icon: icone }).show();
    }
  });
  janela.on("closed", () => { janela = null; });
}

// ── Alerta de tela inteira ("chamar atenção" / chamada): cobre todos os monitores, na frente de tudo,
//    mesmo com a janela do WM fechada (o app segue na bandeja). Só o sistema WM pode pedir.
let alertas = [], ultimoAlerta = 0, fimAlerta = null;
const escHtml = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function fecharAlertas() { clearTimeout(fimAlerta); alertas.forEach(w => { if (!w.isDestroyed()) w.destroy(); }); alertas = []; }
function alertaTelaInteira({ tipo, de }) {
  const agora = Date.now();
  if (agora - ultimoAlerta < 4000) return; // no máximo um alerta a cada 4 s
  ultimoAlerta = agora;
  fecharAlertas();
  const nome = escHtml(de || "Alguém da equipe");
  const chamada = tipo === "voz" || tipo === "video";
  const t = { atencao: ["📳", `${nome} está chamando sua atenção!`], voz: ["📞", `${nome} está te ligando`], video: ["🎥", `${nome} chamou você para uma chamada de vídeo`] }[tipo] || ["📳", nome];
  const botoes = chamada
    ? '<button class="ok" data-a="atender">✔ Atender</button><button class="nao" data-a="recusar">✖ Recusar</button><button class="s" data-a="abrir">Abrir o WM</button>'
    : '<button class="p" data-a="abrir">Abrir o WM</button><button class="s" data-a="fechar">Agora não</button>';
  const html = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<style>html,body{margin:0;height:100%;overflow:hidden;font-family:"Segoe UI",system-ui,sans-serif;user-select:none}
body{background:rgba(10,37,87,.62);display:flex;align-items:center;justify-content:center;animation:fundo 1.2s ease-in-out infinite alternate}
@keyframes fundo{from{background:rgba(10,37,87,.55)}to{background:rgba(21,101,216,.45)}}
.c{background:#fff;border-radius:26px;padding:38px 46px 30px;text-align:center;box-shadow:0 30px 90px rgba(0,0,0,.45);max-width:680px;animation:treme .6s ease-in-out 0s 4}
@keyframes treme{0%,100%{transform:translate(0,0)}15%{transform:translate(-22px,8px) rotate(-1.5deg)}30%{transform:translate(20px,-10px) rotate(1.5deg)}45%{transform:translate(-16px,-6px)}60%{transform:translate(16px,10px)}75%{transform:translate(-8px,4px)}}
.e{font-size:84px;line-height:1;animation:pulsa 1s ease-in-out infinite}@keyframes pulsa{50%{transform:scale(1.15)}}
h1{margin:16px 0 6px;font-size:34px;color:#0a2557;line-height:1.2}p{margin:0;color:#5b6b82;font-size:16px}
.b{margin-top:26px;display:flex;gap:12px;justify-content:center;flex-wrap:wrap}
button{border:0;cursor:pointer;font:700 18px "Segoe UI",system-ui,sans-serif;border-radius:12px;padding:14px 26px}
button:hover{filter:brightness(1.08)}.ok{background:#16a34a;color:#fff}.nao{background:#dc2626;color:#fff}.p{background:#1565d8;color:#fff}.s{background:#eef2f8;color:#0a2557}
small{display:block;margin-top:14px;color:#8a97ab;font-size:12.5px}</style>
<div class="c"><div class="e">${t[0]}</div><h1>${t[1]}</h1><p>WM Engenharia</p><div class="b">${botoes}</div><small>Esc fecha este aviso</small></div>
<script>
document.querySelectorAll("button").forEach(b=>b.addEventListener("click",e=>{e.stopPropagation();window.wmAviso.escolher(b.dataset.a);}));
document.addEventListener("keydown",e=>{if(e.key==="Escape")window.wmAviso.escolher("fechar");});
</script>`;
  screen.getAllDisplays().forEach((d, i) => {
    const w = new BrowserWindow({ ...d.bounds, frame: false, transparent: true, alwaysOnTop: true, skipTaskbar: true, resizable: false, movable: false, minimizable: false, maximizable: false,
      focusable: true, show: false, hasShadow: false, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, preload: path.join(__dirname, "alerta-preload.js") } });
    w.setAlwaysOnTop(true, "screen-saver"); w.setVisibleOnAllWorkspaces(true);
    w.setIgnoreMouseEvents(false);
    w.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html));
    w.webContents.on("will-navigate", e => e.preventDefault());
    w.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    w.once("ready-to-show", () => { w.showInactive(); if (i === 0) { w.show(); w.focus(); } });
    alertas.push(w);
  });
  if (janela && !janela.isFocused()) janela.flashFrame(true);
  fimAlerta = setTimeout(fecharAlertas, tipo === "atencao" ? 20000 : 45000); // some sozinho se ninguém clicar
}
// botão clicado no aviso (só vale vindo de uma janela de aviso aberta agora)
ipcMain.on("wm-aviso-escolha", (e, a) => {
  if (!alertas.some(w => !w.isDestroyed() && w.webContents === e.sender)) return;
  fecharAlertas();
  if (a === "fechar") return;
  mostrar();
  if ((a === "atender" || a === "recusar") && janela && !janela.isDestroyed()) janela.webContents.send("wm-alerta-acao", a);
});
ipcMain.on("wm-alerta", (e, d) => { if (doSistema(e.senderFrame?.url || e.sender.getURL())) alertaTelaInteira(d || {}); });
// notificações nativas pedidas pelo sistema: clicar abre a janela do WM
const notifs = new Map();
ipcMain.on("wm-notificar", (e, d) => {
  if (!doSistema(e.senderFrame?.url || e.sender.getURL()) || !Notification.isSupported() || !d) return;
  const id = Number(d.id) || 0;
  const n = new Notification({ title: String(d.titulo || "WM Engenharia").slice(0, 120), body: String(d.corpo || "").slice(0, 300), icon: icone, silent: !!d.silencio, timeoutType: d.fixa ? "never" : "default" });
  n.on("click", () => { notifs.delete(id); fecharAlertas(); mostrar(); if (!e.sender.isDestroyed()) e.sender.send("wm-notif-clique", id); });
  n.on("close", () => notifs.delete(id));
  notifs.set(id, n); if (notifs.size > 30) { const [k, v] = notifs.entries().next().value; v.close(); notifs.delete(k); }
  n.show();
});
ipcMain.on("wm-notif-fechar", (e, id) => { const n = notifs.get(Number(id)); if (n) { n.close(); notifs.delete(Number(id)); } });
ipcMain.on("wm-mostrar", e => { if (doSistema(e.senderFrame?.url || e.sender.getURL())) { fecharAlertas(); mostrar(); } });
ipcMain.on("wm-alerta-fim", e => { if (doSistema(e.senderFrame?.url || e.sender.getURL())) fecharAlertas(); });

// seletor de tela/janela para compartilhar
let seletor = null;
async function escolherTela() {
  if (seletor && !seletor.isDestroyed()) seletor.destroy();
  const fontes = (await desktopCapturer.getSources({ types: ["screen", "window"], thumbnailSize: { width: 320, height: 180 }, fetchWindowIcons: false }))
    .filter(f => !/^WM Engenharia$/.test(f.name) || f.id.startsWith("screen:")).slice(0, 40);
  if (!fontes.length) return null;
  const telas = fontes.filter(f => f.id.startsWith("screen:"));
  const item = (f, i) => `<button data-i="${i}"><img src="${f.thumbnail.isEmpty() ? "" : f.thumbnail.toDataURL()}" alt=""><span>${escHtml(f.id.startsWith("screen:") ? (telas.length > 1 ? `Tela ${telas.indexOf(f) + 1}` : "Tela inteira") : f.name)}</span></button>`;
  const html = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<style>body{margin:0;font-family:"Segoe UI",system-ui,sans-serif;background:#0b1220;color:#e2e8f0}
header{padding:14px 18px;font-size:17px;font-weight:700;display:flex;align-items:center;gap:10px}header span{flex:1}
h2{font-size:13px;color:#94a3b8;margin:4px 18px;text-transform:uppercase;letter-spacing:.04em}
.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px;padding:8px 18px 16px}
button{border:2px solid #1e293b;background:#13213d;color:#e2e8f0;border-radius:12px;padding:8px;cursor:pointer;display:flex;flex-direction:column;gap:6px;text-align:left;font:600 13px "Segoe UI",system-ui,sans-serif}
button:hover,button:focus{border-color:#60a5fa;outline:none}img{width:100%;aspect-ratio:16/9;object-fit:contain;background:#000;border-radius:8px}
button span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.x{flex-direction:row;padding:7px 14px;background:#1e293b}</style>
<header><span>🖥 Escolha o que compartilhar</span><button class="x" data-i="-1">Cancelar</button></header>
${telas.length ? `<h2>Telas</h2><div class="g">${fontes.map((f, i) => (f.id.startsWith("screen:") ? item(f, i) : "")).join("")}</div>` : ""}
<h2>Janelas</h2><div class="g">${fontes.map((f, i) => (f.id.startsWith("screen:") ? "" : item(f, i))).join("")}</div>
<script>document.querySelectorAll("[data-i]").forEach(b=>b.addEventListener("click",()=>window.wmAviso.escolher("tela:"+b.dataset.i)));
document.addEventListener("keydown",e=>{if(e.key==="Escape")window.wmAviso.escolher("tela:-1");});</script>`;
  return new Promise(res => {
    const w = new BrowserWindow({ width: 900, height: 640, parent: janela || undefined, modal: !!janela, title: "Compartilhar tela", backgroundColor: "#0b1220", autoHideMenuBar: true, icon: icone,
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, preload: path.join(__dirname, "alerta-preload.js") } });
    seletor = w; let feito = false;
    const fim = f => { if (feito) return; feito = true; ipcMain.removeListener("wm-aviso-escolha", ouvir); if (!w.isDestroyed()) w.destroy(); res(f); };
    const ouvir = (e, a) => { if (e.sender !== w.webContents) return; const i = Number(String(a).split(":")[1]); fim(Number.isInteger(i) && i >= 0 ? fontes[i] || null : null); };
    ipcMain.on("wm-aviso-escolha", ouvir);
    w.on("closed", () => fim(null));
    w.webContents.on("will-navigate", e => e.preventDefault());
    w.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    w.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html));
  });
}

function criarBandeja() {
  bandeja = new Tray(icone.resize({ width: 16, height: 16 }));
  bandeja.setToolTip("WM Engenharia");
  const menu = () => Menu.buildFromTemplate([
    { label: "Abrir o WM", click: mostrar },
    { label: "Recarregar", click: () => janela?.webContents.reloadIgnoringCache() },
    { type: "separator" },
    { label: "Abrir junto com o Windows", type: "checkbox", checked: app.getLoginItemSettings().openAtLogin,
      click: it => { app.setLoginItemSettings({ openAtLogin: it.checked, args: ["--oculto"] }); bandeja.setContextMenu(menu()); } },
    { type: "separator" },
    { label: "Sair", click: () => { saindo = true; app.quit(); } },
  ]);
  bandeja.setContextMenu(menu());
  bandeja.on("click", mostrar);
}

app.whenReady().then(() => {
  nfse.registrar({ doSistema, janela: () => janela });
  // permissões: só o sistema WM pode pedir notificações, microfone/câmera (chamadas) e compartilhar a tela
  const PERMITIDAS = new Set(["notifications", "media", "display-capture", "clipboard-sanitized-write", "fullscreen", "pointerLock"]);
  session.defaultSession.setPermissionRequestHandler((wc, perm, ok, det) => ok(PERMITIDAS.has(perm) && doSistema(det.requestingUrl || wc.getURL())));
  session.defaultSession.setPermissionCheckHandler((wc, perm, origem) => PERMITIDAS.has(perm) && doSistema(origem || wc?.getURL() || ""));
  // compartilhar tela nas chamadas de vídeo: entrega a tela inteira principal
  // compartilhar tela: a pessoa escolhe qual tela ou janela (seletor próprio do app)
  session.defaultSession.setDisplayMediaRequestHandler((req, cb) => {
    if (!doSistema(req.frame?.url || "")) return cb({});
    escolherTela().then(f => cb(f ? { video: f, ...(f.id.startsWith("screen:") ? { audio: "loopback" } : {}) } : {})).catch(() => cb({}));
  });
  // bloqueia downloads de executáveis vindos de qualquer página
  session.defaultSession.on("will-download", (e, item) => { if (/\.(exe|msi|bat|cmd|ps1|vbs|js|scr)$/i.test(item.getFilename())) e.preventDefault(); });

  // ao instalar, já deixa abrir junto com o Windows (a pessoa pode desligar no menu da bandeja)
  if (!app.getLoginItemSettings().openAtLogin && !require("fs").existsSync(path.join(app.getPath("userData"), "configurado"))) {
    app.setLoginItemSettings({ openAtLogin: true, args: ["--oculto"] });
    try { require("fs").writeFileSync(path.join(app.getPath("userData"), "configurado"), "1"); } catch { /* ok */ }
  }
  atalhoMenuIniciar();
  criarBandeja();
  criarJanela();
});
app.on("before-quit", () => { saindo = true; });
app.on("window-all-closed", e => e.preventDefault());
if (process.env.WM_TESTE === "1") global.__wmEscolherTela = escolherTela; // só nos testes
