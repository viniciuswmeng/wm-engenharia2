-- Apresentação animada do modelo 3D: o link do cliente pode abrir no modo padrão (técnico)
-- ou na apresentação animada (vistas, etiquetas, camadas e textos configurados pela equipe).
-- Rode no Supabase → SQL Editor (pode rodar de novo sem problema).
alter table public.modelos_ifc add column if not exists apresentacao jsonb;
do $$ begin
  alter table public.modelos_ifc add constraint modelos_ifc_apresentacao_tam check (apresentacao is null or pg_column_size(apresentacao) < 100000);
exception when duplicate_object then null; end $$;
