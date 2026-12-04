import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import type { Permissao } from "../lib/permissoes";
import type { Acesso, Perfil } from "../lib/types";

interface AuthCtx {
  session: Session | null;
  /** registro do usuário em estoque_controle_acesso */
  acesso: Acesso | null;
  /** perfil do usuário (com as permissões) */
  perfil: Perfil | null;
  carregando: boolean;
  pode: (p: Permissao) => boolean;
  sair: () => Promise<void>;
}

const Ctx = createContext<AuthCtx>(null as unknown as AuthCtx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [sessaoCarregada, setSessaoCarregada] = useState(false);
  const [acesso, setAcesso] = useState<Acesso | null>(null);
  const [acessoCarregando, setAcessoCarregando] = useState(false);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_evento, s) => {
      setSession(s);
      setSessaoCarregada(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const uid = session?.user.id;
  useEffect(() => {
    if (!uid) {
      setAcesso(null);
      return;
    }
    let ativo = true;
    const carregar = () =>
      supabase
        .from("estoque_controle_acesso")
        .select("*, perfil:estoque_perfis(*)")
        .eq("id", uid)
        .maybeSingle()
        .then(({ data }) => {
          if (!ativo) return;
          setAcesso(data && data.ativo ? (data as Acesso) : null);
          setAcessoCarregando(false);
        });
    setAcessoCarregando(true);
    carregar();

    // Se o administrador mudar o perfil/permissões, a tela se ajusta sem precisar sair
    const canal = supabase
      .channel(`acesso-${uid}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "estoque_controle_acesso", filter: `id=eq.${uid}` }, carregar)
      .on("postgres_changes", { event: "*", schema: "public", table: "estoque_perfis" }, carregar)
      .subscribe();
    return () => {
      ativo = false;
      supabase.removeChannel(canal);
    };
  }, [uid]);

  const perfil = acesso?.perfil ?? null;
  const valor: AuthCtx = {
    session,
    acesso,
    perfil,
    carregando: !sessaoCarregada || acessoCarregando,
    pode: (p) => !!perfil?.permissoes.includes(p),
    sair: async () => {
      await supabase.auth.signOut();
    },
  };

  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
