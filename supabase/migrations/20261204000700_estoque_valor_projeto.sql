-- =====================================================================
-- VALOR DO PROJETO (receita)
--
-- estoque_projetos.valor_contratado: quanto a empresa recebe pelo projeto
-- (aluguel cobrado do cliente / valor do contrato), digitado no cadastro.
--
-- estoque_vw_projetos ganha:
--   * valor_contratado
--   * resultado = valor_contratado - valor_perdido (materiais perdidos no projeto)
--
-- Rode depois da 000600. Pode rodar de novo.
-- =====================================================================

alter table public.estoque_projetos
  add column if not exists valor_contratado numeric(14,2) check (valor_contratado is null or valor_contratado >= 0);

comment on column public.estoque_projetos.valor_contratado is 'Receita do projeto (valor cobrado do cliente)';

-- A view usa p.*, então precisa ser recriada para incluir a coluna nova
drop view if exists public.estoque_vw_projetos;
create view public.estoque_vw_projetos
with (security_invoker = true) as
select
  p.*,
  pr.full_name as responsavel_nome,
  coalesce(t.itens, 0)::integer             as total_itens,
  coalesce(t.solicitado, 0)::integer        as total_solicitado,
  coalesce(t.enviado, 0)::integer           as total_enviado,
  coalesce(t.devolvido, 0)::integer         as total_devolvido,
  coalesce(t.perdido, 0)::integer           as total_perdido,
  coalesce(t.enviado - t.devolvido - t.perdido, 0)::integer as total_pendente_retorno,
  coalesce(t.solicitado - t.enviado, 0)::integer            as total_a_enviar,
  coalesce(t.valor_solicitado, 0)::numeric(14,2)        as valor_solicitado,
  coalesce(t.valor_enviado, 0)::numeric(14,2)           as valor_enviado,
  coalesce(t.valor_pendente_retorno, 0)::numeric(14,2)  as valor_pendente_retorno,
  coalesce(pd.valor_perdido, 0)::numeric(14,2)          as valor_perdido,
  coalesce(en.nome, p.local)                            as endereco_nome,
  public.estoque_endereco_texto(en)                     as endereco_texto,
  en.cidade                                             as endereco_cidade,
  en.uf                                                 as endereco_uf,
  (coalesce(p.valor_contratado, 0) - coalesce(pd.valor_perdido, 0))::numeric(14,2) as resultado
from public.estoque_projetos p
left join public.estoque_usuarios pr on pr.id = p.responsavel_id
left join public.estoque_enderecos en on en.id = p.endereco_id
left join lateral (
  select count(*) as itens,
         sum(i.quantidade_solicitada) as solicitado,
         sum(i.quantidade_enviada)    as enviado,
         sum(i.quantidade_devolvida)  as devolvido,
         sum(i.quantidade_perdida)    as perdido,
         sum(i.quantidade_solicitada * coalesce(m.valor_unitario, 0)) as valor_solicitado,
         sum(i.quantidade_enviada * coalesce(m.valor_unitario, 0))    as valor_enviado,
         sum((i.quantidade_enviada - i.quantidade_devolvida - i.quantidade_perdida) * coalesce(m.valor_unitario, 0)) as valor_pendente_retorno
    from public.estoque_projeto_itens i
    join public.estoque_materiais m on m.id = i.material_id
   where i.projeto_id = p.id
) t on true
left join lateral (
  select sum(mv.quantidade * coalesce(mv.valor_unitario, 0)) as valor_perdido
    from public.estoque_movimentacoes mv
   where mv.projeto_id = p.id and mv.tipo = 'perda'
) pd on true;

revoke all on public.estoque_vw_projetos from anon;
grant select on public.estoque_vw_projetos to authenticated;

notify pgrst, 'reload schema';
