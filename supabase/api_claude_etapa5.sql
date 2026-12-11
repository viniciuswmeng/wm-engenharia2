-- ═══════════════════════════════════════════════════════════════════════════
-- API DO CLAUDE — ETAPA 5 (emissão da NFS-e pelo app do Windows)
-- Supabase → SQL Editor → cole tudo → Run. Pode rodar mais de uma vez.
-- Precisa ter rodado antes: api_claude.sql e api_claude_etapa3.sql
--
-- registrar_emissao_pedido: o app do Windows, depois de emitir na Receita, grava número e chave no pedido.
--   • Só o aprovador (eh_aprovador_api) e só em pedido de nota CONFIRMADO.
--   • Nota do ambiente de TESTE (2) fica só no histórico de testes: o pedido continua "confirmado".
-- ═══════════════════════════════════════════════════════════════════════════
create or replace function public.registrar_emissao_pedido(p_id uuid, p_numero text, p_chave text, p_data date, p_ambiente int, p_dps text default '')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  ped public.api_pedidos%rowtype;
  reg jsonb;
begin
  if not public.eh_aprovador_api() then raise exception 'Só o aprovador pode registrar a emissão.'; end if;
  if coalesce(p_chave, '') !~ '^[0-9]{50}$' then raise exception 'Chave de acesso inválida.'; end if;
  if coalesce(p_numero, '') !~ '^[0-9]{0,15}$' then raise exception 'Número da NFS-e inválido.'; end if;
  if p_ambiente not in (1, 2) then raise exception 'Ambiente inválido.'; end if;
  if p_data is null or p_data > (now() at time zone 'America/Sao_Paulo')::date + 1 then raise exception 'Data inválida.'; end if;
  select * into ped from public.api_pedidos where id = p_id for update;
  if not found or ped.tipo <> 'nota' then raise exception 'Pedido de nota não encontrado.'; end if;
  if ped.status = 'emitida' then
    if ped.resultado ->> 'chave' = p_chave then return jsonb_build_object('ok', true, 'status', 'emitida', 'repetido', true); end if;
    raise exception 'Este pedido já tem outra nota registrada.';
  end if;
  if ped.status <> 'confirmado' then raise exception 'O pedido não está confirmado (%).', ped.status; end if;
  reg := jsonb_build_object('numero', p_numero, 'chave', p_chave, 'data', p_data, 'ambiente', p_ambiente, 'dps', left(coalesce(p_dps, ''), 30),
                            'registradoEm', now(), 'por', lower(coalesce(auth.jwt() ->> 'email', '')), 'origem', 'app do Windows');
  if p_ambiente = 2 then
    update public.api_pedidos set resultado = jsonb_set(coalesce(resultado, '{}'::jsonb), '{testes}', coalesce(resultado -> 'testes', '[]'::jsonb) || jsonb_build_array(reg)), atualizado_em = now() where id = p_id;
    return jsonb_build_object('ok', true, 'status', 'confirmado', 'teste', true);
  end if;
  update public.api_pedidos set status = 'emitida', resultado = coalesce(resultado, '{}'::jsonb) || reg, atualizado_em = now() where id = p_id;
  return jsonb_build_object('ok', true, 'status', 'emitida');
end $$;
revoke all on function public.registrar_emissao_pedido(uuid, text, text, date, int, text) from public, anon;
grant execute on function public.registrar_emissao_pedido(uuid, text, text, date, int, text) to authenticated;
notify pgrst, 'reload schema';
select 'ok' as etapa5;
