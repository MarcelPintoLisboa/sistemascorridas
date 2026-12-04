import { useEffect, useRef } from "react";
import { supabase } from "./supabase";

/**
 * Escuta alterações nas tabelas informadas e chama `aoMudar`.
 * É o que faz os saldos atualizarem sozinhos quando alguém registra
 * uma saída/retorno em outro computador ou celular.
 */
export function useRealtime(tabelas: string[], aoMudar: () => void) {
  const cb = useRef(aoMudar);
  cb.current = aoMudar;
  const chave = tabelas.join(",");

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const disparar = () => {
      clearTimeout(timer);
      timer = setTimeout(() => cb.current(), 300); // agrupa rajadas de eventos
    };
    const canal = supabase.channel(`rt-${chave}-${Math.random().toString(36).slice(2)}`);
    chave.split(",").forEach((t) =>
      canal.on("postgres_changes", { event: "*", schema: "public", table: t }, disparar),
    );
    canal.subscribe();
    return () => {
      clearTimeout(timer);
      supabase.removeChannel(canal);
    };
  }, [chave]);
}
