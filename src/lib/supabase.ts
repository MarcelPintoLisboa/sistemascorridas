import { createClient } from "@supabase/supabase-js";

const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? "";
const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? "";

/** false quando o app foi gerado sem VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY */
export const supabaseConfigurado = /^https?:\/\//.test(url) && anonKey.length > 20;

// Com configuração ausente, usa valores provisórios só para o app não quebrar ao abrir;
// a tela de "configuração ausente" é exibida no lugar do sistema (ver App.tsx).
export const supabase = createClient(
  supabaseConfigurado ? url : "https://configuracao-ausente.supabase.co",
  supabaseConfigurado ? anonKey : "configuracao-ausente",
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } },
);

export const BUCKET_FOTOS = "estoque-materiais";

/** Extrai a mensagem de erro do Supabase/PostgREST de forma amigável */
export function msgErro(e: unknown): string {
  if (!e) return "Erro desconhecido";
  if (typeof e === "string") return e;
  const err = e as { message?: string; details?: string };
  return err.message || err.details || "Erro desconhecido";
}
