// Regras do controle de ARTs. Módulo puro: usado na página ARTs, no sino (lembretes) e no servidor (cron da manhã).
import { DISCIPLINAS_ART } from "./nomes.js";

const up = s => String(s || "").toUpperCase();
export const concluido = p => !!p && (["CONCLUÍDO", "CONCLUIDO"].includes(up(p.status)) || !!p.dataEntregaReal);

// Disciplinas do projeto que precisam de ART: as da equipe do projeto; sem equipe, a do código (ex.: 04.PE.0326 → PE)
export function disciplinasArt(p) {
  const disc = Array.isArray(p?.disciplinas) ? p.disciplinas : [];
  const ids = disc.length && disc[0]?.usuarioNome !== undefined
    ? disc.flatMap(m => m?.disciplinas || [])
    : disc.map(d => d?.id).filter(Boolean);
  const unicos = [...new Set(ids.map(up).filter(x => /^[A-Z]{2,6}$/.test(x)))];
  if (unicos.length) return unicos;
  const m = String(p?.codigo || p?.id || "").toUpperCase().match(/^\d+\.([A-Z]{2})\./);
  return [m && DISCIPLINAS_ART[m[1]] ? m[1] : "GERAL"];
}

// Situação de cada disciplina: { disciplina, art (registro) | null, ok }
export function situacaoArts(p, arts) {
  const doProj = (arts || []).filter(a => a.projeto_id === p.id);
  const lista = disciplinasArt(p);
  // ARTs registradas em disciplinas que não estão mais na equipe também aparecem
  doProj.forEach(a => { if (!lista.includes(a.disciplina)) lista.push(a.disciplina); });
  return lista.map(d => {
    const as = doProj.filter(a => a.disciplina === d);
    const ok = as.some(a => (a.situacao === "emitida" && a.arquivo_caminho) || a.situacao === "dispensada");
    return { disciplina: d, arts: as, ok };
  });
}
export const pendentesArt = (p, arts) => (concluido(p) ? situacaoArts(p, arts).filter(s => !s.ok) : []);
