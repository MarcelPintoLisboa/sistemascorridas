-- =====================================================================
-- ENDEREÇOS: onde cada endereço aparece para escolha
--
-- estoque_enderecos.usar_materiais: aparece no campo "Depósito" do cadastro de materiais
-- estoque_enderecos.usar_projetos : aparece no campo "Local do evento" do cadastro de projetos
-- Pode marcar os dois ou nenhum. Os endereços já cadastrados começam conforme o tipo:
--   depósito -> materiais; local de evento -> projetos; outro -> os dois.
-- (Um projeto/material que já usa o endereço continua mostrando-o, mesmo desmarcado.)
--
-- Rode depois da 000700. Pode rodar de novo.
-- =====================================================================

do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'estoque_enderecos' and column_name = 'usar_materiais') then
    alter table public.estoque_enderecos add column usar_materiais boolean not null default false;
    alter table public.estoque_enderecos add column usar_projetos  boolean not null default false;
    update public.estoque_enderecos
       set usar_materiais = tipo in ('deposito', 'outro'),
           usar_projetos  = tipo in ('evento', 'outro');
  end if;
end $$;

comment on column public.estoque_enderecos.usar_materiais is 'Aparece para escolha no cadastro de materiais (depósito)';
comment on column public.estoque_enderecos.usar_projetos  is 'Aparece para escolha no cadastro de projetos (local do evento)';

notify pgrst, 'reload schema';
