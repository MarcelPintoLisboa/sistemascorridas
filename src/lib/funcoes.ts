/** Edge Functions retornam o corpo do erro em error.context (Response) */
export async function lerErroFuncao(error: unknown): Promise<string | null> {
  const ctx = (error as { context?: Response }).context;
  if (ctx && typeof ctx.json === "function") {
    try {
      const corpo = await ctx.json();
      return corpo?.erro ?? null;
    } catch {
      return null;
    }
  }
  return null;
}
