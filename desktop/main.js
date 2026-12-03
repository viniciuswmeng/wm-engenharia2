// WM Engenharia — app de computador (Windows). É uma janela do sistema online
// (sistema.wmengenhariaintegrada.com.br) que fica na bandeja do Windows: com a janela fechada,
// chamadas, "chamar atenção", chat e alertas continuam chegando.
// Segurança: a página não tem acesso ao Node/Windows (contextIsolation + sandbox, sem nodeIntegration);
// só o domínio do sistema (e o login do Google/Supabase) abre dentro do app — o resto abre no navegador.
const { app, BrowserWindow, Tray, Menu, shell, nativeImage, session, desktopCapturer, Notification } = require("electron");
const path = require("path");

const URL_SISTEMA = "https://sistema.wmengenhariaintegrada.com.br/";
const DOMINIO = "sistema.wmengenhariaintegrada.com.br";
// login (Google / Supabase) e conexão do Google Drive abrem dentro do app
const DENTRO = [DOMINIO, "accounts.google.com", "accounts.youtube.com", "oauth2.googleapis.com"];
const dentro = u => { try { const h = new URL(u).hostname; return new URL(u).protocol === "https:" && (DENTRO.includes(h) || h.endsWith(".supabase.co") || h.endsWith(".google.com")); } catch { return false; } };
const doSistema = u => { try { const x = new URL(u); return x.protocol === "https:" && x.hostname === DOMINIO; } catch { return false; } };

let janela = null, bandeja = null, saindo = false;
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
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, spellcheck: true, backgroundThrottling: false },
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
  // permissões: só o sistema WM pode pedir notificações, microfone/câmera (chamadas) e compartilhar a tela
  const PERMITIDAS = new Set(["notifications", "media", "display-capture", "clipboard-sanitized-write", "fullscreen", "pointerLock"]);
  session.defaultSession.setPermissionRequestHandler((wc, perm, ok, det) => ok(PERMITIDAS.has(perm) && doSistema(det.requestingUrl || wc.getURL())));
  session.defaultSession.setPermissionCheckHandler((wc, perm, origem) => PERMITIDAS.has(perm) && doSistema(origem || wc?.getURL() || ""));
  // compartilhar tela nas chamadas de vídeo: entrega a tela inteira principal
  session.defaultSession.setDisplayMediaRequestHandler((req, cb) => {
    if (!doSistema(req.frame?.url || "")) return cb({});
    desktopCapturer.getSources({ types: ["screen", "window"] }).then(f => cb({ video: f[0], audio: "loopback" })).catch(() => cb({}));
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
