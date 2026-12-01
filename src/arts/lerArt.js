// Lê o PDF da ART (modelo CREA/SITAC: "Anotação de Responsabilidade Técnica - ART") no navegador
// e devolve os dados para conferir. O PDF não sai do computador para ser lido.

const semAcento = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const N = s => semAcento(s).toUpperCase();

async function pdfjs() {
  const lib = await import("pdfjs-dist");
  const { default: workerUrl } = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  lib.GlobalWorkerOptions.workerSrc = workerUrl;
  return lib;
}

// Texto do PDF em linhas (agrupa os pedaços pela altura na página e ordena da esquerda para a direita)
export async function linhasDoPdf(file) {
  const lib = await pdfjs();
  const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const linhas = [];
  for (let n = 1; n <= Math.min(doc.numPages, 6); n++) {
    const pg = await doc.getPage(n), tc = await pg.getTextContent();
    const itens = tc.items.filter(i => i.str && i.str.trim()).map(i => ({ s: i.str, x: i.transform[4], y: i.transform[5] }));
    const grupos = [];
    itens.sort((a, b) => b.y - a.y || a.x - b.x).forEach(i => {
      const g = grupos.find(gr => Math.abs(gr.y - i.y) < 3);
      if (g) g.itens.push(i); else grupos.push({ y: i.y, itens: [i] });
    });
    grupos.forEach(g => linhas.push(g.itens.sort((a, b) => a.x - b.x).map(i => i.s.trim()).join("   ")));
    pg.cleanup();
  }
  return linhas;
}

// Atividade técnica / observações → disciplinas do sistema
const MAPA = [
  [/FUNDAC/, "PF"],
  [/ESTRUTUR|CONCRETO ARMADO|ALVENARIA ESTRUTURAL|METALIC/, "PE"],
  [/HIDROSSANIT|AGUA POTAVEL|AGUAS PLUVIAIS|ESGOTO|HIDRAULIC|SANITARI/, "PH"],
  [/ELETRIC|ELETROTEC|BAIXA TENSAO|SPDA|CABEAMENTO/, "EL"],
  [/ARQUITET|PROJETO ARQUITETONICO/, "PA"],
  [/INTERIOR/, "PI"],
  [/LAUDO|PERICIA|VISTORIA|INSPECAO/, "LT"],
  [/REFORCO|RECUPERACAO ESTRUTURAL/, "PR"],
  [/COMPATIBILIZ/, "CB"],
  [/CONSULTORIA|ASSESSORIA/, "CT"],
];

const depoisDe = (linhas, re) => { const i = linhas.findIndex(l => re.test(N(l))); return i < 0 ? [] : linhas.slice(i + 1); };
const secao = (linhas, ini, fim) => { const a = linhas.findIndex(l => ini.test(N(l))); if (a < 0) return []; const resto = linhas.slice(a + 1); const b = resto.findIndex(l => fim.test(N(l))); return b < 0 ? resto : resto.slice(0, b); };
const campo = (txt, re) => { const m = txt.match(re); return m ? m[1].replace(/\s{2,}.*$/, "").trim() : ""; };
const dataIso = d => { const m = String(d || "").match(/(\d{2})\/(\d{2})\/(\d{4})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : ""; };

export function analisarArt(linhas) {
  const L = (linhas || []).map(l => String(l).replace(/\u00a0/g, " ").trim()).filter(Boolean);
  const tudo = L.join("\n");
  const ehArt = /ANOTACAO DE RESPONSABILIDADE TECNICA/.test(N(tudo));
  const numero = (tudo.match(/N[º°o]\s*:?\s*([A-Z]{2}\d{6,})/) || [])[1] || "";
  const resp = depoisDe(L, /^1\.\s*RESPONSAVEL TECNICO/)[0] || "";
  const s2 = secao(L, /^2\.\s*DADOS DO CONTRATO/, /^3\.\s*DADOS DA OBRA/).join("\n");
  const s3 = secao(L, /^3\.\s*DADOS DA OBRA/, /^4\.\s*ATIVIDADE/);
  const s4 = secao(L, /^4\.\s*ATIVIDADE/, /^5\.\s*OBSERVA|^6\.\s*DECLARA/);
  const obs = secao(L, /^5\.\s*OBSERVA/, /^6\.\s*DECLARA/).join(" ");
  const s3t = s3.join("\n");
  const atividades = [];
  s4.forEach(l => {
    if (/^QUANTIDADE|UNIDADE$/i.test(l.trim()) || /APOS A CONCLUSAO/.test(N(l))) return;
    const limpo = l.replace(/\s{2,}[\d.,]+\s{2,}\S+\s*$/, "").trim();
    if (/^\d+\s*-\s*/.test(limpo) || !atividades.length) atividades.push(limpo); else atividades[atividades.length - 1] += " " + limpo;
  });
  const textoDisc = N(atividades.join(" ") + " " + obs);
  const disciplinas = [...new Set(MAPA.filter(([re]) => re.test(textoDisc)).map(([, d]) => d))];
  return {
    ehArt,
    numero,
    tipo: (tudo.match(/\b(INICIAL|RETIFICADORA|COMPLEMENTAR|SUBSTITUTA|VINCULADA)\b/) || [])[1] || "",
    responsavel: resp.replace(/\s{2,}.*$/, "").trim(),
    titulo: campo(tudo, /T[íi]tulo profissional:\s*(.+)/),
    registro: campo(tudo, /Registro:\s*(\S+)/),
    contratante: campo(s2, /Contratante:\s*(.+?)(?:\s{2,}CPF|\s+CPF\/CNPJ|$)/m),
    proprietario: campo(s3t, /Propriet[áa]rio:\s*(.+?)(?:\s{2,}CPF|\s+CPF\/CNPJ|$)/m),
    obraEndereco: (s3[0] || "").replace(/\s{2,}N[º°o]:\s*/, ", ").replace(/\s{2,}/g, " ").trim(),
    obraCidade: campo(s3t, /Cidade:\s*(.+?)(?:\s{2,}UF|\s+UF:|$)/m),
    obraUf: campo(s3t, /UF:\s*([A-Z]{2})/),
    finalidade: campo(s3t, /Finalidade:\s*(.+?)(?:\s{2,}|$)/m),
    dataRegistro: dataIso(campo(tudo, /Registrada em:\s*(\d{2}\/\d{2}\/\d{4})/)),
    dataContrato: dataIso(campo(s2, /Celebrado em:\s*(\d{2}\/\d{2}\/\d{4})/)),
    valorArt: campo(tudo, /Valor da ART:\s*R\$\s*([\d.,]+)/),
    valorPago: campo(tudo, /Valor pago:\s*R\$\s*([\d.,]+)/),
    chave: campo(tudo, /com a chave:\s*([A-Za-z0-9]+)/),
    atividades,
    observacoes: obs.replace(/\s{2,}/g, " ").trim(),
    disciplinas,
  };
}

export async function lerArt(file) {
  const linhas = await linhasDoPdf(file);
  return analisarArt(linhas);
}

// ── Qual projeto é: compara o nome do contratante/proprietário e a cidade da obra com os projetos ──
const PARADAS = new Set(["DE", "DA", "DO", "DAS", "DOS", "E", "LTDA", "ME", "EIRELI", "SA"]);
const palavras = s => N(s).replace(/[^A-Z0-9 ]+/g, " ").split(/\s+/).filter(w => w.length >= 3 && !PARADAS.has(w));

export function sugerirProjetos(art, projetos, discsDoProjeto) {
  const nomes = [...new Set([...palavras(art.contratante), ...palavras(art.proprietario)])];
  const cidade = N(art.obraCidade);
  return (projetos || []).map(p => {
    const alvo = palavras(`${p.cliente || ""} ${p.obs || ""}`);
    const comuns = nomes.filter(w => alvo.includes(w));
    const textoP = N(JSON.stringify({ c: p.cliente, e: p.endereco, ci: p.cidade, o: p.obra, l: p.local }));
    const mesmaCidade = !!cidade && textoP.includes(cidade);
    const dp = discsDoProjeto(p);
    const discComuns = art.disciplinas.filter(d => dp.includes(d) || (d === "PF" && dp.includes("PE"))).length;
    const pontos = comuns.length * 3 + (mesmaCidade ? 2 : 0) + discComuns * 0.5;
    const motivos = [comuns.length ? `nome confere (${comuns.map(w => w[0] + w.slice(1).toLowerCase()).join(" ")})` : "", mesmaCidade ? "mesma cidade" : "", discComuns ? `${discComuns} disciplina(s) em comum` : ""].filter(Boolean);
    return { p, pontos, motivos, nomeOk: comuns.length > 0 };
  }).filter(x => x.pontos >= 2).sort((a, b) => b.pontos - a.pontos);
}

// Disciplinas lidas → disciplinas do projeto escolhido (fundação entra no estrutural quando o projeto não tem PF)
export function disciplinasParaProjeto(artDiscs, projDiscs) {
  const r = new Set();
  artDiscs.forEach(d => {
    if (projDiscs.includes(d)) r.add(d);
    else if (d === "PF" && projDiscs.includes("PE")) r.add("PE");
    else if (projDiscs.length === 1 && projDiscs[0] === "GERAL") r.add("GERAL");
  });
  return [...r];
}
