-- Controle de ARTs (Anotação de Responsabilidade Técnica) por projeto e disciplina.
-- Rode este arquivo inteiro no Supabase → SQL Editor (pode rodar de novo sem problema).
--
-- • Projeto concluído com disciplina sem ART registrada → alerta todo dia (sino + notificação da manhã)
--   até a ART ser marcada como emitida com o PDF anexado (ou dispensada, com motivo).
-- • ART emitida com PDF aparece no Portal do Cliente (link temporário gerado pelo servidor).
-- Segurança: só a equipe lê e grava (RLS com eh_equipe()); o cliente nunca acessa a tabela —
-- o portal recebe só número, disciplina, data e um link temporário do PDF.

create extension if not exists pgcrypto;

create table if not exists public.projeto_arts (
  id               uuid primary key default gen_random_uuid(),
  projeto_id       text not null,
  disciplina       text not null default 'GERAL' check (disciplina ~ '^[A-Z]{2,6}$'),
  situacao         text not null default 'emitida' check (situacao in ('emitida','dispensada')),
  numero           text not null default '' check (char_length(numero) <= 40),
  responsavel      text not null default '' check (char_length(responsavel) <= 120),
  data_emissao     date,
  arquivo_caminho  text check (arquivo_caminho is null or arquivo_caminho ~ '^arts/[A-Za-z0-9._-]+/[A-Za-z0-9._-]+\.pdf$'),
  arquivo_nome     text not null default '' check (char_length(arquivo_nome) <= 160),
  arquivo_tamanho  bigint not null default 0,
  motivo           text not null default '' check (char_length(motivo) <= 300),   -- quando dispensada
  visivel_cliente  boolean not null default true,
  criado_por       text not null default '',
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  -- emitida exige número e PDF; dispensada exige motivo
  constraint projeto_arts_completa check (
    (situacao = 'emitida' and arquivo_caminho is not null and char_length(btrim(numero)) > 0)
    or (situacao = 'dispensada' and char_length(btrim(motivo)) > 0))
);
create index if not exists projeto_arts_projeto on public.projeto_arts (projeto_id, disciplina);

alter table public.projeto_arts enable row level security;
drop policy if exists "equipe arts" on public.projeto_arts;
create policy "equipe arts" on public.projeto_arts for all to authenticated
  using (public.eh_equipe()) with check (public.eh_equipe());
