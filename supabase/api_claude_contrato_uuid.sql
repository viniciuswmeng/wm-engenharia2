-- API do Claude: o id dos contratos no banco é UUID, mas api_pedidos.contrato_id foi criado como número.
-- Passa a coluna para texto (aceita UUID e números antigos). Rode uma vez no SQL Editor do Supabase.
alter table public.api_pedidos alter column contrato_id type text using contrato_id::text;
