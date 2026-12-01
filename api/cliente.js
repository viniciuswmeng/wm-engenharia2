// api/cliente.js
// Endpoint público — retorna dados do projeto pelo token do cliente
// Chamado pela página /cliente/[token]

import { chaveServidor, authSb } from "./_sb.js";
import { registrar } from "./_seguranca.js";
export const config = { runtime: 'edge' };

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = chaveServidor();

async function supabaseGet(tabela, filtros = '') {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${tabela}?${filtros}`, {
    headers: {
      'apikey': SUPABASE_KEY,
      ...authSb(SUPABASE_KEY),
    }
  });
  if (!res.ok) throw new Error(`Supabase error: ${res.status}`);
  return res.json();
}

// Conjunto do modelo: "final" ou "preliminar" (modelos antigos: pelo nome do arquivo)
const faseDe = m => (m.fase === 'final' || m.fase === 'preliminar') ? m.fase : (/final/i.test(`${m.nome || ''} ${m.arquivo || ''}`) ? 'final' : 'preliminar');

// Link temporário (7 dias) para um arquivo do bucket privado das obras
async function linkAssinado(caminho, segundos = 7 * 86400) {
  try {
    const r = await fetch(`${SUPABASE_URL}/storage/v1/object/sign/obras-arquivos/${caminho.split('/').map(encodeURIComponent).join('/')}`, {
      method: 'POST', headers: { apikey: SUPABASE_KEY, ...authSb(SUPABASE_KEY), 'Content-Type': 'application/json' },
      body: JSON.stringify({ expiresIn: segundos }),
    });
    if (!r.ok) return '';
    const j = await r.json();
    const u = j.signedURL || j.signedUrl || '';
    return u ? (u.startsWith('http') ? u : `${SUPABASE_URL}/storage/v1${u.startsWith('/') ? '' : '/'}${u}`) : '';
  } catch { return ''; }
}

const JSON_H = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const VERSAO_OK = /^\d{4}-\d{2}-\d{2}$/;

// POST { token, acao: "aceite", versao } — registra o aceite dos Termos de uso / ciência da Política de Privacidade
// (prova do aceite: projeto, versão dos termos, data/hora, IP e navegador). Não devolve dados do projeto.
async function registrarAceite(req) {
  let corpo;
  try { const txt = await req.text(); if (txt.length > 2000) throw 0; corpo = JSON.parse(txt); } catch { await registrar(req, 'dados_invalidos', { rota: 'cliente-aceite' }); return new Response(JSON.stringify({ error: 'Dados inválidos' }), { status: 400, headers: JSON_H }); }
  const token = typeof corpo?.token === 'string' ? corpo.token.slice(0, 200) : '';
  const versao = typeof corpo?.versao === 'string' ? corpo.versao : '';
  if (!token || corpo?.acao !== 'aceite' || !VERSAO_OK.test(versao)) return new Response(JSON.stringify({ error: 'Dados inválidos' }), { status: 400, headers: JSON_H });
  const projetos = await supabaseGet('projetos', `token_cliente=eq.${encodeURIComponent(token)}&select=id,link_cliente_ativo`);
  if (!projetos?.length || !projetos[0].link_cliente_ativo) { await registrar(req, 'token_invalido', { rota: 'cliente-aceite' }); return new Response(JSON.stringify({ error: 'Link inválido ou expirado' }), { status: 404, headers: JSON_H }); }
  const ip = String(req.headers.get('x-real-ip') || (req.headers.get('x-forwarded-for') || '').split(',')[0] || '').trim().slice(0, 64);
  const r = await fetch(`${SUPABASE_URL}/rest/v1/portal_aceites`, {
    method: 'POST', headers: { apikey: SUPABASE_KEY, ...authSb(SUPABASE_KEY), 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ projeto_id: projetos[0].id, versao, documento: 'termos_privacidade_cookies', ip, navegador: String(req.headers.get('user-agent') || '').slice(0, 200) }),
  }).catch(() => null);
  return new Response(JSON.stringify({ ok: !!r?.ok }), { status: 200, headers: JSON_H });
}

export default async function handler(req) {
  if (req.method === 'POST') {
    try { return await registrarAceite(req); } catch { return new Response(JSON.stringify({ error: 'Erro interno' }), { status: 500, headers: JSON_H }); }
  }
  const url    = new URL(req.url);
  const token  = url.searchParams.get('token');

  if (!token) {
    return new Response(JSON.stringify({ error: 'Token obrigatório' }), {
      status: 400, headers: { 'Content-Type': 'application/json' }
    });
  }

  try {
    // Buscar projeto pelo token
    const projetos = await supabaseGet('projetos',
      `token_cliente=eq.${encodeURIComponent(token)}&select=*`
    );

    if (!projetos || projetos.length === 0) {
      await registrar(req, 'token_invalido', { rota: 'cliente' });
      return new Response(JSON.stringify({ error: 'Link inválido ou expirado' }), {
        status: 404, headers: { 'Content-Type': 'application/json' }
      });
    }

    const projeto = projetos[0];

    // Verificar se link está ativo
    if (!projeto.link_cliente_ativo) {
      return new Response(JSON.stringify({ error: 'Este link foi desativado pelo escritório' }), {
        status: 403, headers: { 'Content-Type': 'application/json' }
      });
    }

    // Modelos 3D (IFC) com link ativo — tabela opcional (ignora se ainda não existir)
    const modelos3d = await supabaseGet('modelos_ifc',
      `projeto_id=eq.${encodeURIComponent(projeto.id)}&link_ativo=eq.true&order=created_at.desc&select=*`
    ).catch(() => []);

    // Apresentação de interiores publicada (tabela opcional)
    const apres = await supabaseGet('apresentacoes_interiores',
      `projeto_id=eq.${encodeURIComponent(projeto.id)}&status=eq.publicada&order=versao.desc&limit=1&select=versao,publicada_em,respondida_em,dados,respostas`
    ).catch(() => []);
    const apresentacao = apres[0] ? (() => {
      const v = apres[0], amb = (v.dados && v.dados.ambientes) || [], r = v.respostas || {};
      return { versao: v.versao, publicadaEm: v.publicada_em, respondidaEm: v.respondida_em, ambientes: amb.length,
        capa: (v.dados.capa && v.dados.capa.imagem) || (amb[0] && amb[0].imagens && amb[0].imagens[0]) || '',
        aprovados: amb.filter(a => r[a.id] && r[a.id].decisao === 'ok').length, ajustes: amb.filter(a => r[a.id] && r[a.id].decisao === 'aj').length,
        link: `/apresentacao/${token}` };
    })() : null;

    // Formulário de cadastro (briefing) da obra ligada a este projeto — tabelas opcionais
    let formularios = [], atas = [];
    try {
      const filtro = encodeURIComponent(JSON.stringify([projeto.id]));
      const obras = await supabaseGet('obras', `select=id,nome,atas:dados->atas&dados->wm=cs.${filtro}`);
      // Atas de reunião da obra: assinadas (com link para baixar) ou aguardando assinatura
      for (const o of obras) {
        for (const a of (Array.isArray(o.atas) ? o.atas : [])) {
          const assinadas = Array.isArray(a.signed) ? a.signed : [];
          if (!assinadas.length && !a.pdfAt) continue; // rascunho ainda em edição: não aparece
          const ultima = assinadas[assinadas.length - 1];
          atas.push({ numero: a.num || '', data: a.date || '', assunto: a.subject || '', obra: o.nome || '',
            situacao: ultima ? 'assinada' : 'aguardando', assinadaEm: ultima?.date || null,
            link: ultima && /^[^/\\]+$/.test(String(ultima.file || '')) && !String(ultima.file).includes('..') ? await linkAssinado(`atas_assinadas/${ultima.file}`) : '' });
        }
      }
      atas.sort((x, y) => String(y.data).localeCompare(String(x.data)));
      if (obras.length) {
        const ids = obras.map(o => String(o.id)).filter(x => /^[A-Za-z0-9_-]{1,80}$/.test(x)).map(x => `"${x}"`).join(',');
        const brief = await supabaseGet('obras_briefing', `obra_id=in.(${ids})&select=token,obra_id,resposta,updated_at`);
        formularios = brief.map(b => {
          const r = b.resposta || {};
          const obra = obras.find(o => o.id === b.obra_id);
          return { link: `/briefing/${b.token}`, obra: obra?.nome || '', situacao: r.status === 'enviado' ? 'enviado' : r.status === 'rascunho' ? 'rascunho' : 'pendente',
            enviadoEm: r.enviadoEm ? new Date(r.enviadoEm).toISOString() : null, atualizadoEm: r.atualizadoEm ? new Date(r.atualizadoEm).toISOString() : null };
        });
      }
    } catch (e) { console.error('briefing:', e.message); }

    // Documentos para assinatura eletrônica (termos de etapa, atas, contrato) — tabela opcional
    const documentos = (await supabaseGet('documentos_assinatura',
      `projeto_id=eq.${encodeURIComponent(projeto.id)}&status=in.(aguardando,assinado)&order=created_at.desc&select=tipo,titulo,status,token,codigo,liberado_em,concluido_em,signatarios`
    ).catch(() => [])).filter(d => /^[A-Za-z0-9_-]{24,64}$/.test(d.token || '')).map(d => ({
      tipo: d.tipo, titulo: d.titulo, situacao: d.status, codigo: d.codigo || '', enviadoEm: d.liberado_em, concluidoEm: d.concluido_em,
      signatarios: (Array.isArray(d.signatarios) ? d.signatarios : []).length, link: `/assinar/${d.token}`,
    }));

    // ARTs emitidas (controle de ARTs) — só as marcadas para o portal; PDF por link temporário (1 dia)
    const NOMES_ART = { PE:'Projeto Estrutural', PR:'Projeto de Reforço', LT:'Laudo Técnico', EL:'Projeto Elétrico', PH:'Projeto Hidrossanitário',
      PA:'Projeto Arquitetônico', PF:'Projeto de Fundação', CT:'Consultoria', CB:'Compatibilização', PI:'Projeto de Interiores', GERAL:'Projeto' };
    const artsRaw = await supabaseGet('projeto_arts',
      `projeto_id=eq.${encodeURIComponent(projeto.id)}&situacao=eq.emitida&visivel_cliente=eq.true&arquivo_caminho=not.is.null&order=data_emissao.desc.nullslast&select=disciplina,numero,responsavel,data_emissao,arquivo_caminho`
    ).catch(() => []);
    // uma ART pode cobrir várias disciplinas (mesmo PDF): junta numa linha só
    const porArquivo = new Map();
    (artsRaw || []).filter(a => /^arts\/[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+\.pdf$/.test(a.arquivo_caminho || '')).forEach(a => {
      const g = porArquivo.get(a.arquivo_caminho);
      if (g) g.discs.push(a.disciplina); else porArquivo.set(a.arquivo_caminho, { ...a, discs: [a.disciplina] });
    });
    const arts = (await Promise.all([...porArquivo.values()].slice(0, 30).map(async a => ({
      disciplina: a.discs.map(d => NOMES_ART[d] || d).join(', '), numero: String(a.numero || '').slice(0, 40), responsavel: String(a.responsavel || '').slice(0, 120),
      data: a.data_emissao || null, link: await linkAssinado(a.arquivo_caminho, 86400),
    })))).filter(a => a.link);

    // Entregas publicadas (pastas do Drive) — coluna opcional
    const entregas = (Array.isArray(projeto.entregas_portal) ? projeto.entregas_portal : []).map(p => ({
      id: p.id, tipo: p.tipo === 'final' ? 'final' : 'parcial', titulo: p.titulo || '', nota: p.nota || '', data: p.data || null,
      atualizadoEm: p.atualizadoEm || null, pastaLink: p.pastaLink || '',
      arquivos: (p.arquivos || []).map(a => ({
        nome: a.nome, pasta: a.pasta || '', tamanho: a.tamanho || 0, tipo: a.tipo || '',
        ver: `https://drive.google.com/file/d/${encodeURIComponent(a.id)}/view`,
        baixar: /^application\/vnd\.google-apps\./.test(a.tipo || '') ? `https://drive.google.com/file/d/${encodeURIComponent(a.id)}/view` : `https://drive.google.com/uc?export=download&id=${encodeURIComponent(a.id)}`,
      })),
    })).sort((a, b) => String(b.data || '').localeCompare(String(a.data || '')));

    // Retornar apenas dados públicos (sem financeiro, sem dados internos)
    const dadosPublicos = {
      // Identificação
      codigo:               projeto.codigo,
      cliente:              projeto.cliente,
      tipo:                 projeto.tipo,
      status:               projeto.status,
      // Responsáveis
      responsavel:          projeto.responsavel || '',
      coresponsavel:        projeto.coresponsavel || '',
      coresponsavel2:       projeto.coresponsavel2 || '',
      coresponsavel3:       projeto.coresponsavel3 || '',
      // Contrato e prazo
      dataContrato:         projeto.data_contrato || null,
      prazo:                projeto.prazo || 0,
      dataEntregaPrevista:  projeto.data_entrega_prevista || null,
      dataEntregaReal:      projeto.data_entrega_real || null,
      driveEntregaveis:      projeto.drive_entregaveis || '',
      // Disciplinas e o que já foi entregue (entrega parcial por disciplina)
      disciplinas: (() => {
        const NOMES = { PE:'Projeto Estrutural', PR:'Projeto de Reforço', LT:'Laudo Técnico', EL:'Projeto Elétrico', PH:'Projeto Hidrossanitário',
          PA:'Projeto Arquitetônico', PF:'Projeto de Fundação', CT:'Consultoria', CB:'Compatibilização', PI:'Projeto de Interiores' };
        const disc = Array.isArray(projeto.disciplinas) ? projeto.disciplinas : [];
        const linhas = disc.length && disc[0]?.usuarioNome !== undefined
          ? disc.flatMap(m => (m.disciplinas || []).map(id => ({ id, entregue: (m.discEntregues || {})[id] || null, pausada: !!(m.discPausadas || {})[id] })))
          : disc.filter(d => d?.id).map(d => ({ id: d.id, entregue: d.entregue || null, pausada: !!d.pausada }));
        const porId = new Map();
        linhas.forEach(l => { const a = porId.get(l.id); if (!a || (l.entregue && !a.entregue)) porId.set(l.id, l); });
        const pd = (projeto.progresso_disciplinas && typeof projeto.progresso_disciplinas === 'object') ? projeto.progresso_disciplinas : {};
        return [...porId.values()].map(l => ({ nome: NOMES[l.id] || l.id, entregue: l.entregue, situacao: l.entregue ? 'entregue' : l.pausada ? 'pausada' : 'andamento',
          progresso: l.entregue ? 100 : Math.max(0, Math.min(100, Math.round(Number(pd[l.id]) || 0))) }));
      })(),
      // Modelos 3D
      modelos3d: (modelos3d || []).map(m => ({ nome: m.nome, disciplina: m.disciplina || '', versao: m.versao || '', link: `/modelo/${m.token}`, data: m.created_at, fase: faseDe(m) })),
      // Link com os modelos sobrepostos de cada conjunto (preliminar e final)
      conjuntos3d: ['preliminar', 'final'].map(f => {
        const l = (modelos3d || []).filter(m => faseDe(m) === f);
        return { fase: f, link: l.length > 1 ? `/modelo/${l.slice(0, 10).map(m => m.token).join('-')}` : '', total: l.length };
      }),
      formularios,
      apresentacao,
      atas,
      documentos,
      arts,
      entregas,
      // Portal
      progresso:            projeto.progresso || 0,
      obs:                  projeto.obs_cliente || '',
    };

    return new Response(JSON.stringify(dadosPublicos), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      }
    });

  } catch (err) {
    console.error('Erro cliente API:', err);
    return new Response(JSON.stringify({ error: 'Erro interno' }), {
      status: 500, headers: { 'Content-Type': 'application/json' }
    });
  }
}
