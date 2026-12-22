// Recessos do escritório: dias que não contam como dia útil (horas previstas) e em que
// qualquer sessão de trabalho entra como hora extra (como folga).
export const RECESSOS = [
  { inicio: "2026-12-23", fim: "2027-01-06", nome: "Recesso de fim de ano" },
];
const isoLocal = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const recessoDe = (iso = isoLocal()) => RECESSOS.find(r => iso >= r.inicio && iso <= r.fim) || null;
