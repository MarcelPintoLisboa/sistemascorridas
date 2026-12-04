-- =====================================================================
-- PREÇOS, VOLUME FINANCEIRO E RELATÓRIOS
-- =====================================================================

-- 1. Preço do material congelado em cada movimentação
--    (uma perda de hoje é valorizada pelo preço de hoje, mesmo que o preço mude depois)
alter table public.estoque_movimentacoes
  add column if not exists valor_unitario numeric(12,2);

create or replace function public.estoque_fn_mov_valor()
returns trigger language plpgsql as $$
begin
  if new.valor_unitario is null then
    select valor_unitario into new.valor_unitario
      from public.estoque_materiais where id = new.material_id;
  end if;
  return new;
end $$;

drop trigger if exists estoque_movimentacoes_valor on public.estoque_movimentacoes;
create trigger estoque_movimentacoes_valor
  before insert on public.estoque_movimentacoes
  for each row execute function public.estoque_fn_mov_valor();

update public.estoque_movimentacoes mv
   set valor_unitario = m.valor_unitario
  from public.estoque_materiais m
 where m.id = mv.material_id and mv.valor_unitario is null;

alter table public.estoque_materiais
  drop constraint if exists estoque_materiais_valor_positivo;
alter table public.estoque_materiais
  add constraint estoque_materiais_valor_positivo check (valor_unitario is null or valor_unitario >= 0);

-- 2. Materiais com valores (colunas novas ao final para manter compatibilidade)
create or replace view public.estoque_vw_materiais
with (security_invoker = true) as
select
  m.*,
  c.nome                                             as categoria_nome,
  (m.quantidade_total - m.quantidade_disponivel)     as quantidade_em_uso,
  coalesce(r.reservado, 0)::integer                  as quantidade_reservada,
  (m.quantidade_disponivel - coalesce(r.reservado, 0))::integer as quantidade_livre,
  f.caminho                                          as foto_principal,
  (m.quantidade_total * coalesce(m.valor_unitario, 0))::numeric(14,2)                              as valor_total,
  (m.quantidade_disponivel * coalesce(m.valor_unitario, 0))::numeric(14,2)                         as valor_em_estoque,
  ((m.quantidade_total - m.quantidade_disponivel) * coalesce(m.valor_unitario, 0))::numeric(14,2)  as valor_em_uso
from public.estoque_materiais m
left join public.estoque_categorias c on c.id = m.categoria_id
left join lateral (
  select sum(i.quantidade_solicitada - i.quantidade_enviada) as reservado
    from public.estoque_projeto_itens i
    join public.estoque_projetos p on p.id = i.projeto_id
   where i.material_id = m.id
     and p.status in ('planejamento','em_andamento')
) r on true
left join lateral (
  select caminho from public.estoque_material_fotos
   where material_id = m.id
   order by principal desc, ordem, created_at
   limit 1
) f on true;

-- 3. Projetos com valores
create or replace view public.estoque_vw_projetos
with (security_invoker = true) as
select
  p.*,
  pr.nome as responsavel_nome,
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
  coalesce(pd.valor_perdido, 0)::numeric(14,2)          as valor_perdido
from public.estoque_projetos p
left join public.estoque_perfis pr on pr.id = p.responsavel_id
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

-- 4. Movimentações com valor (base dos relatórios por período)
drop view if exists public.estoque_vw_movimentacoes;
create view public.estoque_vw_movimentacoes
with (security_invoker = true) as
select
  mv.id, mv.tipo, mv.material_id, mv.projeto_id, mv.quantidade, mv.valor_unitario,
  (mv.quantidade * coalesce(mv.valor_unitario, 0))::numeric(14,2) as valor_total,
  mv.usuario_nome, mv.observacao, mv.created_at,
  m.nome   as material_nome,
  m.codigo as material_codigo,
  m.unidade,
  c.nome   as categoria_nome,
  p.nome   as projeto_nome
from public.estoque_movimentacoes mv
join public.estoque_materiais m on m.id = mv.material_id
left join public.estoque_categorias c on c.id = m.categoria_id
left join public.estoque_projetos p on p.id = mv.projeto_id;

revoke all on public.estoque_vw_movimentacoes from anon;
grant select on public.estoque_vw_movimentacoes, public.estoque_vw_materiais, public.estoque_vw_projetos to authenticated;
