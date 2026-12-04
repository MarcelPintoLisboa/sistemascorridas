import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";

// Links de autenticação (e-mail "Redefinir senha") que abrem o próprio app.
//
// O e-mail do Supabase leva ao endereço passado em redirectTo. Em vez do Site URL do
// projeto (compartilhado com outros sistemas), o Estoque pede para voltar em
//   estoque-corpore-sano://recuperar#access_token=...&refresh_token=...&type=recovery
// - Android / iPhone: o sistema abre o app (evento appUrlOpen do @capacitor/app)
// - Windows: o navegador abre o app desktop (protocolo registrado pelo Electron)
// - Navegador (npm run dev / PWA): volta para a própria página
//
// No Supabase: Authentication > URL Configuration > Redirect URLs > "estoque-corpore-sano://**"

export const ESQUEMA = "estoque-corpore-sano";

const ehDesktop = () => window.location.protocol === "file:";

/** Para onde o link do e-mail deve voltar */
export function urlDeRetorno(): string {
  if (Capacitor.isNativePlatform() || ehDesktop()) return `${ESQUEMA}://recuperar`;
  return `${window.location.origin}${window.location.pathname}`;
}

export interface DadosLink {
  access_token?: string;
  refresh_token?: string;
  type?: string;
  erro?: string;
}

/** Lê os parâmetros do link (vêm no fragmento #... ou na query ?...) */
export function lerLink(url: string): DadosLink | null {
  const partes = [url.split("#")[1] ?? "", (url.split("?")[1] ?? "").split("#")[0]];
  const p = new URLSearchParams(partes.filter(Boolean).join("&"));
  const dados: DadosLink = {
    access_token: p.get("access_token") ?? undefined,
    refresh_token: p.get("refresh_token") ?? undefined,
    type: p.get("type") ?? undefined,
    erro: p.get("error_description") ?? p.get("error") ?? undefined,
  };
  return dados.access_token || dados.erro ? dados : null;
}

// No navegador o HashRouter usa o "#" da URL: guarda o fragmento antes de ele ser trocado
const hashInicial = typeof window !== "undefined" ? window.location.href : "";

/** Chama `tratar` para cada link de autenticação recebido; devolve a função para parar */
export function escutarLinks(tratar: (url: string) => void): () => void {
  const paradas: (() => void)[] = [];

  if (Capacitor.isNativePlatform()) {
    App.getLaunchUrl().then((r) => { if (r?.url?.startsWith(`${ESQUEMA}:`)) tratar(r.url); }).catch(() => {});
    const h = App.addListener("appUrlOpen", (e) => { if (e.url.startsWith(`${ESQUEMA}:`)) tratar(e.url); });
    paradas.push(() => { h.then((x) => x.remove()); });
  } else if (ehDesktop()) {
    // o Electron (electron/main.cjs) entrega o link por este evento
    const w = window as unknown as { __estoqueLinkPendente?: string };
    if (w.__estoqueLinkPendente) { tratar(w.__estoqueLinkPendente); w.__estoqueLinkPendente = undefined; }
    const ouvir = (e: Event) => { w.__estoqueLinkPendente = undefined; tratar((e as CustomEvent<string>).detail); };
    window.addEventListener("estoque-link", ouvir);
    paradas.push(() => window.removeEventListener("estoque-link", ouvir));
  } else if (lerLink(hashInicial)) {
    tratar(hashInicial);
    window.history.replaceState(null, "", window.location.pathname + "#/");
  }

  return () => paradas.forEach((p) => p());
}
