-- Conversas do Assistente IA (sessões do Claude Managed Agents) e o dono de cada uma.
-- Garante que um usuário não consiga continuar a conversa de outro.
create table if not exists public.estoque_assistente_sessoes (
  id                  text primary key,          -- id da sessão no Claude (sesn_...)
  usuario_id          uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at          timestamptz not null default now(),
  ultima_mensagem_em  timestamptz not null default now()
);

alter table public.estoque_assistente_sessoes enable row level security;

drop policy if exists estoque_assistente_sessoes_select on public.estoque_assistente_sessoes;
drop policy if exists estoque_assistente_sessoes_insert on public.estoque_assistente_sessoes;
drop policy if exists estoque_assistente_sessoes_update on public.estoque_assistente_sessoes;

create policy estoque_assistente_sessoes_select on public.estoque_assistente_sessoes for select to authenticated
  using (usuario_id = auth.uid() and public.estoque_papel() is not null);
create policy estoque_assistente_sessoes_insert on public.estoque_assistente_sessoes for insert to authenticated
  with check (usuario_id = auth.uid() and public.estoque_papel() is not null);
create policy estoque_assistente_sessoes_update on public.estoque_assistente_sessoes for update to authenticated
  using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());

revoke all on public.estoque_assistente_sessoes from anon;
grant select, insert, update on public.estoque_assistente_sessoes to authenticated;
