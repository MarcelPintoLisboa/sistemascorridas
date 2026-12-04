-- =====================================================================
-- CONTROLE DE ACESSO COM PERFIS CONFIGURÁVEIS
--
--   estoque_controle_acesso : quem tem acesso ao sistema (usuário -> perfil)
--                             (é a antiga estoque_perfis, renomeada)
--   estoque_perfis          : perfis (Administrador, Gestor, ...) e a lista de
--                             permissões de cada um - editável pela tela
--
-- Permissões:
--   materiais:editar   cadastrar/editar materiais e fotos
--   projetos:editar    criar/editar projetos e a demanda de materiais
--   projetos:excluir   excluir projetos (sem movimentações)
--   movimentar         registrar saída, retorno e perda nos projetos
--   estoque:ajustar    registrar entrada, baixa e ajuste de estoque
--   relatorios:ver     relatórios e indicadores (inclui valores financeiros)
--   assistente:usar    usar o Assistente IA
--   logs:ver           ver logs de auditoria
--   acesso:gerenciar   gerenciar usuários e perfis (controle de acesso)
-- Qualquer usuário ativo pode CONSULTAR materiais, projetos e movimentações.
-- =====================================================================

-- 1. Renomeia a tabela de usuários -> controle de acesso
do $$
begin
  if to_regclass('public.estoque_controle_acesso') is null
     and to_regclass('public.estoque_perfis') is not null then
    alter table public.estoque_perfis rename to estoque_controle_acesso;
  end if;
end $$;

-- 2. Tabela de perfis
create table if not exists public.estoque_perfis (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null unique,
  descricao   text,
  permissoes  text[] not null default '{}',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint estoque_perfis_permissoes_validas check (
    permissoes <@ array['materiais:editar','projetos:editar','projetos:excluir','movimentar',
                        'estoque:ajustar','relatorios:ver','assistente:usar','logs:ver','acesso:gerenciar']::text[]
  )
);

insert into public.estoque_perfis (nome, descricao, permissoes) values
  ('Administrador', 'Acesso total, inclusive relatórios, indicadores e controle de acesso',
   array['materiais:editar','projetos:editar','projetos:excluir','movimentar','estoque:ajustar',
         'relatorios:ver','assistente:usar','logs:ver','acesso:gerenciar']),
  ('Gestor', 'Cadastra materiais e projetos, registra entradas, baixas e movimentações',
   array['materiais:editar','projetos:editar','movimentar','estoque:ajustar','assistente:usar']),
  ('Operador', 'Registra saída, retorno e perda de materiais nos projetos',
   array['movimentar','assistente:usar']),
  ('Consulta', 'Somente visualiza estoque, projetos e movimentações',
   array['assistente:usar'])
on conflict (nome) do nothing;

-- 3. Liga cada usuário a um perfil (migrando o antigo campo "papel")
alter table public.estoque_controle_acesso add column if not exists perfil_id uuid references public.estoque_perfis(id) on delete restrict;

do $$
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'estoque_controle_acesso' and column_name = 'papel') then
    update public.estoque_controle_acesso a
       set perfil_id = p.id
      from public.estoque_perfis p
     where a.perfil_id is null
       and p.nome = case a.papel when 'admin' then 'Administrador' when 'gestor' then 'Gestor'
                                 when 'operador' then 'Operador' else 'Consulta' end;
    alter table public.estoque_controle_acesso drop column papel;
  end if;
end $$;

update public.estoque_controle_acesso
   set perfil_id = (select id from public.estoque_perfis where nome = 'Consulta')
 where perfil_id is null;
alter table public.estoque_controle_acesso alter column perfil_id set not null;

-- triggers da tabela de perfis
drop trigger if exists estoque_perfis_updated_at on public.estoque_perfis;
create trigger estoque_perfis_updated_at before update on public.estoque_perfis
  for each row execute function public.estoque_fn_updated_at();
drop trigger if exists estoque_perfis_auditoria on public.estoque_perfis;
create trigger estoque_perfis_auditoria after insert or update or delete on public.estoque_perfis
  for each row execute function public.estoque_fn_auditoria();

-- =====================================================================
-- 4. Funções de permissão
-- =====================================================================

-- Nome do perfil do usuário logado (null = sem acesso). Mantida por compatibilidade.
create or replace function public.estoque_papel()
returns text
language sql stable security definer
set search_path = public
as $$
  select p.nome
    from public.estoque_controle_acesso a
    join public.estoque_perfis p on p.id = a.perfil_id
   where a.id = auth.uid() and a.ativo
$$;

create or replace function public.estoque_tem_permissao(p_permissao text)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select coalesce((
    select p_permissao = any(p.permissoes)
      from public.estoque_controle_acesso a
      join public.estoque_perfis p on p.id = a.perfil_id
     where a.id = auth.uid() and a.ativo
  ), false)
$$;

revoke execute on function public.estoque_tem_permissao(text) from public, anon;
grant execute on function public.estoque_tem_permissao(text) to authenticated;

-- Nunca deixar o sistema sem ninguém que gerencie o acesso
create or replace function public.estoque_fn_garantir_gestor_acesso()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.estoque_controle_acesso a
      join public.estoque_perfis p on p.id = a.perfil_id
     where a.ativo and 'acesso:gerenciar' = any(p.permissoes)
  ) then
    raise exception 'Operação bloqueada: o sistema precisa de pelo menos um usuário ativo com permissão de gerenciar o controle de acesso.';
  end if;
  return null;
end $$;

drop trigger if exists estoque_controle_acesso_garantir_gestor on public.estoque_controle_acesso;
create constraint trigger estoque_controle_acesso_garantir_gestor
  after update or delete on public.estoque_controle_acesso
  deferrable initially deferred
  for each row execute function public.estoque_fn_garantir_gestor_acesso();

drop trigger if exists estoque_perfis_garantir_gestor on public.estoque_perfis;
create constraint trigger estoque_perfis_garantir_gestor
  after update or delete on public.estoque_perfis
  deferrable initially deferred
  for each row execute function public.estoque_fn_garantir_gestor_acesso();

-- Movimentação: mesma lógica de antes, com as novas permissões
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
  v_mat    public.estoque_materiais;
  v_item   public.estoque_projeto_itens;
  v_proj   public.estoque_projetos;
  v_mov    public.estoque_movimentacoes;
  v_nome   text;
  v_pend   integer;
begin
  if public.estoque_papel() is null then
    raise exception 'Acesso negado ao sistema de estoque' using errcode = '42501';
  end if;
  if p_tipo in ('entrada','baixa','ajuste') and not public.estoque_tem_permissao('estoque:ajustar') then
    raise exception 'Seu perfil não permite registrar %', p_tipo using errcode = '42501';
  end if;
  if p_tipo in ('saida','retorno','perda') and not public.estoque_tem_permissao('movimentar') then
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
      update public.estoque_materiais set quantidade_disponivel = quantidade_disponivel - p_quantidade where id = p_material_id;
      update public.estoque_projeto_itens set quantidade_enviada = quantidade_enviada + p_quantidade where id = v_item.id;
      if v_proj.status = 'planejamento' then
        update public.estoque_projetos set status = 'em_andamento' where id = p_projeto_id;
      end if;
    when 'retorno', 'perda' then
      v_pend := v_item.quantidade_enviada - v_item.quantidade_devolvida - v_item.quantidade_perdida;
      if p_quantidade > v_pend then
        raise exception 'Quantidade maior que o pendente de retorno de "%" (%)', v_mat.nome, v_pend;
      end if;
      if p_tipo = 'retorno' then
        update public.estoque_materiais set quantidade_disponivel = quantidade_disponivel + p_quantidade where id = p_material_id;
        update public.estoque_projeto_itens set quantidade_devolvida = quantidade_devolvida + p_quantidade where id = v_item.id;
      else
        update public.estoque_materiais set quantidade_total = quantidade_total - p_quantidade where id = p_material_id;
        update public.estoque_projeto_itens set quantidade_perdida = quantidade_perdida + p_quantidade where id = v_item.id;
      end if;
    else
      raise exception 'Tipo de movimentação inválido: %', p_tipo;
  end case;

  select * into v_mat from public.estoque_materiais where id = p_material_id;
  select nome into v_nome from public.estoque_controle_acesso where id = auth.uid();

  insert into public.estoque_movimentacoes
    (tipo, material_id, projeto_id, quantidade, saldo_disponivel_apos, saldo_total_apos, observacao, usuario_id, usuario_nome)
  values
    (p_tipo, p_material_id, p_projeto_id, p_quantidade, v_mat.quantidade_disponivel, v_mat.quantidade_total,
     nullif(trim(p_observacao), ''), auth.uid(), v_nome)
  returning * into v_mov;

  return v_mov;
end $$;

-- Conceder acesso a usuário existente no Auth, agora com perfil
drop function if exists public.estoque_conceder_acesso(text, text, text);
create or replace function public.estoque_conceder_acesso(p_email text, p_nome text, p_perfil_id uuid)
returns public.estoque_controle_acesso
language plpgsql security definer
set search_path = public, auth
as $$
declare
  v_uid    uuid;
  v_acesso public.estoque_controle_acesso;
begin
  if not public.estoque_tem_permissao('acesso:gerenciar') then
    raise exception 'Seu perfil não permite conceder acesso' using errcode = '42501';
  end if;
  if not exists (select 1 from public.estoque_perfis where id = p_perfil_id) then
    raise exception 'Perfil inválido';
  end if;

  select id into v_uid from auth.users where lower(email) = lower(trim(p_email));
  if v_uid is null then
    raise exception 'Nenhum usuário com o e-mail % foi encontrado. Use "Criar novo usuário".', p_email;
  end if;

  insert into public.estoque_controle_acesso (id, nome, email, perfil_id, ativo)
  values (v_uid, coalesce(nullif(trim(p_nome), ''), p_email), lower(trim(p_email)), p_perfil_id, true)
  on conflict (id) do update
     set perfil_id = excluded.perfil_id, ativo = true,
         nome = coalesce(nullif(trim(p_nome), ''), public.estoque_controle_acesso.nome)
  returning * into v_acesso;

  return v_acesso;
end $$;

revoke execute on function public.estoque_conceder_acesso(text, text, uuid) from public, anon;
grant execute on function public.estoque_conceder_acesso(text, text, uuid) to authenticated;

-- =====================================================================
-- 5. Políticas RLS reescritas com permissões
-- =====================================================================
alter table public.estoque_perfis enable row level security;

do $$
declare r record;
begin
  for r in select policyname, tablename from pg_policies
            where schemaname = 'public' and tablename like 'estoque\_%'
              and tablename <> 'estoque_assistente_sessoes' loop
    execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

-- CONTROLE DE ACESSO
create policy estoque_acesso_select on public.estoque_controle_acesso for select to authenticated
  using (id = auth.uid() or public.estoque_papel() is not null);
create policy estoque_acesso_insert on public.estoque_controle_acesso for insert to authenticated
  with check (public.estoque_tem_permissao('acesso:gerenciar'));
create policy estoque_acesso_update on public.estoque_controle_acesso for update to authenticated
  using (public.estoque_tem_permissao('acesso:gerenciar')) with check (public.estoque_tem_permissao('acesso:gerenciar'));
create policy estoque_acesso_delete on public.estoque_controle_acesso for delete to authenticated
  using (public.estoque_tem_permissao('acesso:gerenciar') and id <> auth.uid());

-- PERFIS
create policy estoque_perfis_select on public.estoque_perfis for select to authenticated
  using (public.estoque_papel() is not null);
create policy estoque_perfis_write on public.estoque_perfis for all to authenticated
  using (public.estoque_tem_permissao('acesso:gerenciar'))
  with check (public.estoque_tem_permissao('acesso:gerenciar'));

-- CATEGORIAS
create policy estoque_categorias_select on public.estoque_categorias for select to authenticated
  using (public.estoque_papel() is not null);
create policy estoque_categorias_write on public.estoque_categorias for all to authenticated
  using (public.estoque_tem_permissao('materiais:editar'))
  with check (public.estoque_tem_permissao('materiais:editar'));

-- MATERIAIS
create policy estoque_materiais_select on public.estoque_materiais for select to authenticated
  using (public.estoque_papel() is not null);
create policy estoque_materiais_insert on public.estoque_materiais for insert to authenticated
  with check (public.estoque_tem_permissao('materiais:editar'));
create policy estoque_materiais_update on public.estoque_materiais for update to authenticated
  using (public.estoque_tem_permissao('materiais:editar'))
  with check (public.estoque_tem_permissao('materiais:editar'));
create policy estoque_materiais_delete on public.estoque_materiais for delete to authenticated
  using (public.estoque_tem_permissao('materiais:editar') and public.estoque_tem_permissao('acesso:gerenciar'));

-- FOTOS
create policy estoque_fotos_select on public.estoque_material_fotos for select to authenticated
  using (public.estoque_papel() is not null);
create policy estoque_fotos_write on public.estoque_material_fotos for all to authenticated
  using (public.estoque_tem_permissao('materiais:editar'))
  with check (public.estoque_tem_permissao('materiais:editar'));

-- PROJETOS
create policy estoque_projetos_select on public.estoque_projetos for select to authenticated
  using (public.estoque_papel() is not null);
create policy estoque_projetos_insert on public.estoque_projetos for insert to authenticated
  with check (public.estoque_tem_permissao('projetos:editar'));
create policy estoque_projetos_update on public.estoque_projetos for update to authenticated
  using (public.estoque_tem_permissao('projetos:editar'))
  with check (public.estoque_tem_permissao('projetos:editar'));
create policy estoque_projetos_delete on public.estoque_projetos for delete to authenticated
  using (public.estoque_tem_permissao('projetos:excluir'));

-- DEMANDA DOS PROJETOS
create policy estoque_itens_select on public.estoque_projeto_itens for select to authenticated
  using (public.estoque_papel() is not null);
create policy estoque_itens_insert on public.estoque_projeto_itens for insert to authenticated
  with check (public.estoque_tem_permissao('projetos:editar'));
create policy estoque_itens_update on public.estoque_projeto_itens for update to authenticated
  using (public.estoque_tem_permissao('projetos:editar'))
  with check (public.estoque_tem_permissao('projetos:editar'));
create policy estoque_itens_delete on public.estoque_projeto_itens for delete to authenticated
  using (public.estoque_tem_permissao('projetos:editar') and quantidade_enviada = 0);

-- MOVIMENTAÇÕES (escrita só via RPC)
create policy estoque_mov_select on public.estoque_movimentacoes for select to authenticated
  using (public.estoque_papel() is not null);

-- LOGS
create policy estoque_logs_select on public.estoque_logs for select to authenticated
  using (public.estoque_tem_permissao('logs:ver'));

-- STORAGE (fotos)
drop policy if exists estoque_storage_select on storage.objects;
drop policy if exists estoque_storage_insert on storage.objects;
drop policy if exists estoque_storage_update on storage.objects;
drop policy if exists estoque_storage_delete on storage.objects;
create policy estoque_storage_select on storage.objects for select to authenticated
  using (bucket_id = 'estoque-materiais' and public.estoque_papel() is not null);
create policy estoque_storage_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'estoque-materiais' and public.estoque_tem_permissao('materiais:editar'));
create policy estoque_storage_update on storage.objects for update to authenticated
  using (bucket_id = 'estoque-materiais' and public.estoque_tem_permissao('materiais:editar'));
create policy estoque_storage_delete on storage.objects for delete to authenticated
  using (bucket_id = 'estoque-materiais' and public.estoque_tem_permissao('materiais:editar'));

-- Relatórios: a view com valores por período fica restrita a quem pode ver relatórios
create or replace view public.estoque_vw_movimentacoes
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
left join public.estoque_projetos p on p.id = mv.projeto_id
where public.estoque_tem_permissao('relatorios:ver');

-- Grants
revoke all on public.estoque_perfis, public.estoque_controle_acesso from anon;
grant select, insert, update, delete on public.estoque_perfis, public.estoque_controle_acesso to authenticated;

-- A função antiga por papel não é mais usada (falha aqui se algo ainda depender dela)
drop function if exists public.estoque_tem_papel(text[]);

-- =====================================================================
-- PRIMEIRO ADMINISTRADOR (se ainda não existir nenhum), trocando o e-mail:
--
-- insert into public.estoque_controle_acesso (id, nome, email, perfil_id)
-- select u.id, 'Administrador', u.email, p.id
--   from auth.users u, public.estoque_perfis p
--  where lower(u.email) = lower('seu-email@empresa.com') and p.nome = 'Administrador'
-- on conflict (id) do update set perfil_id = excluded.perfil_id, ativo = true;
-- =====================================================================

-- Realtime: mudanças de perfil/permissão refletem na hora para quem está logado
do $$
declare t text;
begin
  foreach t in array array['estoque_controle_acesso','estoque_perfis'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
             when undefined_object then null;
    end;
  end loop;
end $$;
