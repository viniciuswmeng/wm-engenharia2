// Atualização do sistema sem travar.
// Cada publicação troca os arquivos do sistema. Quem estava com ele aberto (principalmente o app do Windows,
// que fica dias aberto) tentava abrir uma tela cujo arquivo antigo não existe mais e o sistema parava.
// 1) Se um arquivo de tela não carregar por causa de versão nova → recarrega sozinho (uma vez, sem loop).
// 2) A cada 5 min (e ao voltar para a janela) confere se há versão nova:
//    janela escondida/minimizada → atualiza na hora; janela em uso → aviso "Atualizar agora".
//    Nunca recarrega sozinho no meio de uma chamada.

const CHAVE = "wm-recarregou-em";
const emChamada = () => !!window.__wmEmChamada;

function recarregar(motivo) {
  if (emChamada()) { aviso(); return false; } // nunca derruba uma chamada: a tela mostra o aviso no lugar dela
  try {
    const ultima = Number(sessionStorage.getItem(CHAVE) || 0);
    if (Date.now() - ultima < 30000) return false; // já recarregou há pouco: evita ficar em loop
    sessionStorage.setItem(CHAVE, String(Date.now()));
  } catch { /* sem sessionStorage */ }
  console.info("[WM] atualizando o sistema:", motivo);
  window.location.reload();
  return true;
}

const ehErroDeVersao = m => /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS|ChunkLoadError|Loading chunk .* failed/i.test(String(m || ""));

// arquivo de tela que sumiu (versão nova publicada)
window.addEventListener("vite:preloadError", e => { if (recarregar("arquivo da versão antiga")) e.preventDefault(); });
window.addEventListener("unhandledrejection", e => { if (ehErroDeVersao(e.reason?.message || e.reason)) recarregar("arquivo da versão antiga"); });
window.addEventListener("error", e => { if (ehErroDeVersao(e.message)) recarregar("arquivo da versão antiga"); });

// ── checagem de versão nova ──
const scriptAtual = () => document.querySelector('script[type="module"][src*="/assets/"]')?.getAttribute("src") || "";
let avisada = false;

async function versaoPublicada() {
  try {
    const r = await fetch("/index.html?v=" + Date.now(), { cache: "no-store", credentials: "same-origin" });
    if (!r.ok) return "";
    const m = (await r.text()).match(/<script[^>]+type="module"[^>]+src="([^"]*\/assets\/[^"]+)"/);
    return m ? m[1] : "";
  } catch { return ""; }
}

function aviso() {
  if (avisada || document.getElementById("wm-nova-versao")) return;
  avisada = true;
  const d = document.createElement("div");
  d.id = "wm-nova-versao"; d.setAttribute("role", "status");
  d.style.cssText = "position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:99999;background:#0a2557;color:#fff;border-radius:12px;padding:10px 12px 10px 16px;display:flex;gap:12px;align-items:center;box-shadow:0 12px 34px rgba(0,0,0,.3);font:600 14px system-ui,sans-serif;max-width:calc(100vw - 24px)";
  d.innerHTML = '<span>Há uma versão nova do sistema.</span><button type="button" style="border:none;background:#1565d8;color:#fff;border-radius:8px;padding:7px 14px;font:700 13.5px system-ui,sans-serif;cursor:pointer">Atualizar agora</button><button type="button" aria-label="Depois" style="border:none;background:none;color:#9fb6d6;font-size:18px;cursor:pointer">×</button>';
  const [b1, b2] = d.querySelectorAll("button");
  b1.onclick = () => { try { sessionStorage.removeItem(CHAVE); } catch { /* ok */ } window.location.reload(); };
  b2.onclick = () => d.remove();
  document.body.appendChild(d);
}

async function conferir() {
  const atual = scriptAtual();
  if (!atual) return; // ambiente de desenvolvimento
  const pub = await versaoPublicada();
  if (!pub || pub === atual) return;
  if (document.hidden && !emChamada()) recarregar("versão nova publicada (janela escondida)");
  else aviso();
}

if (import.meta.env.PROD) {
  setInterval(conferir, 5 * 60 * 1000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) conferir(); else setTimeout(conferir, 2000); });
  window.addEventListener("focus", conferir);
}
