-- =====================================================================
-- SISTEMA DE CONTROLE DE ESTOQUE - EMPRESA DE CORRIDAS
-- Todas as tabelas/funções/views usam o prefixo "estoque_" para não
-- conflitar com os demais sistemas que compartilham este banco.
-- Script idempotente na criação de tabelas (pode ser revisado e rodado
-- no SQL Editor do Supabase).
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. PERFIS / CONTROLE DE ACESSO
-- ---------------------------------------------------------------------
-- Papéis:
--   admin    -> tudo, inclusive gerenciar usuários e ver logs de auditoria
--   gestor   -> cadastra materiais, projetos, demandas, entradas/baixas
--   operador -> registra saída / retorno / perda de materiais nos projetos
--   consulta -> somente leitura
create table if not exists public.estoque_perfis (
  id          uuid primary key references auth.users(id) on delete cascade,
  nome        text not null,
  email       text,
  papel       text not null default 'consulta'
              check (papel in ('admin','gestor','operador','consulta')),
  ativo       boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Papel do usuário logado (null = sem acesso ao sistema de estoque)
create or replace function public.estoque_papel()
returns text
language sql stable security definer
set search_path = public
as $$
  select papel from public.estoque_perfis where id = auth.uid() and ativo
$$;

create or replace function public.estoque_tem_papel(papeis text[])
returns boolean
language sql stable security definer
set search_path = public
as $$
  select coalesce(
    (select papel = any(papeis) from public.estoque_perfis where id = auth.uid() and ativo),
    false)
$$;

-- ---------------------------------------------------------------------
-- 2. CADASTROS
-- ---------------------------------------------------------------------
create table if not exists public.estoque_categorias (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null unique,
  created_at  timestamptz not null default now()
);

create table if not exists public.estoque_materiais (
  id                    uuid primary key default gen_random_uuid(),
  codigo                text unique,
  nome                  text not null,
  descricao             text,
  categoria_id          uuid references public.estoque_categorias(id) on delete set null,
  unidade               text not null default 'un',
  quantidade_total      integer not null default 0 check (quantidade_total >= 0),      -- quanto a empresa possui
  quantidade_disponivel integer not null default 0 check (quantidade_disponivel >= 0), -- quanto está fisicamente no estoque
  estoque_minimo        integer not null default 0 check (estoque_minimo >= 0),
  localizacao           text,
  valor_unitario        numeric(12,2),
  ativo                 boolean not null default true,
  created_by            uuid default auth.uid() references auth.users(id) on delete set null,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint estoque_materiais_disp_le_total check (quantidade_disponivel <= quantidade_total)
);

create table if not exists public.estoque_material_fotos (
  id           uuid primary key default gen_random_uuid(),
  material_id  uuid not null references public.estoque_materiais(id) on delete cascade,
  caminho      text not null,              -- caminho no bucket "estoque-materiais"
  principal    boolean not null default false,
  ordem        integer not null default 0,
  created_by   uuid default auth.uid() references auth.users(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index if not exists estoque_material_fotos_material_idx on public.estoque_material_fotos(material_id);

-- ---------------------------------------------------------------------
-- 3. PROJETOS (cada corrida) E DEMANDA DE MATERIAIS
-- ---------------------------------------------------------------------
create table if not exists public.estoque_projetos (
  id                     uuid primary key default gen_random_uuid(),
  codigo                 text unique,
  nome                   text not null,
  descricao              text,
  local                  text,
  data_evento            date,
  data_saida             date,
  data_retorno_prevista  date,
  responsavel_id         uuid references public.estoque_perfis(id) on delete set null,
  status                 text not null default 'planejamento'
                         check (status in ('planejamento','em_andamento','finalizado','cancelado')),
  created_by             uuid default auth.uid() references auth.users(id) on delete set null,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

create table if not exists public.estoque_projeto_itens (
  id                     uuid primary key default gen_random_uuid(),
  projeto_id             uuid not null references public.estoque_projetos(id) on delete cascade,
  material_id            uuid not null references public.estoque_materiais(id) on delete restrict,
  quantidade_solicitada  integer not null check (quantidade_solicitada > 0),
  quantidade_enviada     integer not null default 0 check (quantidade_enviada >= 0),
  quantidade_devolvida   integer not null default 0 check (quantidade_devolvida >= 0),
  quantidade_perdida     integer not null default 0 check (quantidade_perdida >= 0),
  observacao             text,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  unique (projeto_id, material_id),
  constraint estoque_itens_enviada_le_solicitada check (quantidade_enviada <= quantidade_solicitada),
  constraint estoque_itens_retorno_le_enviada check (quantidade_devolvida + quantidade_perdida <= quantidade_enviada)
);
create index if not exists estoque_projeto_itens_material_idx on public.estoque_projeto_itens(material_id);

-- ---------------------------------------------------------------------
-- 4. MOVIMENTAÇÕES (entradas e saídas - quem, quando, quanto)
-- ---------------------------------------------------------------------
-- entrada : compra / novo material         -> total +, disponível +
-- baixa   : descarte do estoque            -> total -, disponível -
-- ajuste  : correção de inventário (+/-)   -> total ±, disponível ±
-- saida   : material sai para um projeto   -> disponível -, enviada +
-- retorno : material volta do projeto      -> disponível +, devolvida +
-- perda   : material perdido no projeto    -> total -, perdida +
create table if not exists public.estoque_movimentacoes (
  id                      uuid primary key default gen_random_uuid(),
  tipo                    text not null check (tipo in ('entrada','saida','retorno','perda','baixa','ajuste')),
  material_id             uuid not null references public.estoque_materiais(id) on delete restrict,
  projeto_id              uuid references public.estoque_projetos(id) on delete restrict,
  quantidade              integer not null check (quantidade <> 0),
  saldo_disponivel_apos   integer,
  saldo_total_apos        integer,
  observacao              text,
  usuario_id              uuid not null default auth.uid() references auth.users(id),
  usuario_nome            text,
  created_at              timestamptz not null default now()
);
create index if not exists estoque_mov_material_idx on public.estoque_movimentacoes(material_id, created_at desc);
create index if not exists estoque_mov_projeto_idx  on public.estoque_movimentacoes(projeto_id, created_at desc);
create index if not exists estoque_mov_data_idx     on public.estoque_movimentacoes(created_at desc);

-- ---------------------------------------------------------------------
-- 5. LOGS DE AUDITORIA
-- ---------------------------------------------------------------------
create table if not exists public.estoque_logs (
  id             bigserial primary key,
  tabela         text not null,
  operacao       text not null,          -- INSERT / UPDATE / DELETE / LOGIN
  registro_id    text,
  dados_antigos  jsonb,
  dados_novos    jsonb,
  usuario_id     uuid default auth.uid(),
  usuario_email  text,
  created_at     timestamptz not null default now()
);
create index if not exists estoque_logs_data_idx on public.estoque_logs(created_at desc);
create index if not exists estoque_logs_tabela_idx on public.estoque_logs(tabela, created_at desc);

-- =====================================================================
-- TRIGGERS
-- =====================================================================

-- updated_at automático
create or replace function public.estoque_fn_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['estoque_perfis','estoque_materiais','estoque_projetos','estoque_projeto_itens'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_updated_at', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.estoque_fn_updated_at()', t || '_updated_at', t);
  end loop;
end $$;

-- Saldos só podem ser alterados pela função de movimentação
-- (garante que todo número de estoque tenha uma movimentação/log por trás)
create or replace function public.estoque_fn_proteger_saldos()
returns trigger language plpgsql as $$
begin
  if coalesce(current_setting('estoque.via_rpc', true), '') = 'on' then
    return new;
  end if;

  if tg_table_name = 'estoque_materiais' then
    if tg_op = 'INSERT' then
      new.quantidade_total := 0;
      new.quantidade_disponivel := 0;
    else
      new.quantidade_total := old.quantidade_total;
      new.quantidade_disponivel := old.quantidade_disponivel;
    end if;
  elsif tg_table_name = 'estoque_projeto_itens' then
    if tg_op = 'INSERT' then
      new.quantidade_enviada := 0;
      new.quantidade_devolvida := 0;
      new.quantidade_perdida := 0;
    else
      new.quantidade_enviada := old.quantidade_enviada;
      new.quantidade_devolvida := old.quantidade_devolvida;
      new.quantidade_perdida := old.quantidade_perdida;
      new.material_id := old.material_id;
      new.projeto_id := old.projeto_id;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists estoque_materiais_proteger_saldos on public.estoque_materiais;
create trigger estoque_materiais_proteger_saldos
  before insert or update on public.estoque_materiais
  for each row execute function public.estoque_fn_proteger_saldos();

drop trigger if exists estoque_projeto_itens_proteger_saldos on public.estoque_projeto_itens;
create trigger estoque_projeto_itens_proteger_saldos
  before insert or update on public.estoque_projeto_itens
  for each row execute function public.estoque_fn_proteger_saldos();

-- Projeto não pode ser finalizado/cancelado com material pendente de retorno
create or replace function public.estoque_fn_validar_status_projeto()
returns trigger language plpgsql as $$
declare v_pendente integer;
begin
  if new.status in ('finalizado','cancelado') and new.status is distinct from old.status then
    select coalesce(sum(quantidade_enviada - quantidade_devolvida - quantidade_perdida), 0)
      into v_pendente
      from public.estoque_projeto_itens where projeto_id = new.id;
    if v_pendente > 0 then
      raise exception 'Projeto possui % unidade(s) de material pendente(s) de retorno. Registre o retorno ou a perda antes de encerrar.', v_pendente;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists estoque_projetos_validar_status on public.estoque_projetos;
create trigger estoque_projetos_validar_status
  before update on public.estoque_projetos
  for each row execute function public.estoque_fn_validar_status_projeto();

-- Auditoria genérica
create or replace function public.estoque_fn_auditoria()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  insert into public.estoque_logs (tabela, operacao, registro_id, dados_antigos, dados_novos, usuario_id, usuario_email)
  values (
    tg_table_name,
    tg_op,
    coalesce(to_jsonb(new) ->> 'id', to_jsonb(old) ->> 'id'),
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end,
    auth.uid(),
    auth.jwt() ->> 'email'
  );
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['estoque_perfis','estoque_categorias','estoque_materiais','estoque_material_fotos',
                           'estoque_projetos','estoque_projeto_itens'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_auditoria', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.estoque_fn_auditoria()', t || '_auditoria', t);
  end loop;
end $$;

-- =====================================================================
-- FUNÇÕES (RPC)
-- =====================================================================

-- Registra uma movimentação e atualiza os saldos de forma atômica
create or replace function public.estoque_registrar_movimentacao(
  p_tipo         text,
  p_material_id  uuid,
  p_quantidade   integer,
  p_projeto_id   uuid default null,
  p_observacao   text default null
)
returns public.estoque_movimentacoes
language plpgsql security definer
set search_path = public
as $$
declare
  v_papel  text := public.estoque_papel();
  v_mat    public.estoque_materiais;
  v_item   public.estoque_projeto_itens;
  v_proj   public.estoque_projetos;
  v_mov    public.estoque_movimentacoes;
  v_nome   text;
  v_pend   integer;
begin
  if v_papel is null then
    raise exception 'Acesso negado ao sistema de estoque' using errcode = '42501';
  end if;
  if p_tipo in ('entrada','baixa','ajuste') and v_papel not in ('admin','gestor') then
    raise exception 'Somente administradores e gestores podem registrar %', p_tipo using errcode = '42501';
  end if;
  if p_tipo in ('saida','retorno','perda') and v_papel not in ('admin','gestor','operador') then
    raise exception 'Seu perfil não permite registrar movimentações' using errcode = '42501';
  end if;
  if p_quantidade is null or p_quantidade = 0 then
    raise exception 'Informe uma quantidade diferente de zero';
  end if;
  if p_tipo <> 'ajuste' and p_quantidade < 0 then
    raise exception 'A quantidade deve ser positiva';
  end if;

  select * into v_mat from public.estoque_materiais where id = p_material_id for update;
  if not found then
    raise exception 'Material não encontrado';
  end if;

  if p_tipo in ('saida','retorno','perda') then
    if p_projeto_id is null then
      raise exception 'Projeto é obrigatório para %', p_tipo;
    end if;
    select * into v_proj from public.estoque_projetos where id = p_projeto_id for update;
    if not found then
      raise exception 'Projeto não encontrado';
    end if;
    if p_tipo = 'saida' and v_proj.status in ('finalizado','cancelado') then
      raise exception 'O projeto está %, não é possível enviar materiais', v_proj.status;
    end if;
    select * into v_item from public.estoque_projeto_itens
      where projeto_id = p_projeto_id and material_id = p_material_id for update;
    if not found then
      raise exception 'O material "%" não está na demanda deste projeto', v_mat.nome;
    end if;
  else
    p_projeto_id := null;
  end if;

  perform set_config('estoque.via_rpc', 'on', true);

  case p_tipo
    when 'entrada' then
      update public.estoque_materiais
         set quantidade_total = quantidade_total + p_quantidade,
             quantidade_disponivel = quantidade_disponivel + p_quantidade
       where id = p_material_id;

    when 'baixa' then
      if v_mat.quantidade_disponivel < p_quantidade then
        raise exception 'Estoque insuficiente para baixa. Disponível: %', v_mat.quantidade_disponivel;
      end if;
      update public.estoque_materiais
         set quantidade_total = quantidade_total - p_quantidade,
             quantidade_disponivel = quantidade_disponivel - p_quantidade
       where id = p_material_id;

    when 'ajuste' then
      if v_mat.quantidade_disponivel + p_quantidade < 0 then
        raise exception 'Ajuste deixaria o estoque negativo. Disponível: %', v_mat.quantidade_disponivel;
      end if;
      update public.estoque_materiais
         set quantidade_total = quantidade_total + p_quantidade,
             quantidade_disponivel = quantidade_disponivel + p_quantidade
       where id = p_material_id;

    when 'saida' then
      if v_mat.quantidade_disponivel < p_quantidade then
        raise exception 'Estoque insuficiente de "%". Disponível: %', v_mat.nome, v_mat.quantidade_disponivel;
      end if;
      if v_item.quantidade_enviada + p_quantidade > v_item.quantidade_solicitada then
        raise exception 'Quantidade excede a demanda do projeto. Falta enviar: %',
          v_item.quantidade_solicitada - v_item.quantidade_enviada;
      end if;
      update public.estoque_materiais
         set quantidade_disponivel = quantidade_disponivel - p_quantidade
       where id = p_material_id;
      update public.estoque_projeto_itens
         set quantidade_enviada = quantidade_enviada + p_quantidade
       where id = v_item.id;
      if v_proj.status = 'planejamento' then
        update public.estoque_projetos set status = 'em_andamento' where id = p_projeto_id;
      end if;

    when 'retorno', 'perda' then
      v_pend := v_item.quantidade_enviada - v_item.quantidade_devolvida - v_item.quantidade_perdida;
      if p_quantidade > v_pend then
        raise exception 'Quantidade maior que o pendente de retorno de "%" (%)', v_mat.nome, v_pend;
      end if;
      if p_tipo = 'retorno' then
        update public.estoque_materiais
           set quantidade_disponivel = quantidade_disponivel + p_quantidade
         where id = p_material_id;
        update public.estoque_projeto_itens
           set quantidade_devolvida = quantidade_devolvida + p_quantidade
         where id = v_item.id;
      else
        update public.estoque_materiais
           set quantidade_total = quantidade_total - p_quantidade
         where id = p_material_id;
        update public.estoque_projeto_itens
           set quantidade_perdida = quantidade_perdida + p_quantidade
         where id = v_item.id;
      end if;

    else
      raise exception 'Tipo de movimentação inválido: %', p_tipo;
  end case;

  select * into v_mat from public.estoque_materiais where id = p_material_id;
  select nome into v_nome from public.estoque_perfis where id = auth.uid();

  insert into public.estoque_movimentacoes
    (tipo, material_id, projeto_id, quantidade, saldo_disponivel_apos, saldo_total_apos, observacao, usuario_id, usuario_nome)
  values
    (p_tipo, p_material_id, p_projeto_id, p_quantidade, v_mat.quantidade_disponivel, v_mat.quantidade_total,
     nullif(trim(p_observacao), ''), auth.uid(), v_nome)
  returning * into v_mov;

  return v_mov;
end $$;

-- Movimentação em lote (ex.: "enviar tudo" / "retornar tudo" de um projeto)
-- p_itens = [{"material_id": "...", "quantidade": 10}, ...]
create or replace function public.estoque_registrar_movimentacoes_lote(
  p_tipo        text,
  p_projeto_id  uuid,
  p_itens       jsonb,
  p_observacao  text default null
)
returns integer
language plpgsql security definer
set search_path = public
as $$
declare
  v_item jsonb;
  v_qtd  integer := 0;
begin
  for v_item in select * from jsonb_array_elements(p_itens) loop
    if coalesce((v_item ->> 'quantidade')::integer, 0) > 0 then
      perform public.estoque_registrar_movimentacao(
        p_tipo, (v_item ->> 'material_id')::uuid, (v_item ->> 'quantidade')::integer, p_projeto_id, p_observacao);
      v_qtd := v_qtd + 1;
    end if;
  end loop;
  return v_qtd;
end $$;

-- Concede acesso ao estoque para um usuário que já existe no Auth
-- (usuários compartilhados com os outros sistemas)
create or replace function public.estoque_conceder_acesso(p_email text, p_nome text, p_papel text)
returns public.estoque_perfis
language plpgsql security definer
set search_path = public, auth
as $$
declare
  v_uid    uuid;
  v_perfil public.estoque_perfis;
begin
  if not public.estoque_tem_papel(array['admin']) then
    raise exception 'Somente administradores podem conceder acesso' using errcode = '42501';
  end if;
  if p_papel not in ('admin','gestor','operador','consulta') then
    raise exception 'Papel inválido';
  end if;

  select id into v_uid from auth.users where lower(email) = lower(trim(p_email));
  if v_uid is null then
    raise exception 'Nenhum usuário com o e-mail % foi encontrado. Use "Criar novo usuário".', p_email;
  end if;

  insert into public.estoque_perfis (id, nome, email, papel, ativo)
  values (v_uid, coalesce(nullif(trim(p_nome), ''), p_email), lower(trim(p_email)), p_papel, true)
  on conflict (id) do update
     set papel = excluded.papel, ativo = true,
         nome = coalesce(nullif(trim(p_nome), ''), public.estoque_perfis.nome)
  returning * into v_perfil;

  return v_perfil;
end $$;

-- Registra o login no log de auditoria
create or replace function public.estoque_registrar_acesso()
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if public.estoque_papel() is null then
    return;
  end if;
  insert into public.estoque_logs (tabela, operacao, registro_id, usuario_id, usuario_email)
  values ('auth', 'LOGIN', auth.uid()::text, auth.uid(), auth.jwt() ->> 'email');
end $$;

-- =====================================================================
-- VIEWS (security_invoker = respeitam o RLS de quem consulta)
-- =====================================================================
drop view if exists public.estoque_vw_materiais;
create view public.estoque_vw_materiais
with (security_invoker = true) as
select
  m.*,
  c.nome                                             as categoria_nome,
  (m.quantidade_total - m.quantidade_disponivel)     as quantidade_em_uso,
  coalesce(r.reservado, 0)::integer                  as quantidade_reservada,
  (m.quantidade_disponivel - coalesce(r.reservado, 0))::integer as quantidade_livre,
  f.caminho                                          as foto_principal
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

drop view if exists public.estoque_vw_projetos;
create view public.estoque_vw_projetos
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
  coalesce(t.solicitado - t.enviado, 0)::integer            as total_a_enviar
from public.estoque_projetos p
left join public.estoque_perfis pr on pr.id = p.responsavel_id
left join lateral (
  select count(*) as itens,
         sum(quantidade_solicitada) as solicitado,
         sum(quantidade_enviada)    as enviado,
         sum(quantidade_devolvida)  as devolvido,
         sum(quantidade_perdida)    as perdido
    from public.estoque_projeto_itens where projeto_id = p.id
) t on true;

-- =====================================================================
-- ROW LEVEL SECURITY
-- =====================================================================
alter table public.estoque_perfis         enable row level security;
alter table public.estoque_categorias     enable row level security;
alter table public.estoque_materiais      enable row level security;
alter table public.estoque_material_fotos enable row level security;
alter table public.estoque_projetos       enable row level security;
alter table public.estoque_projeto_itens  enable row level security;
alter table public.estoque_movimentacoes  enable row level security;
alter table public.estoque_logs           enable row level security;

-- Remove políticas antigas (re-execução)
do $$
declare r record;
begin
  for r in select policyname, tablename from pg_policies
            where schemaname = 'public' and tablename like 'estoque\_%' loop
    execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

-- PERFIS
create policy estoque_perfis_select on public.estoque_perfis for select to authenticated
  using (id = auth.uid() or public.estoque_papel() is not null);
create policy estoque_perfis_admin_insert on public.estoque_perfis for insert to authenticated
  with check (public.estoque_tem_papel(array['admin']));
create policy estoque_perfis_admin_update on public.estoque_perfis for update to authenticated
  using (public.estoque_tem_papel(array['admin'])) with check (public.estoque_tem_papel(array['admin']));
create policy estoque_perfis_admin_delete on public.estoque_perfis for delete to authenticated
  using (public.estoque_tem_papel(array['admin']) and id <> auth.uid());

-- CATEGORIAS
create policy estoque_categorias_select on public.estoque_categorias for select to authenticated
  using (public.estoque_papel() is not null);
create policy estoque_categorias_write on public.estoque_categorias for all to authenticated
  using (public.estoque_tem_papel(array['admin','gestor']))
  with check (public.estoque_tem_papel(array['admin','gestor']));

-- MATERIAIS
create policy estoque_materiais_select on public.estoque_materiais for select to authenticated
  using (public.estoque_papel() is not null);
create policy estoque_materiais_insert on public.estoque_materiais for insert to authenticated
  with check (public.estoque_tem_papel(array['admin','gestor']));
create policy estoque_materiais_update on public.estoque_materiais for update to authenticated
  using (public.estoque_tem_papel(array['admin','gestor']))
  with check (public.estoque_tem_papel(array['admin','gestor']));
create policy estoque_materiais_delete on public.estoque_materiais for delete to authenticated
  using (public.estoque_tem_papel(array['admin']));

-- FOTOS
create policy estoque_fotos_select on public.estoque_material_fotos for select to authenticated
  using (public.estoque_papel() is not null);
create policy estoque_fotos_write on public.estoque_material_fotos for all to authenticated
  using (public.estoque_tem_papel(array['admin','gestor']))
  with check (public.estoque_tem_papel(array['admin','gestor']));

-- PROJETOS
create policy estoque_projetos_select on public.estoque_projetos for select to authenticated
  using (public.estoque_papel() is not null);
create policy estoque_projetos_insert on public.estoque_projetos for insert to authenticated
  with check (public.estoque_tem_papel(array['admin','gestor']));
create policy estoque_projetos_update on public.estoque_projetos for update to authenticated
  using (public.estoque_tem_papel(array['admin','gestor']))
  with check (public.estoque_tem_papel(array['admin','gestor']));
create policy estoque_projetos_delete on public.estoque_projetos for delete to authenticated
  using (public.estoque_tem_papel(array['admin']));

-- ITENS DO PROJETO (demanda)
create policy estoque_itens_select on public.estoque_projeto_itens for select to authenticated
  using (public.estoque_papel() is not null);
create policy estoque_itens_insert on public.estoque_projeto_itens for insert to authenticated
  with check (public.estoque_tem_papel(array['admin','gestor']));
create policy estoque_itens_update on public.estoque_projeto_itens for update to authenticated
  using (public.estoque_tem_papel(array['admin','gestor']))
  with check (public.estoque_tem_papel(array['admin','gestor']));
create policy estoque_itens_delete on public.estoque_projeto_itens for delete to authenticated
  using (public.estoque_tem_papel(array['admin','gestor']) and quantidade_enviada = 0);

-- MOVIMENTAÇÕES: leitura para todos com acesso; escrita SOMENTE via RPC
create policy estoque_mov_select on public.estoque_movimentacoes for select to authenticated
  using (public.estoque_papel() is not null);

-- LOGS: somente administradores leem; escrita somente por trigger/RPC
create policy estoque_logs_select on public.estoque_logs for select to authenticated
  using (public.estoque_tem_papel(array['admin']));

-- Nenhum acesso anônimo às tabelas do estoque
revoke all on public.estoque_perfis, public.estoque_categorias, public.estoque_materiais,
              public.estoque_material_fotos, public.estoque_projetos, public.estoque_projeto_itens,
              public.estoque_movimentacoes, public.estoque_logs,
              public.estoque_vw_materiais, public.estoque_vw_projetos
  from anon;
grant select, insert, update, delete on public.estoque_perfis, public.estoque_categorias, public.estoque_materiais,
              public.estoque_material_fotos, public.estoque_projetos, public.estoque_projeto_itens
  to authenticated;
grant select on public.estoque_movimentacoes, public.estoque_logs,
                public.estoque_vw_materiais, public.estoque_vw_projetos
  to authenticated;
revoke insert, update, delete on public.estoque_movimentacoes, public.estoque_logs from authenticated;

revoke execute on function public.estoque_registrar_movimentacao(text, uuid, integer, uuid, text) from public, anon;
revoke execute on function public.estoque_registrar_movimentacoes_lote(text, uuid, jsonb, text) from public, anon;
revoke execute on function public.estoque_conceder_acesso(text, text, text) from public, anon;
revoke execute on function public.estoque_registrar_acesso() from public, anon;
grant execute on function public.estoque_registrar_movimentacao(text, uuid, integer, uuid, text) to authenticated;
grant execute on function public.estoque_registrar_movimentacoes_lote(text, uuid, jsonb, text) to authenticated;
grant execute on function public.estoque_conceder_acesso(text, text, text) to authenticated;
grant execute on function public.estoque_registrar_acesso() to authenticated;
grant execute on function public.estoque_papel() to authenticated;
grant execute on function public.estoque_tem_papel(text[]) to authenticated;

-- =====================================================================
-- STORAGE (fotos dos materiais) - bucket privado
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('estoque-materiais', 'estoque-materiais', false, 10485760,
        array['image/jpeg','image/png','image/webp','image/heic'])
on conflict (id) do nothing;

drop policy if exists estoque_storage_select on storage.objects;
drop policy if exists estoque_storage_insert on storage.objects;
drop policy if exists estoque_storage_update on storage.objects;
drop policy if exists estoque_storage_delete on storage.objects;

create policy estoque_storage_select on storage.objects for select to authenticated
  using (bucket_id = 'estoque-materiais' and public.estoque_papel() is not null);
create policy estoque_storage_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'estoque-materiais' and public.estoque_tem_papel(array['admin','gestor']));
create policy estoque_storage_update on storage.objects for update to authenticated
  using (bucket_id = 'estoque-materiais' and public.estoque_tem_papel(array['admin','gestor']));
create policy estoque_storage_delete on storage.objects for delete to authenticated
  using (bucket_id = 'estoque-materiais' and public.estoque_tem_papel(array['admin','gestor']));

-- =====================================================================
-- REALTIME (saldos atualizam automaticamente nas telas)
-- =====================================================================
do $$
declare t text;
begin
  foreach t in array array['estoque_materiais','estoque_projeto_itens','estoque_movimentacoes','estoque_projetos'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
             when undefined_object then null;
    end;
  end loop;
end $$;

-- =====================================================================
-- DADOS INICIAIS
-- =====================================================================
insert into public.estoque_categorias (nome) values
  ('Estrutura / Pórtico'), ('Sinalização'), ('Cronometragem'), ('Hidratação'),
  ('Tendas e Mobiliário'), ('Som e Iluminação'), ('Grades e Barreiras'), ('Kit Atleta'), ('Outros')
on conflict (nome) do nothing;

-- =====================================================================
-- PRIMEIRO ADMINISTRADOR (rode manualmente, trocando o e-mail):
--
-- insert into public.estoque_perfis (id, nome, email, papel)
-- select id, 'Administrador', email, 'admin' from auth.users
--  where lower(email) = lower('seu-email@empresa.com')
-- on conflict (id) do update set papel = 'admin', ativo = true;
-- =====================================================================
