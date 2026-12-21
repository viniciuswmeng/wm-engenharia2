// Importa um contrato antigo (feito antes do sistema) a partir do PDF ou Word, para preencher os dados do contratante
// e da nota fiscal. Tudo é lido no navegador: o arquivo não é enviado a nenhum servidor nem a IA.
// O resultado é só uma sugestão: a pessoa confere tudo antes de salvar.

// Dados da própria WM e dos sócios que aparecem no contrato e não podem ser confundidos com o cliente
const DOCS_WM = new Set(["60959603000147", "02057105652", "12091266647"]);
const MAX_BYTES = 15 * 1024 * 1024;

async function textoPdf(buf) {
  const lib = await import("pdfjs-dist");
  const { default: workerUrl } = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  lib.GlobalWorkerOptions.workerSrc = workerUrl;
  const doc = await lib.getDocument({ data: new Uint8Array(buf) }).promise;
  const partes = [];
  for (let n = 1; n <= Math.min(doc.numPages, 30); n++) {
    const tc = await (await doc.getPage(n)).getTextContent();
    partes.push(tc.items.map(i => i.str + (i.hasEOL ? "\n" : " ")).join(""));
  }
  return partes.join("\n");
}
async function textoDocx(buf) {
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(buf);
  const xml = await zip.file("word/document.xml")?.async("string");
  if (!xml) throw new Error("Arquivo Word sem conteúdo legível.");
  return xml.replace(/<w:tab\/>/g, " ").replace(/<\/w:p>/g, "\n").replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'");
}

export async function lerTextoContrato(file) {
  if (!file) throw new Error("Escolha o arquivo do contrato.");
  if (file.size > MAX_BYTES) throw new Error("Arquivo grande demais (máx. 15 MB).");
  const nome = file.name.toLowerCase(), buf = await file.arrayBuffer();
  let t;
  if (nome.endsWith(".pdf")) t = await textoPdf(buf);
  else if (nome.endsWith(".docx")) t = await textoDocx(buf);
  else throw new Error("Use o contrato em PDF ou Word (.docx).");
  t = t.replace(/[ \t\u00a0]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  if (t.length < 200) throw new Error("Não encontrei texto no arquivo (PDF escaneado?). Preencha os dados à mão.");
  return t;
}

const digitos = s => String(s || "").replace(/\D/g, "");
const fmtCpf = d => d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
const fmtCnpj = d => d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
const numBR = s => Number(String(s).replace(/\./g, "").replace(",", ".")) || 0;
const limpa = s => String(s || "").replace(/\s+/g, " ").replace(/^[\s,;:.-]+|[\s,;:-]+$/g, "").trim();
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

// Extrai os campos do texto. Devolve { campos, achados: [rótulos], faltando: [rótulos] }
export function extrairDadosContrato(texto) {
  const t = String(texto || "");
  const plano = t.replace(/\s+/g, " ");
  // trecho do contratante: de "CONTRATANTE" até a qualificação da CONTRATADA
  const ini = plano.search(/CONTRATANTE\s*:/i);
  const trecho = ini >= 0 ? plano.slice(ini, ini + 900).split(/CONTRATAD[AO]\s*:/i)[0] : plano.slice(0, 1500);
  const c = {};

  const m = trecho.match(/CONTRATANTE\s*:\s*([^,;\n]{3,120})/i);
  if (m) c.nomeCompleto = limpa(m[1]).replace(/\s*\(.*$/, "");

  const docs = [...(trecho + " " + plano).matchAll(/\b(\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}|\d{3}\.?\d{3}\.?\d{3}-?\d{2})\b/g)]
    .map(x => digitos(x[1])).filter(d => !DOCS_WM.has(d));
  const doc = docs[0];
  if (doc) { c.tipoPessoa = doc.length === 14 ? "juridica" : "fisica"; c.cpfCnpj = doc.length === 14 ? fmtCnpj(doc) : fmtCpf(doc); }

  const end = trecho.match(/(?:domiciliad[oa]\(?a?\)?|residente|sediad[oa]\(?a?\)?|com sede|estabelecid[oa]\(?a?\)?)\s+(?:e domiciliad[oa]\(?a?\)?\s+)?(?:na|no|em|à)\s+(.{8,220}?)(?:,?\s*doravante|,?\s*e-?mail|,?\s*telefone|;|$)/i);
  if (end) c.endereco = limpa(end[1]);

  const emails = [...plano.matchAll(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g)].map(x => x[0].toLowerCase()).filter(e => !/wmengenharia|jonathanmartins|vinicius\.wilk/.test(e));
  if (emails[0]) c.email = emails[0];

  const tels = [...(trecho + " " + plano).matchAll(/\(?\b(\d{2})\)?\s?9?\s?\d{4}[-\s]?\d{4}\b/g)].map(x => x[0]).filter(x => digitos(x).length >= 10 && !/98416.?1081|99931.?7042/.test(x));
  if (tels[0]) c.telefone = limpa(tels[0]);

  const cep = (c.endereco || "").match(/\b(\d{5})-?(\d{3})\b/) || trecho.match(/CEP[:\s]*(\d{5})-?(\d{3})/i);
  c.nota = cep ? { cep: `${cep[1]}-${cep[2]}` } : {};

  // valor: o mais próximo de "valor total"/"honorários"; senão o maior R$ do contrato
  const valores = [...plano.matchAll(/R\$\s*([\d.]+,\d{2})/g)].map(x => ({ v: numBR(x[1]), i: x.index }));
  const ancora = plano.search(/valor (?:total|global)|honor[aá]rios|pre[cç]o (?:total|global)/i);
  const perto = ancora >= 0 ? valores.find(v => v.i > ancora && v.i - ancora < 250) : null;
  const valor = perto?.v || Math.max(0, ...valores.map(v => v.v));
  if (valor > 0) c.valorTotal = valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const obj = plano.match(/objeto deste contrato (?:é )?a? ?(?:elabora[cç][aã]o de )?(.{10,300}?)(?:\.\s|$)/i);
  // objeto do contrato vira a descrição do serviço na nota fiscal
  if (obj) c.nota.descricao = ("Elaboração de " + limpa(obj[1]).replace(/^elabora[cç][aã]o de /i, "")).slice(0, 300) + ".";

  // data por extenso ("15 de março de 2025") perto do fim, ou dd/mm/aaaa
  const ext = [...plano.matchAll(/\b(\d{1,2}) de (janeiro|fevereiro|março|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro) de (\d{4})\b/gi)].pop();
  if (ext) {
    const mes = MESES.indexOf(ext[2].toLowerCase().replace("marco", "março")) + 1;
    c.dataContrato = `${ext[3]}-${String(mes).padStart(2, "0")}-${ext[1].padStart(2, "0")}`;
  }

  const tem = { ...c, cep: c.nota.cep, descricaoNota: c.nota.descricao };
  const rot = { nomeCompleto: "nome do contratante", cpfCnpj: "CPF/CNPJ", endereco: "endereço", cep: "CEP", email: "e-mail", telefone: "telefone", valorTotal: "valor total", descricaoNota: "descrição do serviço", dataContrato: "data" };
  const achados = Object.keys(rot).filter(k => tem[k]).map(k => rot[k]);
  const faltando = Object.keys(rot).filter(k => !tem[k]).map(k => rot[k]);
  return { campos: c, achados, faltando };
}
