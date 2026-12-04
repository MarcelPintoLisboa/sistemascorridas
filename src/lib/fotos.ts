import { useEffect, useState } from "react";
import { BUCKET_FOTOS, supabase } from "./supabase";

// Bucket privado: as fotos são exibidas por URLs assinadas (válidas por 1h)
const cache = new Map<string, { url: string; expira: number }>();

export async function urlsAssinadas(caminhos: string[]): Promise<Record<string, string>> {
  const agora = Date.now();
  const faltando = [...new Set(caminhos.filter((c) => c && !((cache.get(c)?.expira ?? 0) > agora)))];
  if (faltando.length) {
    const { data } = await supabase.storage.from(BUCKET_FOTOS).createSignedUrls(faltando, 3600);
    data?.forEach((d) => {
      if (d.path && d.signedUrl) cache.set(d.path, { url: d.signedUrl, expira: agora + 3_300_000 });
    });
  }
  return Object.fromEntries(caminhos.map((c) => [c, cache.get(c)?.url ?? ""]));
}

export function useFotoUrls(caminhos: (string | null | undefined)[]) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const chave = caminhos.filter(Boolean).join("|");
  useEffect(() => {
    let ativo = true;
    const lista = chave ? chave.split("|") : [];
    if (lista.length) urlsAssinadas(lista).then((u) => ativo && setUrls(u));
    return () => {
      ativo = false;
    };
  }, [chave]);
  return urls;
}
