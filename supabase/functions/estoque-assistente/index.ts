// Edge Function: estoque-assistente
// Assistente IA do estoque usando Claude Managed Agents.
//
// - O agente (modelo, prompt e ferramentas) é definido em claude/agents/assistente-estoque.md
//   e sincronizado com `ant apply`. Esta função só cria/continua sessões.
// - As ferramentas são "custom tools": o Claude pede, ESTA função executa a consulta no Supabase
//   com o token do próprio usuário (o RLS vale também para o assistente) e devolve o resultado.
// - Somente leitura: o assistente não registra movimentações.
//
// Secrets necessários (supabase secrets set ...):
//   ANTHROPIC_API_KEY, ESTOQUE_ASSISTENTE_ENVIRONMENT_ID
//   ESTOQUE_ASSISTENTE_AGENT_ID (opcional: sem ele a função procura o agente pelo nome e,
//   se não existir, cria a partir de agente.json, gerado do .md por `npm run assistente:publicar`)
import Anthropic from "npm:@anthropic-ai/sdk";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import agenteDef from "./agente.json" with { type: "json" };

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const resposta = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const PRAZO_MS = 120_000;

const anthropic = new Anthropic(); // lê ANTHROPIC_API_KEY

/** ID do agente: secret, ou o agente com o mesmo nome na conta, ou cria um novo (fica em cache). */
let agenteEmCache: string | null = null;
async function idDoAgente(): Promise<string> {
  const doSecret = Deno.env.get("ESTOQUE_ASSISTENTE_AGENT_ID");
  if (doSecret) return doSecret;
  if (agenteEmCache) return agenteEmCache;
  for await (const a of anthropic.beta.agents.list()) {
    if (a.name === agenteDef.name) return (agenteEmCache = a.id);
  }
  // deno-lint-ignore no-explicit-any
  const novo = await anthropic.beta.agents.create(agenteDef as any);
  console.log(`Agente criado: ${novo.id}`);
  return (agenteEmCache = novo.id);
}

// ---------------------------------------------------------------------------
// Ferramentas (consultas somente leitura, executadas com o JWT do usuário)
// ---------------------------------------------------------------------------
type Entrada = Record<string, unknown>;

/** Remove caracteres que quebram filtros do PostgREST (.or / ilike) */
const limpar = (v: unknown) => String(v ?? "").replace(/[%,()*\\]/g, " ").trim();
const limiteDe = (v: unknown, padrao: number) => Math.min(Math.max(Number(v) || padrao, 1), 200);

async function buscarMateriais(db: SupabaseClient, e: Entrada) {
  let q = db.from("estoque_vw_materiais")
    .select("id,codigo,nome,categoria_nome,unidade,quantidade_total,quantidade_disponivel,quantidade_em_uso,quantidade_reservada,quantidade_livre,estoque_minimo,localizacao,valor_unitario,valor_total,valor_em_estoque,valor_em_uso")
    .eq("ativo", true).order("nome").limit(limiteDe(e.limite, 50));
  const t = limpar(e.termo);
  if (t) q = q.or(`nome.ilike.%${t}%,codigo.ilike.%${t}%`);
  const { data, error } = await q;
  if (error) throw error;
  let lista = data ?? [];
  if (e.somente_estoque_baixo) {
    lista = lista.filter((m) => m.estoque_minimo > 0 && m.quantidade_disponivel <= m.estoque_minimo);
  }
  return lista;
}

async function listarProjetos(db: SupabaseClient, e: Entrada) {
  let q = db.from("estoque_vw_projetos")
    .select("id,codigo,nome,local,data_evento,data_saida,data_retorno_prevista,status,responsavel_nome,total_itens,total_solicitado,total_enviado,total_a_enviar,total_devolvido,total_perdido,total_pendente_retorno,valor_enviado,valor_pendente_retorno,valor_perdido")
    .order("data_evento", { ascending: false }).limit(100);
  const status = String(e.status ?? "ativos");
  if (status === "ativos") q = q.in("status", ["planejamento", "em_andamento"]);
  else if (status !== "todos") q = q.eq("status", status);
  const t = limpar(e.termo);
  if (t) q = q.or(`nome.ilike.%${t}%,codigo.ilike.%${t}%`);
  const { data, error } = await q;
  if (error) throw error;
  return data ?? [];
}

async function detalharProjeto(db: SupabaseClient, e: Entrada) {
  const termo = limpar(e.projeto);
  if (!termo) return { erro: "Informe o projeto" };
  const uuid = /^[0-9a-f-]{36}$/i.test(termo);
  let q = db.from("estoque_vw_projetos").select("*").limit(5);
  q = uuid ? q.eq("id", termo) : q.or(`nome.ilike.%${termo}%,codigo.ilike.%${termo}%`);
  const { data: projetos, error } = await q;
  if (error) throw error;
  if (!projetos?.length) return { erro: `Nenhum projeto encontrado para "${termo}"` };
  if (projetos.length > 1) {
    return { aviso: "Mais de um projeto encontrado; peça ao usuário para escolher.", projetos: projetos.map((p) => ({ id: p.id, nome: p.nome, codigo: p.codigo, status: p.status, data_evento: p.data_evento })) };
  }
  const p = projetos[0];
  const { data: itens, error: e2 } = await db.from("estoque_projeto_itens")
    .select("quantidade_solicitada,quantidade_enviada,quantidade_devolvida,quantidade_perdida,material:estoque_materiais(nome,codigo,unidade,quantidade_disponivel)")
    .eq("projeto_id", p.id);
  if (e2) throw e2;
  return {
    projeto: p,
    demanda: (itens ?? []).map((i) => {
      const m = i.material as unknown as { nome: string; codigo: string | null; unidade: string; quantidade_disponivel: number } | null;
      return {
        material: m?.nome, codigo: m?.codigo, unidade: m?.unidade,
        solicitado: i.quantidade_solicitada,
        enviado: i.quantidade_enviada,
        falta_enviar: i.quantidade_solicitada - i.quantidade_enviada,
        devolvido: i.quantidade_devolvida,
        perdido: i.quantidade_perdida,
        pendente_retorno: i.quantidade_enviada - i.quantidade_devolvida - i.quantidade_perdida,
        no_estoque_agora: m?.quantidade_disponivel,
      };
    }),
  };
}

async function listarMovimentacoes(db: SupabaseClient, e: Entrada) {
  const material = limpar(e.material);
  const projeto = limpar(e.projeto);
  // !inner faz o filtro na tabela relacionada restringir as movimentações
  const sel = `tipo,quantidade,saldo_disponivel_apos,observacao,usuario_nome,created_at,` +
    `material:estoque_materiais${material ? "!inner" : ""}(nome,codigo,unidade),` +
    `projeto:estoque_projetos${projeto ? "!inner" : ""}(nome,codigo)`;
  let q = db.from("estoque_movimentacoes").select(sel)
    .order("created_at", { ascending: false }).limit(limiteDe(e.limite, 30));
  if (e.tipo) q = q.eq("tipo", String(e.tipo));
  if (e.dias) q = q.gte("created_at", new Date(Date.now() - Number(e.dias) * 86_400_000).toISOString());
  if (material) q = q.ilike("material.nome", `%${material}%`);
  if (projeto) q = q.ilike("projeto.nome", `%${projeto}%`);
  const { data, error } = await q;
  if (error) throw error;
  return data ?? [];
}

async function executarFerramenta(db: SupabaseClient, nome: string, entrada: Entrada): Promise<string> {
  try {
    let r: unknown;
    switch (nome) {
      case "buscar_materiais": r = await buscarMateriais(db, entrada); break;
      case "listar_projetos": r = await listarProjetos(db, entrada); break;
      case "detalhar_projeto": r = await detalharProjeto(db, entrada); break;
      case "listar_movimentacoes": r = await listarMovimentacoes(db, entrada); break;
      default: return JSON.stringify({ erro: `Ferramenta desconhecida: ${nome}` });
    }
    return JSON.stringify({ hoje: new Date().toISOString().slice(0, 10), resultado: r });
  } catch (err) {
    const msg = (err as { message?: string })?.message ?? String(err);
    return JSON.stringify({ erro: `Falha na consulta: ${msg}` });
  }
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return resposta({ erro: "Método não permitido" }, 405);

  const ENV_ID = Deno.env.get("ESTOQUE_ASSISTENTE_ENVIRONMENT_ID");
  if (!ENV_ID || !Deno.env.get("ANTHROPIC_API_KEY")) {
    return resposta({ erro: "Assistente não configurado no servidor (secrets do Claude ausentes)." }, 500);
  }

  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader) return resposta({ erro: "Não autenticado" }, 401);

  // Cliente com o token do usuário: todas as consultas respeitam o RLS dele
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });

  const { data: userData } = await db.auth.getUser(authHeader.replace(/^Bearer\s+/i, ""));
  if (!userData.user) return resposta({ erro: "Sessão inválida" }, 401);
  const { data: podeUsar } = await db.rpc("estoque_tem_permissao", { p_permissao: "assistente:usar" });
  if (!podeUsar) return resposta({ erro: "Seu perfil não tem acesso ao Assistente IA" }, 403);

  let body: { mensagem?: string; sessao_id?: string | null };
  try {
    body = await req.json();
  } catch {
    return resposta({ erro: "JSON inválido" }, 400);
  }
  const mensagem = (body.mensagem ?? "").trim().slice(0, 4000);
  if (!mensagem) return resposta({ erro: "Mensagem vazia" }, 400);

  const controle = new AbortController();
  const timer = setTimeout(() => controle.abort(), PRAZO_MS);

  try {
    // Continua a conversa só se a sessão pertencer a este usuário
    let sessaoId: string | null = null;
    if (body.sessao_id) {
      const { data } = await db.from("estoque_assistente_sessoes").select("id").eq("id", body.sessao_id).maybeSingle();
      sessaoId = data?.id ?? null;
    }
    if (!sessaoId) {
      const sessao = await anthropic.beta.sessions.create({
        agent: await idDoAgente(),
        environment_id: ENV_ID,
        title: `Estoque - ${userData.user.email ?? userData.user.id}`,
      });
      sessaoId = sessao.id;
      const { error } = await db.from("estoque_assistente_sessoes").insert({ id: sessaoId, usuario_id: userData.user.id });
      if (error) throw error;
    } else {
      await db.from("estoque_assistente_sessoes").update({ ultima_mensagem_em: new Date().toISOString() }).eq("id", sessaoId);
    }

    // Abre o stream ANTES de enviar a mensagem para não perder eventos
    const stream = await anthropic.beta.sessions.events.stream(sessaoId, {}, { signal: controle.signal });
    await anthropic.beta.sessions.events.send(sessaoId, {
      events: [{ type: "user.message", content: [{ type: "text", text: mensagem }] }],
    });

    const partes: string[] = [];
    loop: for await (const ev of stream) {
      switch (ev.type) {
        case "agent.message":
          for (const bloco of ev.content) if (bloco.type === "text" && bloco.text.trim()) partes.push(bloco.text);
          break;
        case "agent.custom_tool_use": {
          const saida = await executarFerramenta(db, ev.name, (ev.input ?? {}) as Entrada);
          await anthropic.beta.sessions.events.send(sessaoId, {
            events: [{ type: "user.custom_tool_result", custom_tool_use_id: ev.id, content: [{ type: "text", text: saida }] }],
          });
          break;
        }
        case "session.status_idle":
          // requires_action = aguardando o resultado de uma ferramenta; continua escutando
          if (ev.stop_reason.type !== "requires_action") break loop;
          break;
        case "session.status_terminated":
          throw new Error("A sessão do assistente foi encerrada. Inicie uma nova conversa.");
        default: {
          // erro dentro da sessão (ex.: créditos acabaram no meio da conversa)
          const e = ev as { type: string; error?: { message?: string }; message?: string };
          if (e.type === "session.error") throw new Error(e.error?.message ?? e.message ?? "Erro na sessão do assistente");
        }
      }
    }

    // Log de auditoria (quem perguntou o quê)
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    await admin.from("estoque_logs").insert({
      tabela: "assistente", operacao: "PERGUNTA", registro_id: sessaoId,
      dados_novos: { pergunta: mensagem }, usuario_id: userData.user.id, usuario_email: userData.user.email,
    });

    return resposta({ sessao_id: sessaoId, resposta: partes.join("\n\n") });
  } catch (err) {
    if (controle.signal.aborted) return resposta({ erro: "O assistente demorou demais para responder. Tente novamente." }, 504);
    // conta da Anthropic sem créditos: o app mostra o aviso para colocar crédito
    if (/credit balance|billing|insufficient.*(credit|fund)|purchase credits/i.test(String((err as { message?: string })?.message ?? err))) {
      return resposta({ erro: "SEM_CREDITO" }, 402);
    }
    if (err instanceof Anthropic.RateLimitError) return resposta({ erro: "Muitas perguntas ao mesmo tempo. Aguarde alguns segundos." }, 429);
    if (err instanceof Anthropic.AuthenticationError) return resposta({ erro: "Chave da API do Claude inválida no servidor." }, 500);
    if (err instanceof Anthropic.NotFoundError) return resposta({ erro: "Agente/ambiente do Claude não encontrado. Verifique os IDs nos secrets." }, 500);
    if (err instanceof Anthropic.APIError) return resposta({ erro: `Erro da API do Claude (${err.status}): ${err.message}` }, 502);
    const msg = (err as { message?: string })?.message ?? String(err);
    return resposta({ erro: msg }, 500);
  } finally {
    clearTimeout(timer);
  }
});
