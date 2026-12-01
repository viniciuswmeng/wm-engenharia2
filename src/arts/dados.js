// Controle de ARTs — dados (tabela projeto_arts + PDF no bucket privado obras-arquivos, pasta arts/).
import { supabase } from "../supabase.js";

const BUCKET = "obras-arquivos";
export const MAX_MB = 15;
export const faltaTabelaArts = e => /projeto_arts|relation|does not exist|schema cache/i.test(e?.message || "");
const avisarMudanca = () => { try { window.dispatchEvent(new Event("wm-arts-mudou")); } catch { /* ok */ } };
const seguro = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^[._]+/, "").slice(0, 60) || "x";

export async function listarArts() {
  const { data, error } = await supabase.from("projeto_arts").select("*").order("created_at", { ascending: false }).limit(5000);
  if (error) throw error;
  return data || [];
}

// Confere se o arquivo é mesmo um PDF (assinatura %PDF no começo), não só pela extensão
async function ehPdf(file) {
  try { const b = new Uint8Array(await file.slice(0, 5).arrayBuffer()); return String.fromCharCode(...b).startsWith("%PDF"); } catch { return false; }
}

// Registra a ART emitida: sobe o PDF e grava o registro. Se a gravação falhar, apaga o PDF enviado.
// Uma ART pode cobrir várias disciplinas: um PDF só, um registro por disciplina (ligados pelo mesmo arquivo)
export async function registrarArt({ projetoId, disciplinas, numero, responsavel, dataEmissao, arquivo, visivelCliente = true, por }) {
  if (!arquivo) throw new Error("Anexe o PDF da ART.");
  if (!/\.pdf$/i.test(arquivo.name) || !(await ehPdf(arquivo))) throw new Error("O arquivo precisa ser o PDF da ART.");
  if (arquivo.size > MAX_MB * 1048576) throw new Error(`O PDF passa de ${MAX_MB} MB.`);
  const num = String(numero || "").trim();
  if (!num) throw new Error("Informe o número da ART.");
  if (num.length > 40) throw new Error("Número da ART muito longo.");
  const discs = [...new Set((disciplinas || []).filter(d => /^[A-Z]{2,6}$/.test(d)))];
  if (!discs.length) throw new Error("Marque pelo menos uma disciplina coberta pela ART.");
  const caminho = `arts/${seguro(projetoId)}/${seguro(discs.join("_"))}-${seguro(num)}-${Date.now().toString(36)}.pdf`;
  const up = await supabase.storage.from(BUCKET).upload(caminho, arquivo, { contentType: "application/pdf", upsert: false });
  if (up.error) throw new Error("Não foi possível enviar o PDF: " + up.error.message);
  const base = {
    projeto_id: projetoId, situacao: "emitida", numero: num, responsavel: String(responsavel || "").slice(0, 120),
    data_emissao: dataEmissao || null, arquivo_caminho: caminho, arquivo_nome: String(arquivo.name).slice(0, 160), arquivo_tamanho: arquivo.size,
    visivel_cliente: !!visivelCliente, criado_por: String(por || "").slice(0, 80),
  };
  const { data, error } = await supabase.from("projeto_arts").insert(discs.map(disciplina => ({ ...base, disciplina }))).select();
  if (error) { await supabase.storage.from(BUCKET).remove([caminho]).catch(() => {}); throw error; }
  avisarMudanca();
  return data;
}

// Disciplina que não precisa de ART (ex.: projeto antigo já regularizado, consultoria sem ART) — exige motivo
export async function dispensarArt({ projetoId, disciplina, motivo, por }) {
  const m = String(motivo || "").trim();
  if (!m) throw new Error("Informe o motivo da dispensa.");
  const { data, error } = await supabase.from("projeto_arts").insert({ projeto_id: projetoId, disciplina, situacao: "dispensada", motivo: m.slice(0, 300), visivel_cliente: false, criado_por: String(por || "").slice(0, 80) }).select().single();
  if (error) throw error;
  avisarMudanca();
  return data;
}

export async function mudarVisibilidade(a, visivel) {
  const q = supabase.from("projeto_arts").update({ visivel_cliente: !!visivel, updated_at: new Date().toISOString() });
  const { error } = a.arquivo_caminho ? await q.eq("arquivo_caminho", a.arquivo_caminho) : await q.eq("id", a.id);
  if (error) throw error;
}

// Excluir uma ART emitida tira o registro de todas as disciplinas que ela cobre (e apaga o PDF)
export async function excluirArt(a) {
  const q = supabase.from("projeto_arts").delete();
  const { error } = a.situacao === "emitida" && a.arquivo_caminho ? await q.eq("arquivo_caminho", a.arquivo_caminho) : await q.eq("id", a.id);
  if (error) throw error;
  if (a.arquivo_caminho) await supabase.storage.from(BUCKET).remove([a.arquivo_caminho]).catch(() => {});
  avisarMudanca();
}

export async function linkPdf(caminho) {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(caminho, 600);
  if (error) throw new Error("Não foi possível abrir o PDF.");
  return data.signedUrl;
}

// Registro na linha do tempo do portal (opcional: se a tabela não existir, segue sem)
export async function registrarNaLinhaDoTempo(projetoId, titulo, descricao, autor) {
  try {
    await supabase.from("atualizacoes_projeto").insert({ projeto_id: projetoId, tipo: "art", titulo, descricao, autor_id: autor?.id || null, autor_nome: autor?.nome || "", icone: "🧾", visivel_cliente: true });
  } catch { /* segue */ }
}
