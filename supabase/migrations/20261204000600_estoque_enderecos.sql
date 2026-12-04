-- =====================================================================
-- CADASTRO DE ENDEREÇOS
--
-- estoque_enderecos: locais usados pelo sistema (depósitos e locais de evento).
--   * Projetos: endereco_id = onde acontece a corrida (substitui o texto "local").
--   * Materiais: endereco_id = depósito onde o material fica guardado
--                (o campo "localizacao" continua como a posição: galpão, prateleira...).
-- As telas puxam os dados do endereço pelas views estoque_vw_projetos / estoque_vw_materiais.
--
-- Rode depois da 000500. Pode rodar de novo.
-- (No SQL Editor, se perguntar sobre RLS, escolha rodar SEM habilitar.)
-- =====================================================================

create table if not exists public.estoque_enderecos (
  id           uuid primary key default gen_random_uuid(),
  nome         text not null unique,                       -- apelido: "Depósito principal", "Parque Ibirapuera"
  tipo         text not null default 'evento' check (tipo in ('deposito', 'evento', 'outro')),
  cep          text,
  logradouro   text,
  numero       text,
  complemento  text,
  bairro       text,
  cidade       text,
  uf           text check (uf is null or uf ~ '^[A-Z]{2}$'),
  referencia   text,
  ativo        boolean not null default true,
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
comment on table public.estoque_enderecos is 'Endereços (depósitos e locais de evento) usados em projetos e materiais';

drop trigger if exists estoque_enderecos_updated_at on public.estoque_enderecos;
create trigger estoque_enderecos_updated_at before update on public.estoque_enderecos
  for each row execute function public.estoque_fn_updated_at();
drop trigger if exists estoque_enderecos_auditoria on public.estoque_enderecos;
create trigger estoque_enderecos_auditoria after insert or update or delete on public.estoque_enderecos
  for each row execute function public.estoque_fn_auditoria();

-- Endereço em uma linha: "Rua X, 100, Sala 2, Centro, São Paulo - SP, 01000-000"
create or replace function public.estoque_endereco_texto(e public.estoque_enderecos)
returns text language sql immutable as $$
  select nullif(concat_ws(', ',
    nullif(trim(coalesce(e.logradouro, '')), ''),
    nullif(trim(coalesce(e.numero, '')), ''),
    nullif(trim(coalesce(e.complemento, '')), ''),
    nullif(trim(coalesce(e.bairro, '')), ''),
    nullif(concat_ws(' - ', nullif(trim(coalesce(e.cidade, '')), ''), nullif(e.uf, '')), ''),
    nullif(trim(coalesce(e.cep, '')), '')
  ), '')
$$;

-- ---------------------------------------------------------------- vínculos
alter table public.estoque_projetos  add column if not exists endereco_id uuid references public.estoque_enderecos(id) on delete set null;
alter table public.estoque_materiais add column if not exists endereco_id uuid references public.estoque_enderecos(id) on delete set null;
create index if not exists estoque_projetos_endereco_idx  on public.estoque_projetos(endereco_id);
create index if not exists estoque_materiais_endereco_idx on public.estoque_materiais(endereco_id);

-- o "local" digitado nos projetos vira um endereço cadastrado
insert into public.estoque_enderecos (nome, tipo)
select distinct trim(local), 'evento' from public.estoque_projetos
 where nullif(trim(local), '') is not null
on conflict (nome) do nothing;
update public.estoque_projetos p set endereco_id = e.id
  from public.estoque_enderecos e
 where p.endereco_id is null and nullif(trim(p.local), '') is not null and e.nome = trim(p.local);

-- ---------------------------------------------------------------- views (recriadas com os dados do endereço)
drop view if exists public.estoque_vw_materiais;
create view public.estoque_vw_materiais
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
  ((m.quantidade_total - m.quantidade_disponivel) * coalesce(m.valor_unitario, 0))::numeric(14,2)  as valor_em_uso,
  en.nome                                            as endereco_nome,
  public.estoque_endereco_texto(en)                  as endereco_texto
from public.estoque_materiais m
left join public.estoque_categorias c on c.id = m.categoria_id
left join public.estoque_enderecos en on en.id = m.endereco_id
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
  en.uf                                                 as endereco_uf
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

revoke all on public.estoque_vw_materiais, public.estoque_vw_projetos from anon;
grant select on public.estoque_vw_materiais, public.estoque_vw_projetos to authenticated;

-- ---------------------------------------------------------------- RLS
alter table public.estoque_enderecos enable row level security;
drop policy if exists estoque_enderecos_select on public.estoque_enderecos;
drop policy if exists estoque_enderecos_write on public.estoque_enderecos;
create policy estoque_enderecos_select on public.estoque_enderecos for select to authenticated
  using (public.estoque_papel() is not null);
-- quem cadastra projetos ou materiais também cadastra os endereços deles
create policy estoque_enderecos_write on public.estoque_enderecos for all to authenticated
  using (public.estoque_tem_permissao('projetos:editar') or public.estoque_tem_permissao('materiais:editar'))
  with check (public.estoque_tem_permissao('projetos:editar') or public.estoque_tem_permissao('materiais:editar'));

revoke all on public.estoque_enderecos from anon;
grant select, insert, update, delete on public.estoque_enderecos to authenticated;

-- ---------------------------------------------------------------- realtime
do $$
begin
  alter publication supabase_realtime add table public.estoque_enderecos;
exception when duplicate_object then null;
         when undefined_object then null;
end $$;

notify pgrst, 'reload schema';
