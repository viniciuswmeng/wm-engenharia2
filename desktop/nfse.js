// nfse.js — emissão de NFS-e pela API do governo (Sefin Nacional), feita SÓ no computador do Jonathan.
//
// Segurança:
//   • O certificado A1 (.pfx) e a senha ficam neste computador, criptografados pelo Windows (safeStorage/DPAPI).
//     Nunca vão para o servidor da WM nem para o navegador: só este processo (main) usa a chave.
//   • Toda emissão abre uma confirmação nativa do Windows com tomador, valor e ambiente. A página web não pula isso.
//   • Começa no ambiente de TESTE (Produção Restrita, sem valor fiscal). Produção só depois de trocar e confirmar.
//   • O mesmo pedido nunca é emitido duas vezes (registro local dos pedidos já emitidos).
const { app, dialog, safeStorage, BrowserWindow, ipcMain, shell } = require("electron");
const path = require("path");
const fs = require("fs");
const zlib = require("zlib");
const https = require("https");
const crypto = require("crypto");
const forge = require("node-forge");

const URLS = {
  1: { sefin: "https://sefin.nfse.gov.br/SefinNacional", adn: "https://adn.nfse.gov.br", nome: "PRODUÇÃO (nota com valor fiscal)" },
  2: { sefin: "https://sefin.producaorestrita.nfse.gov.br/SefinNacional", adn: "https://adn.producaorestrita.nfse.gov.br", nome: "TESTE – Produção Restrita (sem valor fiscal)" },
};
const NS_NFSE = "http://www.sped.fazenda.gov.br/nfse", NS_DSIG = "http://www.w3.org/2000/09/xmldsig#";
const C14N = "http://www.w3.org/TR/2001/REC-xml-c14n-20010315";

// ─── armazenamento local ─────────────────────────────────────────────────────
const arq = () => path.join(app.getPath("userData"), "nfse.json");
function ler() { try { return JSON.parse(fs.readFileSync(arq(), "utf8")); } catch { return {}; } }
function gravar(d) { fs.writeFileSync(arq(), JSON.stringify(d), { mode: 0o600 }); }
function cofre(obj) {
  if (!safeStorage.isEncryptionAvailable()) throw new Error("A criptografia do Windows não está disponível neste computador.");
  return safeStorage.encryptString(JSON.stringify(obj)).toString("base64");
}
function abrirCofre(b64) { return JSON.parse(safeStorage.decryptString(Buffer.from(b64, "base64"))); }

// ─── certificado ─────────────────────────────────────────────────────────────
function lerPfx(pfx, senha) {
  let p12;
  try { p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(pfx.toString("binary")), senha); }
  catch { throw new Error("Senha errada ou arquivo de certificado inválido."); }
  const chaves = [...(p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag] || []), ...(p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] || [])];
  const certs = p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] || [];
  const chave = chaves[0] && chaves[0].key;
  if (!chave || !certs.length) throw new Error("O arquivo não tem chave privada e certificado.");
  const mod = chave.n.toString(16);
  const cert = (certs.find(c => c.cert && c.cert.publicKey && c.cert.publicKey.n && c.cert.publicKey.n.toString(16) === mod) || certs[0]).cert;
  const cn = (cert.subject.getField("CN") || {}).value || "";
  const cnpj = (cn.match(/:(\d{14})\b/) || [])[1] || "";
  return {
    keyPem: forge.pki.privateKeyToPem(chave), certPem: forge.pki.certificateToPem(cert),
    certB64: forge.util.encode64(forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes()),
    titular: cn.split(":")[0] || cn, cnpj, validoDe: cert.validity.notBefore.toISOString(), validoAte: cert.validity.notAfter.toISOString(),
  };
}
function certificado() {
  const d = ler();
  if (!d.cert) throw new Error("Certificado não configurado. Use \"Configurar certificado\".");
  const { pfx, senha } = abrirCofre(d.cert);
  const c = lerPfx(Buffer.from(pfx, "base64"), senha);
  if (new Date(c.validoAte) < new Date()) throw new Error("O certificado venceu em " + new Date(c.validoAte).toLocaleDateString("pt-BR") + ".");
  return c;
}

// janela própria para a senha (a senha não passa pela página web)
function pedirSenha(pai, nomeArquivo) {
  return new Promise(res => {
    const w = new BrowserWindow({ width: 460, height: 260, parent: pai || undefined, modal: !!pai, resizable: false, minimizable: false, maximizable: false, title: "Senha do certificado", autoHideMenuBar: true,
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, preload: path.join(__dirname, "cert-preload.js") } });
    let fim = false;
    const acabar = v => { if (fim) return; fim = true; ipcMain.removeListener("wm-cert-senha", ouvir); if (!w.isDestroyed()) w.destroy(); res(v); };
    const ouvir = (e, v) => { if (e.sender === w.webContents) acabar(typeof v === "string" ? v : null); };
    ipcMain.on("wm-cert-senha", ouvir);
    w.on("closed", () => acabar(null));
    w.webContents.on("will-navigate", e => e.preventDefault());
    w.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const html = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<style>body{font-family:"Segoe UI",system-ui,sans-serif;margin:0;padding:20px;color:#0f1f3d}h1{font-size:16px;margin:0 0 6px}p{font-size:13px;color:#5b6b82;margin:0 0 12px;overflow-wrap:anywhere}
input{width:100%;box-sizing:border-box;border:1px solid #cbd5e1;border-radius:8px;padding:10px;font-size:14px}.b{display:flex;gap:8px;justify-content:flex-end;margin-top:14px}
button{border:0;border-radius:8px;padding:9px 16px;font:600 14px "Segoe UI",sans-serif;cursor:pointer}.ok{background:#1565d8;color:#fff}.c{background:#eef2f8;color:#0a2557}</style>
<h1>Senha do certificado digital</h1><p>${esc(nomeArquivo)}</p>
<input id="s" type="password" autofocus autocomplete="off" placeholder="Senha do arquivo .pfx">
<div class="b"><button class="c" id="c">Cancelar</button><button class="ok" id="o">OK</button></div>
<script>const s=document.getElementById("s");document.getElementById("o").onclick=()=>window.wmCert.senha(s.value);document.getElementById("c").onclick=()=>window.wmCert.senha(null);
s.addEventListener("keydown",e=>{if(e.key==="Enter")window.wmCert.senha(s.value);if(e.key==="Escape")window.wmCert.senha(null);});</script>`;
    w.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html));
  });
}

// ─── XML da DPS ──────────────────────────────────────────────────────────────
const escTxt = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\r/g, "&#xD;");
const escAttr = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;").replace(/\t/g, "&#x9;").replace(/\n/g, "&#xA;").replace(/\r/g, "&#xD;");
const limpo = (s, max) => String(s ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
// elemento sempre com abertura e fechamento (forma canônica); vazio = não entra
const el = (nome, conteudo) => (conteudo === "" || conteudo == null ? "" : `<${nome}>${conteudo}</${nome}>`);
const tx = (nome, valor, max = 255) => { const v = limpo(valor, max); return v ? el(nome, escTxt(v)) : ""; };
const dig = s => String(s ?? "").replace(/\D/g, "");
const dinheiro = v => (Math.round(Number(v) * 100) / 100).toFixed(2);

function agoraBrasilia(msAtras = 60000) {
  const d = new Date(Date.now() - msAtras - 3 * 3600000); // UTC-3 (Brasília não tem horário de verão)
  return { dh: d.toISOString().slice(0, 19) + "-03:00", dia: d.toISOString().slice(0, 10) };
}

// leiaute da DPS aceito por ambiente (produção ainda no 1.01; teste já no 1.02 da NT 009)
const versaoDe = ambiente => (ambiente === 2 ? "1.02" : (ler().versaoProducao === "1.02" ? "1.02" : "1.01"));
const OP_SIMPLES = { "Simples Nacional (ME/EPP)": "3", "MEI": "2", "Lucro Presumido": "1", "Lucro Real": "1" };

// monta e confere os dados; devolve o XML de infDPS já na forma canônica (com o namespace herdado)
function montarInfDps({ pedido, fiscal, ambiente, serie, numero, cnpjCertificado, versao = versaoDe(ambiente) }) {
  const v102 = versao === "1.02";
  const d = pedido.dados || {}, t = d.tomador || {}, e = t.endereco || {}, sv = d.servico || {}, tr = d.tributacao || {};
  const falta = [];
  const cnpjPrest = dig(fiscal.cnpj), ibge = dig(fiscal.ibge), op = OP_SIMPLES[fiscal.regime];
  if (cnpjPrest.length !== 14) falta.push("CNPJ da WM (Configurações → Dados fiscais)");
  if (cnpjCertificado && cnpjPrest && cnpjCertificado !== cnpjPrest) falta.push(`o certificado é do CNPJ ${cnpjCertificado}, diferente do CNPJ da WM nos dados fiscais`);
  if (!/^\d{7}$/.test(ibge)) falta.push("código IBGE do município da WM");
  if (!op) falta.push("regime tributário da WM");
  const cTrib = dig(sv.codigoTributacaoNacional || fiscal.codigoTributacao);
  if (!/^\d{6}$/.test(cTrib)) falta.push("código de tributação nacional (6 números, ex.: 07.01.01)");
  const doc = dig(t.cpfCnpj);
  if (!(doc.length === 11 || doc.length === 14)) falta.push("CPF/CNPJ do tomador");
  if (!limpo(t.nome, 300)) falta.push("nome do tomador");
  const cep = dig(e.cep), cMunT = dig(e.ibge);
  if (cep.length !== 8 || !/^\d{7}$/.test(cMunT) || !limpo(e.logradouro) || !limpo(e.numero) || !limpo(e.bairro)) falta.push("endereço do tomador (CEP, IBGE, rua, número, bairro)");
  const desc = limpo(sv.descricao || fiscal.descricaoPadrao, 2000);
  if (!desc) falta.push("descrição do serviço");
  const valor = Number(pedido.valor);
  if (!(valor > 0 && valor < 1e9)) falta.push("valor");
  if (falta.length) throw new Error("Faltam dados para emitir: " + falta.join("; ") + ".");

  const { dh, dia } = agoraBrasilia();
  const tpInsc = "2"; // prestador CNPJ
  const id = "DPS" + ibge + tpInsc + cnpjPrest.padStart(14, "0") + String(serie).padStart(5, "0") + String(numero).padStart(15, "0");
  const pAliq = op === "1" && /^\d{1,2}([.,]\d{1,2})?$/.test(String(fiscal.aliquotaIss || "")) ? Number(String(fiscal.aliquotaIss).replace(",", ".")).toFixed(2) : "";
  const pSN = /^\d{1,2}([.,]\d{1,2})?$/.test(String(fiscal.percentualTributosSN || "")) ? Number(String(fiscal.percentualTributosSN).replace(",", ".")).toFixed(2) : "";
  // ME/EPP do Simples (op 3): a Receita não aceita indTotTrib (erro E0712) — exige o % aproximado de tributos do Simples
  if (op === "3" && !pSN) throw new Error("Preencha o \"% aproximado de tributos do Simples\" em Configurações → Dados fiscais da WM (a Receita exige para ME/EPP).");
  const totTrib = op === "3" ? el("pTotTribSN", pSN) : el("indTotTrib", "0");
  const xml =
    `<infDPS xmlns="${NS_NFSE}" Id="${id}">` +
    el("tpAmb", String(ambiente)) + el("dhEmi", dh) + el("verAplic", "WM-Engenharia-" + app.getVersion()) +
    el("serie", String(serie)) + el("nDPS", String(numero)) + el("dCompet", dia) + el("tpEmit", "1") + (v102 ? el("finNFSe", "0") : "") + el("cLocEmi", ibge) +
    el("prest", el("CNPJ", cnpjPrest) + tx("IM", dig(fiscal.inscricaoMunicipal) ? fiscal.inscricaoMunicipal : "", 15) +
      el("regTrib", el("opSimpNac", op) + (op === "3" ? el("regApTribSN", "1") : "") + el("regEspTrib", "0"))) +
    el("toma", el(doc.length === 14 ? "CNPJ" : "CPF", doc) + tx("xNome", t.nome, 300) +
      el("end", el("endNac", el("cMun", cMunT) + el("CEP", cep)) + tx("xLgr", e.logradouro, 255) + tx("nro", e.numero, 60) + tx("xCpl", e.complemento, 156) + tx("xBairro", e.bairro, 60)) +
      (dig(t.telefone).length >= 6 ? el("fone", dig(t.telefone).slice(0, 20)) : "") + (/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(String(t.email || "").trim()) ? tx("email", t.email, 80) : "")) +
    (v102 ? el("indDest", "0") : "") +
    el("serv", el("locPrest", el("cLocPrestacao", dig(sv.ibgeIncidencia) || ibge)) + el("cServ", el("cTribNac", cTrib) + (v102
      ? (dig(fiscal.codigoNbs).length === 9 ? el("cNBS", dig(fiscal.codigoNbs)) : "") + el("xDescServ", escTxt(desc))
      : el("xDescServ", escTxt(desc)) + (dig(fiscal.codigoNbs).length === 9 ? el("cNBS", dig(fiscal.codigoNbs)) : "")))) +
    el("valores", el("vServPrest", el("vServ", dinheiro(valor))) +
      el("trib", el("tribMun", el("tribISSQN", "1") + el("tpRetISSQN", tr.issRetido ? "2" : "1") + (pAliq ? el("pAliq", pAliq) : "")) + el("totTrib", totTrib))) +
    `</infDPS>`;
  return { id, versao, infC14n: xml, resumo: { tomador: limpo(t.nome, 300), doc, valor, desc, dia } };
}

// assinatura XMLDSig envelopada (RSA-SHA256, C14N inclusiva), referência ao Id de infDPS
function assinar(infC14n, id, cert) {
  const digest = crypto.createHash("sha256").update(infC14n, "utf8").digest("base64");
  const signedInfo = `<SignedInfo xmlns="${NS_DSIG}"><CanonicalizationMethod Algorithm="${C14N}"></CanonicalizationMethod><SignatureMethod Algorithm="http://www.w3.org/2001/04/xmldsig-more#rsa-sha256"></SignatureMethod>` +
    `<Reference URI="#${id}"><Transforms><Transform Algorithm="http://www.w3.org/2000/09/xmldsig#enveloped-signature"></Transform><Transform Algorithm="${C14N}"></Transform></Transforms>` +
    `<DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"></DigestMethod><DigestValue>${digest}</DigestValue></Reference></SignedInfo>`;
  const sig = crypto.createSign("RSA-SHA256").update(signedInfo, "utf8").sign(cert.keyPem, "base64");
  // no documento, infDPS e SignedInfo herdam o namespace dos pais (mesma forma canônica)
  const inf = infC14n.replace(`<infDPS xmlns="${NS_NFSE}" `, "<infDPS ");
  const si = signedInfo.replace(`<SignedInfo xmlns="${NS_DSIG}">`, "<SignedInfo>");
  return { inf, assinatura: `<Signature xmlns="${NS_DSIG}">${si}<SignatureValue>${sig}</SignatureValue><KeyInfo><X509Data><X509Certificate>${cert.certB64}</X509Certificate></X509Data></KeyInfo></Signature>` };
}
function montarDps(params, cert) {
  const m = montarInfDps(params);
  const { inf, assinatura } = assinar(m.infC14n, m.id, cert);
  return { ...m, xml: `<?xml version="1.0" encoding="UTF-8"?><DPS xmlns="${NS_NFSE}" versao="${m.versao}">${inf}${assinatura}</DPS>` };
}

// ─── chamadas à API (mTLS com o certificado) ─────────────────────────────────
function requisitar(url, { metodo = "GET", corpo = null, cert, aceitar = "application/json" }) {
  return new Promise((res, rej) => {
    const u = new URL(url);
    if (u.protocol !== "https:" || !/\.nfse\.gov\.br$/.test(u.hostname)) return rej(new Error("Endereço não permitido."));
    const r = https.request(u, { method: metodo, key: cert.keyPem, cert: cert.certPem, timeout: 60000,
      headers: { Accept: aceitar, ...(corpo ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(corpo) } : {}) } }, resp => {
      const partes = []; let tam = 0;
      resp.on("data", c => { tam += c.length; if (tam > 20 * 1024 * 1024) { r.destroy(); rej(new Error("Resposta grande demais.")); } else partes.push(c); });
      resp.on("end", () => res({ status: resp.statusCode, tipo: String(resp.headers["content-type"] || ""), corpo: Buffer.concat(partes) }));
    });
    r.on("timeout", () => r.destroy(new Error("O servidor da NFS-e não respondeu (tempo esgotado).")));
    r.on("error", e => rej(new Error("Falha de conexão com a NFS-e: " + e.message)));
    if (corpo) r.write(corpo);
    r.end();
  });
}
function errosDe(r) {
  let j = null; try { j = JSON.parse(r.corpo.toString("utf8")); } catch { /* não JSON */ }
  const lista = (j && (j.erros || j.Erros || j.erro || j.mensagens)) || [];
  const arr = Array.isArray(lista) ? lista : [lista];
  const txt = arr.map(x => (typeof x === "string" ? x : [x.Codigo || x.codigo, x.Descricao || x.descricao, x.Complemento || x.complemento].filter(Boolean).join(" – "))).filter(Boolean).join(" | ");
  return { txt: txt || `HTTP ${r.status}${r.status === 403 ? " (certificado recusado – confira se é o e-CNPJ da WM)" : ""}`, duplicada: /E0?008|já (foi )?utilizad|duplic/i.test(txt) };
}

let ocupado = false;
async function emitir(pai, { pedido, fiscal }) {
  if (ocupado) throw new Error("Já existe uma emissão em andamento.");
  if (!pedido || !/^[0-9a-f-]{36}$/.test(String(pedido.id || ""))) throw new Error("Pedido inválido.");
  if (pedido.tipo !== "nota" || pedido.status !== "confirmado") throw new Error("Só pedidos de nota CONFIRMADOS podem ser emitidos.");
  const d = ler();
  d.emitidos = d.emitidos || {};
  const ambiente = d.ambiente === 1 ? 1 : 2;
  const marca = `${ambiente}:${pedido.id}`;
  if (d.emitidos[marca]) return { ...d.emitidos[marca], jaEmitida: true }; // nunca emite duas vezes no mesmo ambiente
  const cert = certificado();
  const serie = String(d.serie || "1");
  d.proximo = d.proximo || {};
  const numero = Number(d.proximo[ambiente] || 1);
  const dps = montarDps({ pedido, fiscal: fiscal || {}, ambiente, serie, numero, cnpjCertificado: cert.cnpj }, cert);

  const { response } = await dialog.showMessageBox(pai, {
    type: ambiente === 1 ? "warning" : "question", buttons: ["Emitir NFS-e", "Cancelar"], defaultId: 1, cancelId: 1, noLink: true,
    title: "Emitir NFS-e", message: `Emitir NFS-e de R$ ${dps.resumo.valor.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}?`,
    detail: `Tomador: ${dps.resumo.tomador}\nCPF/CNPJ: ${dps.resumo.doc}\nServiço: ${dps.resumo.desc.slice(0, 200)}\n\nAmbiente: ${URLS[ambiente].nome}\nDPS série ${serie} nº ${numero}`,
  });
  if (response !== 0) throw new Error("Emissão cancelada.");

  ocupado = true;
  try {
    const corpo = JSON.stringify({ dpsXmlGZipB64: zlib.gzipSync(Buffer.from(dps.xml, "utf8")).toString("base64") });
    const r = await requisitar(`${URLS[ambiente].sefin}/nfse`, { metodo: "POST", corpo, cert });
    if (r.status < 200 || r.status >= 300) {
      const e = errosDe(r);
      if (e.duplicada) { d.proximo[ambiente] = numero + 1; gravar(d); }
      throw new Error("A Receita recusou a DPS: " + e.txt + (e.duplicada ? " (o número da DPS foi ajustado; tente de novo)" : ""));
    }
    const j = JSON.parse(r.corpo.toString("utf8"));
    const nfseXml = j.nfseXmlGZipB64 ? zlib.gunzipSync(Buffer.from(j.nfseXmlGZipB64, "base64")).toString("utf8") : "";
    const chave = String(j.chaveAcesso || (nfseXml.match(/Id="NFS(\d{50})"/) || [])[1] || "");
    const numeroNfse = (nfseXml.match(/<nNFSe>(\d+)<\/nNFSe>/) || [])[1] || "";
    const data = ((nfseXml.match(/<dhProc>([^<]+)<\/dhProc>/) || [])[1] || agoraBrasilia(0).dh).slice(0, 10);
    d.proximo[ambiente] = numero + 1;
    // guarda XML e PDF em Documentos\NFS-e WM
    const pasta = path.join(app.getPath("documents"), "NFS-e WM", ambiente === 1 ? "Producao" : "Teste");
    fs.mkdirSync(pasta, { recursive: true });
    const base = `NFSe-${numeroNfse || chave.slice(-10)}-${dps.resumo.tomador.replace(/[^A-Za-z0-9À-ú ]/g, "").slice(0, 40).trim().replace(/\s+/g, "_")}`;
    if (nfseXml) fs.writeFileSync(path.join(pasta, base + ".xml"), nfseXml);
    let pdf = "";
    try {
      const p = await requisitar(`${URLS[ambiente].adn}/danfse/${chave}`, { cert, aceitar: "application/pdf" });
      if (p.status === 200 && p.corpo.slice(0, 4).toString() === "%PDF") { pdf = path.join(pasta, base + ".pdf"); fs.writeFileSync(pdf, p.corpo); }
    } catch { /* o PDF pode ser baixado depois pela consulta pública */ }
    const resultado = { numero: numeroNfse, chave, data, ambiente, pdf, dps: `${serie}/${numero}` };
    d.emitidos[marca] = resultado;
    gravar(d);
    if (pdf) shell.showItemInFolder(pdf);
    return resultado;
  } finally { ocupado = false; }
}

// Baixa o PDF (DANFSe) de uma nota já emitida, com o certificado, e abre. Usa o arquivo salvo se já existir.
async function baixarPdf(o) {
  const chave = String((o && o.chave) || "");
  if (!/^\d{50}$/.test(chave)) throw new Error("Chave da nota inválida.");
  const ambiente = Number(o && o.ambiente) === 1 ? 1 : 2;
  const pasta = path.join(app.getPath("documents"), "NFS-e WM", ambiente === 1 ? "Producao" : "Teste");
  fs.mkdirSync(pasta, { recursive: true });
  const num = String((o && o.numero) || "").replace(/\D/g, "").slice(0, 15);
  const ja = fs.readdirSync(pasta).find(f => f.endsWith(".pdf") && (f.includes(chave.slice(-10)) || (num && f.startsWith(`NFSe-${num}-`))));
  if (ja) { await shell.openPath(path.join(pasta, ja)); return { pdf: path.join(pasta, ja) }; }
  const p = await requisitar(`${URLS[ambiente].adn}/danfse/${chave}`, { cert: certificado(), aceitar: "application/pdf" });
  if (p.status !== 200 || p.corpo.slice(0, 4).toString() !== "%PDF") throw new Error(`A Receita não devolveu o PDF agora (status ${p.status}). Tente de novo em alguns minutos.`);
  const arq = path.join(pasta, `NFSe-${num || chave.slice(-10)}-${chave.slice(-10)}.pdf`);
  fs.writeFileSync(arq, p.corpo);
  await shell.openPath(arq);
  return { pdf: arq };
}

// Baixa o XML da NFS-e (consulta na Sefin com o certificado) e mostra na pasta. Usa o arquivo salvo se já existir.
async function baixarXml(o) {
  const chave = String((o && o.chave) || "");
  if (!/^\d{50}$/.test(chave)) throw new Error("Chave da nota inválida.");
  const ambiente = Number(o && o.ambiente) === 1 ? 1 : 2;
  const pasta = path.join(app.getPath("documents"), "NFS-e WM", ambiente === 1 ? "Producao" : "Teste");
  fs.mkdirSync(pasta, { recursive: true });
  const num = String((o && o.numero) || "").replace(/\D/g, "").slice(0, 15);
  const ja = fs.readdirSync(pasta).find(f => f.endsWith(".xml") && (f.includes(chave.slice(-10)) || (num && f.startsWith(`NFSe-${num}-`))));
  if (ja) { shell.showItemInFolder(path.join(pasta, ja)); return { xml: path.join(pasta, ja) }; }
  const r = await requisitar(`${URLS[ambiente].sefin}/nfse/${chave}`, { cert: certificado() });
  if (r.status !== 200) throw new Error(`A Receita não devolveu o XML agora (status ${r.status}). Tente de novo em alguns minutos.`);
  const j = JSON.parse(r.corpo.toString("utf8"));
  const xml = j.nfseXmlGZipB64 ? zlib.gunzipSync(Buffer.from(j.nfseXmlGZipB64, "base64")).toString("utf8") : "";
  if (!/<NFSe[\s>]/.test(xml)) throw new Error("A resposta da Receita não trouxe o XML da nota.");
  const arq = path.join(pasta, `NFSe-${num || chave.slice(-10)}-${chave.slice(-10)}.xml`);
  fs.writeFileSync(arq, xml);
  shell.showItemInFolder(arq);
  return { xml: arq };
}

// ─── ligação com a página do sistema ─────────────────────────────────────────
function registrar({ doSistema, janela }) {
  const ok = e => doSistema(e.senderFrame?.url || e.sender.getURL());
  const status = () => {
    const d = ler();
    return { configurado: !!d.cert, titular: d.titular || "", cnpj: d.cnpj || "", validoAte: d.validoAte || "", ambiente: d.ambiente === 1 ? 1 : 2,
      ambienteNome: URLS[d.ambiente === 1 ? 1 : 2].nome, serie: String(d.serie || "1"), proximo: (d.proximo || {})[d.ambiente === 1 ? 1 : 2] || 1 };
  };
  ipcMain.handle("wm-nfse-status", e => (ok(e) ? status() : null));
  ipcMain.handle("wm-nfse-configurar", async e => {
    if (!ok(e)) return null;
    const pai = janela();
    const r = await dialog.showOpenDialog(pai, { title: "Certificado digital A1 da WM (.pfx)", properties: ["openFile"], filters: [{ name: "Certificado A1", extensions: ["pfx", "p12"] }] });
    if (r.canceled || !r.filePaths[0]) return { cancelado: true };
    const pfx = fs.readFileSync(r.filePaths[0]);
    if (pfx.length > 50000) throw new Error("Arquivo grande demais para um certificado A1.");
    const senha = await pedirSenha(pai, path.basename(r.filePaths[0]));
    if (senha == null) return { cancelado: true };
    const c = lerPfx(pfx, senha);
    if (new Date(c.validoAte) < new Date()) throw new Error("Este certificado já venceu.");
    const d = ler();
    Object.assign(d, { cert: cofre({ pfx: pfx.toString("base64"), senha }), titular: c.titular, cnpj: c.cnpj, validoAte: c.validoAte });
    gravar(d);
    return status();
  });
  ipcMain.handle("wm-nfse-remover", async e => {
    if (!ok(e)) return null;
    const { response } = await dialog.showMessageBox(janela(), { type: "warning", buttons: ["Remover", "Cancelar"], defaultId: 1, cancelId: 1, message: "Remover o certificado deste computador?", detail: "Para emitir de novo será preciso escolher o arquivo .pfx e digitar a senha." });
    if (response !== 0) return status();
    const d = ler(); delete d.cert; delete d.titular; delete d.cnpj; delete d.validoAte; gravar(d);
    return status();
  });
  ipcMain.handle("wm-nfse-ambiente", async (e, amb) => {
    if (!ok(e)) return null;
    const novo = amb === 1 ? 1 : 2, d = ler();
    if (novo === 1 && d.ambiente !== 1) {
      const { response } = await dialog.showMessageBox(janela(), { type: "warning", buttons: ["Passar para PRODUÇÃO", "Cancelar"], defaultId: 1, cancelId: 1,
        message: "Passar a emitir notas de verdade (com valor fiscal)?", detail: "Faça isso só depois de testar a emissão no ambiente de teste." });
      if (response !== 0) return status();
    }
    d.ambiente = novo; gravar(d); return status();
  });
  ipcMain.handle("wm-nfse-numeracao", async (e, o) => {
    if (!ok(e)) return null;
    const serie = String((o && o.serie) || "1"), prox = Number(o && o.proximo);
    if (!/^\d{1,5}$/.test(serie) || !(Number.isInteger(prox) && prox >= 1 && prox < 1e15)) throw new Error("Série (até 5 números) ou próximo número inválido.");
    const d = ler(); d.serie = serie; d.proximo = d.proximo || {}; d.proximo[d.ambiente === 1 ? 1 : 2] = prox; gravar(d); return status();
  });
  ipcMain.handle("wm-nfse-pdf", async (e, o) => {
    if (!ok(e)) throw new Error("Origem não autorizada.");
    return baixarPdf(o || {});
  });
  ipcMain.handle("wm-nfse-xml", async (e, o) => {
    if (!ok(e)) throw new Error("Origem não autorizada.");
    return baixarXml(o || {});
  });
  ipcMain.handle("wm-nfse-emitir", async (e, dados) => {
    if (!ok(e)) throw new Error("Origem não autorizada.");
    return emitir(janela(), dados || {});
  });
}

module.exports = { registrar, __teste: { montarInfDps, montarDps, lerPfx, assinar } };
