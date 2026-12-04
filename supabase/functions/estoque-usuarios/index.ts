// Edge Function: estoque-usuarios
// Cria novos usuários no Auth e concede o perfil do estoque, ou redefine senha.
// Somente usuários cujo perfil tem a permissão "acesso:gerenciar" podem chamar.
//
// Deploy:  supabase functions deploy estoque-usuarios --project-ref gchvpknsxvxozbfmsplf
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function resposta(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return resposta({ erro: "Método não permitido" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const authHeader = req.headers.get("Authorization") ?? "";
  const token = authHeader.replace(/^Bearer\s+/i, "");
  if (!token) return resposta({ erro: "Não autenticado" }, 401);

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

  // Valida quem está chamando
  const { data: userData, error: userErr } = await admin.auth.getUser(token);
  if (userErr || !userData.user) return resposta({ erro: "Sessão inválida" }, 401);

  const { data: chamador } = await admin
    .from("estoque_controle_acesso")
    .select("ativo, perfil:estoque_perfis(permissoes)")
    .eq("id", userData.user.id)
    .maybeSingle();
  const permissoes = (chamador?.perfil as unknown as { permissoes: string[] } | null)?.permissoes ?? [];
  if (!chamador || !chamador.ativo || !permissoes.includes("acesso:gerenciar")) {
    return resposta({ erro: "Seu perfil não permite gerenciar o controle de acesso" }, 403);
  }

  let body: Record<string, string>;
  try {
    body = await req.json();
  } catch {
    return resposta({ erro: "JSON inválido" }, 400);
  }

  const acao = body.acao;

  if (acao === "criar") {
    const email = (body.email ?? "").trim().toLowerCase();
    const nome = (body.nome ?? "").trim();
    const senha = body.senha ?? "";
    const perfilId = body.perfil_id ?? "";
    if (!email || !nome) return resposta({ erro: "Nome e e-mail são obrigatórios" }, 400);
    if (senha.length < 8) return resposta({ erro: "A senha deve ter pelo menos 8 caracteres" }, 400);
    const { data: perfil } = await admin.from("estoque_perfis").select("id, nome").eq("id", perfilId).maybeSingle();
    if (!perfil) return resposta({ erro: "Perfil inválido" }, 400);

    const { data: criado, error } = await admin.auth.admin.createUser({
      email,
      password: senha,
      email_confirm: true,
      user_metadata: { nome },
    });
    if (error || !criado.user) {
      return resposta({ erro: error?.message ?? "Falha ao criar usuário" }, 400);
    }

    const { error: perfilErr } = await admin.from("estoque_controle_acesso").upsert({
      id: criado.user.id,
      nome,
      email,
      perfil_id: perfil.id,
      ativo: true,
    });
    if (perfilErr) return resposta({ erro: perfilErr.message }, 400);

    await admin.from("estoque_logs").insert({
      tabela: "auth",
      operacao: "CRIAR_USUARIO",
      registro_id: criado.user.id,
      dados_novos: { email, nome, perfil: perfil.nome },
      usuario_id: userData.user.id,
      usuario_email: userData.user.email,
    });

    return resposta({ ok: true, id: criado.user.id });
  }

  if (acao === "redefinir_senha") {
    const id = body.id ?? "";
    const senha = body.senha ?? "";
    if (!id) return resposta({ erro: "Usuário não informado" }, 400);
    if (senha.length < 8) return resposta({ erro: "A senha deve ter pelo menos 8 caracteres" }, 400);

    // Só permite redefinir senha de quem tem perfil no estoque
    const { data: alvo } = await admin.from("estoque_controle_acesso").select("id").eq("id", id).maybeSingle();
    if (!alvo) return resposta({ erro: "Usuário não pertence ao sistema de estoque" }, 404);

    const { error } = await admin.auth.admin.updateUserById(id, { password: senha });
    if (error) return resposta({ erro: error.message }, 400);

    await admin.from("estoque_logs").insert({
      tabela: "auth",
      operacao: "REDEFINIR_SENHA",
      registro_id: id,
      usuario_id: userData.user.id,
      usuario_email: userData.user.email,
    });

    return resposta({ ok: true });
  }

  return resposta({ erro: "Ação inválida" }, 400);
});
