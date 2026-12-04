/**
 * Lê o motivo do erro de uma Edge Function (o corpo da resposta vem em error.context).
 * Devolve uma mensagem em português; nunca a genérica "non-2xx status code".
 */
export async function lerErroFuncao(error: unknown): Promise<string | null> {
  const ctx = (error as { context?: Response }).context;
  if (!ctx || typeof ctx.status !== "number") {
    const msg = (error as { message?: string })?.message ?? "";
    if (/failed to send|fetch|network/i.test(msg)) return "Sem conexão com o servidor. Confira a internet e tente de novo.";
    return null;
  }
  let corpo: Record<string, unknown> | null = null;
  let texto = "";
  try {
    texto = await ctx.clone().text();
    corpo = JSON.parse(texto);
  } catch {
    /* corpo não é JSON */
  }
  const doServidor = (corpo?.erro ?? corpo?.error ?? corpo?.message ?? corpo?.msg) as string | undefined;

  if (ctx.status === 404) return "FUNCAO_NAO_PUBLICADA";
  if (ctx.status === 401) return doServidor && !/jwt|token/i.test(doServidor) ? doServidor : "Sua sessão expirou. Saia e entre de novo no sistema.";
  if (ctx.status === 403) return doServidor ?? "Seu perfil não tem permissão para usar o assistente.";
  if (doServidor) return `${doServidor} (código ${ctx.status})`;
  if (ctx.status === 546 || /worker|boot|timeout/i.test(texto)) {
    return `A função do assistente falhou ao iniciar no servidor (código ${ctx.status}). Veja os logs em Supabase > Edge Functions > estoque-assistente.`;
  }
  return `O servidor respondeu com erro (código ${ctx.status})${texto ? `: ${texto.slice(0, 200)}` : ""}.`;
}
