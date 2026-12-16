-- Formulários: etapa "ignorado" (contato sem resposta depois de 3 tentativas).
-- Rode uma vez no SQL Editor do Supabase. Pode rodar de novo sem problema.
alter table public.formulario_respostas drop constraint if exists formulario_respostas_etapa_ck;
alter table public.formulario_respostas add constraint formulario_respostas_etapa_ck
  check (etapa in ('pendente','contato_feito','em_elaboracao','enviado','aprovado','negado','ignorado'));
