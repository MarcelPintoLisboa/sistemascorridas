-- =====================================================================
-- Controle de acesso: alterar a senha de um usuário
--
-- estoque_definir_senha(usuario, senha, exigir_troca)
--   * quem tem a permissão "acesso:gerenciar" define a senha de qualquer usuário
--     (a senha do administrador geral só ele mesmo altera);
--   * exigir_troca = true: no próximo acesso a pessoa é obrigada a criar a própria senha.
-- Atenção: o login é compartilhado com os outros sistemas do mesmo projeto Supabase,
-- então a senha nova vale para todos eles.
--
-- Rode depois da 000400. Pode rodar de novo.
-- (No SQL Editor, se perguntar sobre RLS, escolha rodar SEM habilitar.)
-- =====================================================================

create or replace function public.estoque_definir_senha(
  p_usuario_id uuid,
  p_password text,
  p_exigir_troca boolean default true
) returns void
language plpgsql security definer set search_path = public, extensions as $fn$
declare v_u public.estoque_usuarios;
begin
  if not public.estoque_tem_permissao('acesso:gerenciar') then
    raise exception 'Seu perfil não permite alterar senhas de outros usuários';
  end if;
  if coalesce(length(p_password), 0) < 6 then
    raise exception 'A senha deve ter pelo menos 6 caracteres';
  end if;
  select * into v_u from public.estoque_usuarios where id = p_usuario_id;
  if not found then
    raise exception 'Usuário não encontrado';
  end if;
  if v_u.user_id is null then
    raise exception 'Esta pessoa ainda não tem login.';
  end if;
  if v_u.email = public.estoque_admin_geral_email() and not public.estoque_is_admin_geral() then
    raise exception 'A senha do administrador geral só pode ser alterada por ele.';
  end if;

  update auth.users
     set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')),
         email_confirmed_at = coalesce(email_confirmed_at, now()),
         updated_at = now()
   where id = v_u.user_id;

  update public.estoque_usuarios set trocar_senha = coalesce(p_exigir_troca, true) where id = p_usuario_id;

  insert into public.estoque_logs (tabela, operacao, registro_id, usuario_id, usuario_email, dados_novos)
  values ('auth', 'SENHA_ALTERADA', p_usuario_id::text, auth.uid(), auth.jwt() ->> 'email',
          jsonb_build_object('usuario', v_u.email, 'exigir_troca', coalesce(p_exigir_troca, true)));
end;
$fn$;

revoke all on function public.estoque_definir_senha(uuid, text, boolean) from public, anon;
grant execute on function public.estoque_definir_senha(uuid, text, boolean) to authenticated;

notify pgrst, 'reload schema';
