-- =====================================================================
-- AUTENTICAÇÃO NO MESMO MODELO DO CORRE+ (corre_usuarios)
--
--  * estoque_usuarios: um registro por pessoa (mesma estrutura de corre_usuarios;
--    no lugar de "role" fica "perfil_id", ligado aos perfis com permissões).
--  * Administrador geral fixo (estoque_admin_geral_email): sempre Administrador e ativo.
--  * O admin cadastra a pessoa pelo e-mail com senha provisória (estoque_criar_usuario):
--    o login nasce confirmado e no 1º acesso a pessoa cria a própria senha (trocar_senha).
--    Se o e-mail já tem login (outro sistema do mesmo Supabase), a senha é mantida.
--  * estoque_minha_conta() roda a cada entrada: liga o cadastro ao login (user_id)
--    e devolve a situação (ok | desativado | nao_confirmado | sem_acesso).
--  * Apagar o cadastro apaga também o login, se ele for só do Estoque.
--  * Diferente do Corre+, não há autocadastro: só entra quem o admin cadastrar
--    (o banco é compartilhado e o estoque tem valores financeiros).
--
-- Substitui a tabela estoque_controle_acesso (os dados são copiados).
-- Rode depois das migrations 000000 a 000300. Pode rodar de novo.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------- admin geral
create or replace function public.estoque_admin_geral_email()
returns text language sql immutable as $$ select 'mapl11@hotmail.com'::text $$;

create or replace function public.estoque_email()
returns text language sql stable set search_path = public as $$
  select lower(coalesce(auth.jwt() ->> 'email', ''))
$$;

create or replace function public.estoque_is_admin_geral()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from auth.users u where u.id = auth.uid() and lower(u.email) = public.estoque_admin_geral_email())
$$;

-- ---------------------------------------------------------------- tabela
create table if not exists public.estoque_usuarios (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid unique references auth.users(id) on delete set null,   -- preenchido no 1º login
  email            text not null unique check (email = lower(email)),
  full_name        text not null default '',
  perfil_id        uuid not null references public.estoque_perfis(id) on delete restrict,
  ativo            boolean not null default true,
  phone            text,
  avatar_url       text,
  birth_date       date,
  gender           text,
  city             text,
  instagram        text,
  criado_por       uuid references auth.users(id) on delete set null,
  criado_em        timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  trocar_senha     boolean not null default false,
  aceita_whatsapp  boolean not null default true
);
comment on table public.estoque_usuarios is 'Controle de acesso do Estoque: quem pode entrar e com qual perfil';
comment on column public.estoque_usuarios.perfil_id is 'Perfil de acesso (estoque_perfis) com a lista de permissões';
comment on column public.estoque_usuarios.ativo is 'false = acesso bloqueado';
comment on column public.estoque_usuarios.trocar_senha is 'true = entrou com senha provisória e precisa criar a própria senha';

drop trigger if exists trg_estoque_usuarios_updated on public.estoque_usuarios;
create trigger trg_estoque_usuarios_updated before update on public.estoque_usuarios
  for each row execute function public.estoque_fn_updated_at();

drop trigger if exists estoque_usuarios_auditoria on public.estoque_usuarios;
create trigger estoque_usuarios_auditoria after insert or update or delete on public.estoque_usuarios
  for each row execute function public.estoque_fn_auditoria();

-- ---------------------------------------------------------------- copia o controle de acesso antigo
do $$
begin
  if to_regclass('public.estoque_controle_acesso') is not null then
    insert into public.estoque_usuarios (user_id, email, full_name, perfil_id, ativo, criado_em)
    select a.id, lower(coalesce(a.email, u.email)), coalesce(a.nome, ''), a.perfil_id, a.ativo, a.created_at
      from public.estoque_controle_acesso a
      join auth.users u on u.id = a.id
    on conflict (email) do nothing;

    -- responsável do projeto passa a apontar para estoque_usuarios
    alter table public.estoque_projetos drop constraint if exists estoque_projetos_responsavel_id_fkey;
    update public.estoque_projetos p set responsavel_id = eu.id
      from public.estoque_usuarios eu where eu.user_id = p.responsavel_id;
    update public.estoque_projetos p set responsavel_id = null
     where responsavel_id is not null and not exists (select 1 from public.estoque_usuarios eu where eu.id = p.responsavel_id);
  end if;
end $$;

alter table public.estoque_projetos drop constraint if exists estoque_projetos_responsavel_id_fkey;
alter table public.estoque_projetos
  add constraint estoque_projetos_responsavel_id_fkey
  foreign key (responsavel_id) references public.estoque_usuarios(id) on delete set null;

-- administrador geral (se a conta já existir no auth)
insert into public.estoque_usuarios (user_id, email, full_name, perfil_id)
select u.id, lower(u.email), coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'nome', 'Administrador'),
       (select id from public.estoque_perfis where nome = 'Administrador')
  from auth.users u where lower(u.email) = public.estoque_admin_geral_email()
on conflict (email) do update
  set perfil_id = excluded.perfil_id, ativo = true,
      user_id = coalesce(public.estoque_usuarios.user_id, excluded.user_id);

-- ---------------------------------------------------------------- permissões
create or replace function public.estoque_papel()
returns text language sql stable security definer set search_path = public as $$
  select case
    when public.estoque_is_admin_geral() then 'Administrador'
    else (select p.nome from public.estoque_usuarios u
            join public.estoque_perfis p on p.id = u.perfil_id
           where u.user_id = auth.uid() and u.ativo)
  end
$$;

create or replace function public.estoque_tem_permissao(p_permissao text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.estoque_is_admin_geral() or coalesce((
    select p_permissao = any(p.permissoes)
      from public.estoque_usuarios u
      join public.estoque_perfis p on p.id = u.perfil_id
     where u.user_id = auth.uid() and u.ativo
  ), false)
$$;

create or replace function public.estoque_is_active()
returns boolean language sql stable security definer set search_path = public as $$
  select public.estoque_is_admin_geral()
      or exists (select 1 from public.estoque_usuarios where user_id = auth.uid() and ativo)
$$;

-- ---------------------------------------------------------------- minha conta (a cada entrada)
create or replace function public.estoque_minha_conta(p_full_name text default null, p_phone text default null)
returns json language plpgsql volatile security definer set search_path = public as $$
declare
  r public.estoque_usuarios;
  v_email text := public.estoque_email();
  v_perfil public.estoque_perfis;
begin
  if auth.uid() is null then return null; end if;

  -- e-mail ainda não confirmado: não entra no sistema
  if not exists (select 1 from auth.users where id = auth.uid() and email_confirmed_at is not null) then
    return json_build_object('situacao', 'nao_confirmado');
  end if;

  select * into r from public.estoque_usuarios where user_id = auth.uid();
  if not found then
    -- cadastro feito antes pelo admin (pelo e-mail)
    update public.estoque_usuarios set user_id = auth.uid(),
           full_name = case when full_name = '' then coalesce(p_full_name, full_name) else full_name end,
           phone = coalesce(phone, p_phone)
     where email = v_email and user_id is null
    returning * into r;
  end if;
  if r.id is null and v_email = public.estoque_admin_geral_email() then
    insert into public.estoque_usuarios (user_id, email, full_name, phone, perfil_id)
    values (auth.uid(), v_email,
            coalesce(p_full_name, (select raw_user_meta_data->>'full_name' from auth.users where id = auth.uid()), split_part(v_email, '@', 1)),
            p_phone, (select id from public.estoque_perfis where nome = 'Administrador'))
    on conflict (email) do update set user_id = excluded.user_id
    returning * into r;
  end if;
  if r.id is null then
    return json_build_object('situacao', 'sem_acesso');
  end if;

  select * into v_perfil from public.estoque_perfis where id = r.perfil_id;

  return json_build_object(
    'situacao', case when r.ativo or public.estoque_is_admin_geral() then 'ok' else 'desativado' end,
    'usuario', row_to_json(r),
    'perfil', row_to_json(v_perfil),
    'admin_geral', public.estoque_is_admin_geral()
  );
end $$;

revoke all on function public.estoque_minha_conta(text, text) from public, anon;
grant execute on function public.estoque_minha_conta(text, text) to authenticated;

-- ---------------------------------------------------------------- proteções do cadastro
-- usuário comum não altera o próprio perfil/ativo/e-mail; admin geral nunca perde o acesso
create or replace function public.estoque_protect_usuario()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and auth.uid() is not null and not public.estoque_tem_permissao('acesso:gerenciar') then
    new.perfil_id := old.perfil_id;
    new.ativo := old.ativo;
    new.email := old.email;
    new.criado_por := old.criado_por;
    -- única mudança permitida em user_id: ligar um cadastro sem login ao próprio login (mesmo e-mail)
    if not (old.user_id is null and new.user_id = auth.uid() and old.email = public.estoque_email()) then
      new.user_id := old.user_id;
    end if;
  end if;
  if tg_op = 'INSERT' and new.criado_por is null then
    new.criado_por := auth.uid();
  end if;
  new.email := lower(trim(new.email));
  if new.email = public.estoque_admin_geral_email() then
    new.perfil_id := (select id from public.estoque_perfis where nome = 'Administrador');
    new.ativo := true;
  end if;
  return new;
end $$;
drop trigger if exists trg_estoque_protect_usuario on public.estoque_usuarios;
create trigger trg_estoque_protect_usuario before insert or update on public.estoque_usuarios
  for each row execute function public.estoque_protect_usuario();

-- ---------------------------------------------------------------- cadastro com senha inicial
create or replace function public.estoque_criar_usuario(
  p_email text,
  p_full_name text,
  p_perfil_id uuid,
  p_password text
) returns json
language plpgsql security definer set search_path = public, extensions as $fn$
declare
  v_email text := lower(trim(p_email));
  v_name  text := coalesce(nullif(trim(p_full_name), ''), split_part(lower(trim(p_email)), '@', 1));
  v_uid   uuid;
  v_status text := 'criado';
  v_u public.estoque_usuarios;
begin
  if not public.estoque_tem_permissao('acesso:gerenciar') then
    raise exception 'Seu perfil não permite cadastrar usuários';
  end if;
  if not exists (select 1 from public.estoque_perfis where id = p_perfil_id) then
    raise exception 'Perfil inválido';
  end if;
  if v_email !~ '^\S+@\S+\.\S+$' then raise exception 'E-mail inválido'; end if;
  if exists (select 1 from public.estoque_usuarios where email = v_email) then
    raise exception 'Este e-mail já está cadastrado.';
  end if;

  select id into v_uid from auth.users where lower(email) = v_email limit 1;

  if v_uid is null then
    if coalesce(length(p_password), 0) < 6 then
      raise exception 'A senha deve ter pelo menos 6 caracteres';
    end if;
    v_uid := gen_random_uuid();
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change
    ) values (
      '00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated', v_email,
      extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('full_name', v_name, 'app', 'Estoque'),
      now(), now(), '', '', '', ''
    );
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), v_uid, v_uid::text,
            jsonb_build_object('sub', v_uid::text, 'email', v_email, 'email_verified', true),
            'email', now(), now(), now());
  else
    v_status := 'ja_tinha_conta';  -- não mexe na senha de quem já tem login
  end if;

  insert into public.estoque_usuarios (email, full_name, perfil_id, criado_por, user_id, trocar_senha)
  values (v_email, v_name, p_perfil_id, auth.uid(), v_uid, v_status = 'criado')
  returning * into v_u;

  return json_build_object('status', v_status, 'usuario_id', v_u.id);
end;
$fn$;

revoke all on function public.estoque_criar_usuario(text, text, uuid, text) from public, anon;
grant execute on function public.estoque_criar_usuario(text, text, uuid, text) to authenticated;

-- admin define nova senha provisória (a pessoa cria a própria no próximo acesso)
create or replace function public.estoque_redefinir_senha(p_usuario_id uuid, p_password text)
returns void
language plpgsql security definer set search_path = public, extensions as $fn$
declare v_u public.estoque_usuarios;
begin
  if not public.estoque_tem_permissao('acesso:gerenciar') then
    raise exception 'Seu perfil não permite redefinir senhas';
  end if;
  if coalesce(length(p_password), 0) < 6 then
    raise exception 'A senha deve ter pelo menos 6 caracteres';
  end if;
  select * into v_u from public.estoque_usuarios where id = p_usuario_id;
  if v_u.user_id is null then
    raise exception 'Esta pessoa ainda não tem login.';
  end if;
  if v_u.email = public.estoque_admin_geral_email() and not public.estoque_is_admin_geral() then
    raise exception 'A senha do administrador geral só pode ser alterada por ele.';
  end if;
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')), updated_at = now()
   where id = v_u.user_id;
  update public.estoque_usuarios set trocar_senha = true where id = p_usuario_id;
end;
$fn$;
revoke all on function public.estoque_redefinir_senha(uuid, text) from public, anon;
grant execute on function public.estoque_redefinir_senha(uuid, text) to authenticated;

-- chamado pelo app depois que a pessoa cria a própria senha
create or replace function public.estoque_senha_trocada()
returns void language sql security definer set search_path = public as $$
  update public.estoque_usuarios set trocar_senha = false where user_id = auth.uid();
$$;
revoke all on function public.estoque_senha_trocada() from public, anon;
grant execute on function public.estoque_senha_trocada() to authenticated;

-- login: diz se existe conta com o e-mail (para a mensagem "e-mail não cadastrado")
create or replace function public.estoque_email_cadastrado(p_email text)
returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from auth.users where lower(email) = lower(trim(p_email)))
      or exists (select 1 from public.estoque_usuarios where lower(email) = lower(trim(p_email)));
$$;
revoke all on function public.estoque_email_cadastrado(text) from public;
grant execute on function public.estoque_email_cadastrado(text) to anon, authenticated;

-- ---------------------------------------------------------------- apagar cadastro apaga o login (se for só do Estoque)
create or replace function public.estoque_login_eh_exclusivo(p_uid uuid)
returns boolean language plpgsql stable security definer set search_path to '' as $$
declare
  t record;
  v_existe boolean;
begin
  if not exists (select 1 from auth.users a where a.id = p_uid and a.raw_user_meta_data ->> 'app' = 'Estoque') then
    return false;
  end if;
  -- login em uso por outro sistema do mesmo projeto? (tabelas *_usuarios / usuarios)
  for t in
    select c.table_name, c.column_name from information_schema.columns c
     where c.table_schema = 'public'
       and c.table_name <> 'estoque_usuarios'
       and (c.table_name like '%usuario%' or c.table_name = 'usuarios')
       and c.column_name in ('user_id', 'id', 'owner_id')
       and c.data_type = 'uuid'
  loop
    execute format('select exists (select 1 from public.%I where %I = $1)', t.table_name, t.column_name)
      into v_existe using p_uid;
    if v_existe then return false; end if;
  end loop;
  return true;
end $$;

create or replace function public.estoque_apagar_login()
returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  if old.user_id is not null and public.estoque_login_eh_exclusivo(old.user_id) then
    delete from auth.users where id = old.user_id;
  end if;
  return old;
end;
$function$;
drop trigger if exists estoque_apagar_login on public.estoque_usuarios;
create trigger estoque_apagar_login after delete on public.estoque_usuarios
  for each row execute function public.estoque_apagar_login();

-- ---------------------------------------------------------------- movimentação (nome do usuário vem de estoque_usuarios)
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
  select full_name into v_nome from public.estoque_usuarios where user_id = auth.uid();

  insert into public.estoque_movimentacoes
    (tipo, material_id, projeto_id, quantidade, saldo_disponivel_apos, saldo_total_apos, observacao, usuario_id, usuario_nome)
  values
    (p_tipo, p_material_id, p_projeto_id, p_quantidade, v_mat.quantidade_disponivel, v_mat.quantidade_total,
     nullif(trim(p_observacao), ''), auth.uid(), v_nome)
  returning * into v_mov;

  return v_mov;
end $$;

-- ---------------------------------------------------------------- projetos: responsável vem de estoque_usuarios
create or replace view public.estoque_vw_projetos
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
  coalesce(pd.valor_perdido, 0)::numeric(14,2)          as valor_perdido
from public.estoque_projetos p
left join public.estoque_usuarios pr on pr.id = p.responsavel_id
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

-- ---------------------------------------------------------------- RLS de estoque_usuarios
alter table public.estoque_usuarios enable row level security;
drop policy if exists "estoque_usuarios: ler" on public.estoque_usuarios;
drop policy if exists "estoque_usuarios: editar" on public.estoque_usuarios;
drop policy if exists "estoque_usuarios: admin cadastra" on public.estoque_usuarios;
drop policy if exists "estoque_usuarios: admin remove" on public.estoque_usuarios;

-- quem tem acesso vê a lista (para escolher responsável de projeto); cada um vê o próprio cadastro
create policy "estoque_usuarios: ler" on public.estoque_usuarios for select to authenticated
  using (user_id = auth.uid() or public.estoque_is_active());
create policy "estoque_usuarios: editar" on public.estoque_usuarios for update to authenticated
  using (user_id = auth.uid() or public.estoque_tem_permissao('acesso:gerenciar'));
create policy "estoque_usuarios: admin cadastra" on public.estoque_usuarios for insert to authenticated
  with check (public.estoque_tem_permissao('acesso:gerenciar'));
create policy "estoque_usuarios: admin remove" on public.estoque_usuarios for delete to authenticated
  using (email <> public.estoque_admin_geral_email() and user_id is distinct from auth.uid()
         and public.estoque_tem_permissao('acesso:gerenciar'));

revoke all on public.estoque_usuarios from anon;
grant select, insert, update, delete on public.estoque_usuarios to authenticated;

-- ---------------------------------------------------------------- remove o modelo anterior
drop function if exists public.estoque_conceder_acesso(text, text, uuid);
drop function if exists public.estoque_conceder_acesso(text, text, text);
drop trigger if exists estoque_perfis_garantir_gestor on public.estoque_perfis;
-- A tabela antiga NÃO é apagada: ela tem chave estrangeira para auth.users e o Supabase
-- não deixa o SQL Editor mexer em nada ligado a auth.users ("must be owner of table users").
-- Ela fica arquivada com outro nome, sem acesso pelo app (os dados já foram copiados acima).
do $$
begin
  if to_regclass('public.estoque_controle_acesso') is not null then
    begin
      alter publication supabase_realtime drop table public.estoque_controle_acesso;
    exception when others then null;
    end;
    drop trigger if exists estoque_controle_acesso_garantir_gestor on public.estoque_controle_acesso;
    drop trigger if exists estoque_controle_acesso_auditoria on public.estoque_controle_acesso;
    drop trigger if exists estoque_perfis_auditoria on public.estoque_controle_acesso;
    drop policy if exists estoque_acesso_select on public.estoque_controle_acesso;
    drop policy if exists estoque_acesso_insert on public.estoque_controle_acesso;
    drop policy if exists estoque_acesso_update on public.estoque_controle_acesso;
    drop policy if exists estoque_acesso_delete on public.estoque_controle_acesso;
    alter table public.estoque_controle_acesso rename to estoque_controle_acesso_arquivo;
  end if;
  if to_regclass('public.estoque_controle_acesso_arquivo') is not null then
    revoke all on public.estoque_controle_acesso_arquivo from anon, authenticated;
    comment on table public.estoque_controle_acesso_arquivo is
      'Arquivo do controle de acesso antigo (substituído por estoque_usuarios). Pode ser apagado pelo suporte do Supabase se quiser.';
  end if;
end $$;
drop function if exists public.estoque_fn_garantir_gestor_acesso();

-- ---------------------------------------------------------------- realtime
do $$
begin
  alter publication supabase_realtime add table public.estoque_usuarios;
exception when duplicate_object then null;
         when undefined_object then null;
end $$;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------- login do administrador geral
-- Se o e-mail do administrador geral ainda não tem login neste projeto, cria com uma
-- senha provisória (ele troca no 1º acesso). O resultado desta última consulta mostra
-- a senha na tela do SQL Editor. Se o login já existia, a senha continua a mesma.
with s as (
  select gen_random_uuid() as uid,
         public.estoque_admin_geral_email() as email,
         substr(translate(encode(extensions.gen_random_bytes(12), 'base64'), '+/=0O1lI', 'abcdefgh'), 1, 10) as senha
   where not exists (select 1 from auth.users where lower(email) = public.estoque_admin_geral_email())
),
u as (
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  )
  select '00000000-0000-0000-0000-000000000000', s.uid, 'authenticated', 'authenticated', s.email,
         extensions.crypt(s.senha, extensions.gen_salt('bf')), now(),
         '{"provider":"email","providers":["email"]}'::jsonb,
         jsonb_build_object('full_name', 'Administrador', 'app', 'Estoque'),
         now(), now(), '', '', '', ''
    from s
  returning id
),
i as (
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  select gen_random_uuid(), s.uid, s.uid::text,
         jsonb_build_object('sub', s.uid::text, 'email', s.email, 'email_verified', true),
         'email', now(), now(), now()
    from s
  returning id
),
e as (
  insert into public.estoque_usuarios (user_id, email, full_name, perfil_id, trocar_senha)
  select s.uid, s.email, 'Administrador', (select id from public.estoque_perfis where nome = 'Administrador'), true
    from s
  on conflict (email) do update set user_id = excluded.user_id, trocar_senha = true
  returning id
)
select public.estoque_admin_geral_email() as admin_geral,
       coalesce((select senha from s), '(já tinha login: entre com a senha de sempre)') as senha_provisoria,
       (select count(*) from u) + (select count(*) from i) + (select count(*) from e) as registros_criados;

-- =====================================================================
-- Para usar outro administrador geral, troque o e-mail em
-- estoque_admin_geral_email() e rode esta migration de novo.
-- Os demais usuários são cadastrados pela tela Controle de acesso.
-- =====================================================================
