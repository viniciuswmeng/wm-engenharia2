// Novidades e avisos mostrados na abertura do sistema (só equipe; o portal do cliente não usa isto).
// Para adicionar: um item novo com id único. Cada pessoa vê cada item uma vez (fica salvo no navegador).
// "ate": a partir do dia seguinte o item some sozinho. "de": só aparece a partir dessa data.
export const NOVIDADES = [
  {
    id: "recesso-2026", tipo: "aviso", icone: "🎄", ate: "2027-01-06",
    titulo: "Recesso de fim de ano",
    texto: "O escritório estará em recesso de 23 de dezembro a 6 de janeiro. Voltamos em 7 de janeiro de 2027.",
    pontos: [
      "Qualquer hora trabalhada no recesso entra automaticamente como hora extra no banco de horas.",
      "Os dias do recesso não contam como dias úteis nas horas previstas do mês.",
      "Projetos em andamento seguem com os prazos combinados; emergências: (33) 98416-1081.",
    ],
  },
  {
    id: "api-claude-2026-12", tipo: "novidade", icone: "🤖",
    titulo: "Use o Claude com os dados do sistema",
    texto: "O sistema agora tem um conector para o Claude: ele consulta projetos, contratos, parcelas e pendências para você, em conversa.",
    pontos: [
      "Peça ao Jonathan uma chave de acesso (cada pessoa tem a sua; só leitura, salvo combinado).",
      "No Claude: Configurações → Conectores → Adicionar conector personalizado → cole o endereço abaixo.",
      "Ao conectar, o sistema pede a chave. Nunca mande a chave por chat ou e-mail.",
    ],
    copiar: { rotulo: "Endereço do conector", valor: () => `${window.location.origin}/api/mcp` },
  },
  {
    id: "notas-fiscais-aba-2026-12", tipo: "novidade", icone: "🧾",
    titulo: "Notas fiscais ganharam aba própria",
    texto: "Pedidos de nota (do Pix e de pagamentos já recebidos), emissão, PDF da nota, certificado e dados fiscais agora ficam na aba Notas fiscais (só gestores).",
    pontos: ["Dá para editar os dados da nota no próprio pedido e baixar o PDF das notas emitidas."],
  },
  {
    id: "contratos-antigos-2026-12", tipo: "novidade", icone: "📄",
    titulo: "Contratos antigos e notas fiscais",
    texto: "Em Contratos, o botão \"Importar contrato antigo\" lê o PDF ou Word de um contrato feito antes do sistema e preenche os dados do cliente e da nota fiscal.",
    pontos: ["Ligue o contrato ao projeto para o Pix e a nota fiscal acharem o cliente."],
  },
  {
    id: "formularios-tentativas-2026-12", tipo: "novidade", icone: "📞",
    titulo: "Formulários: tentativas de contato",
    texto: "Marque \"Tentei contato, não respondeu\" em cada tentativa. Na 3ª sem resposta, o contato vai para Ignorado.",
  },
];

const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const chave = email => `wm_novidades_vistas:${String(email || "anon").toLowerCase()}`;
export function vistas(email) { try { return new Set(JSON.parse(localStorage.getItem(chave(email)) || "[]")); } catch { return new Set(); } }
export function marcarVistas(email, ids) {
  try { const s = vistas(email); ids.forEach(i => s.add(i)); localStorage.setItem(chave(email), JSON.stringify([...s].slice(-200))); } catch { /* navegador sem armazenamento */ }
}
export const ativas = () => { const h = hojeISO(); return NOVIDADES.filter(n => (!n.ate || h <= n.ate) && (!n.de || h >= n.de)); };
export const naoVistas = email => { const v = vistas(email); return ativas().filter(n => !v.has(n.id)); };
