import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import type { Papel, Perfil } from "../lib/types";

export type Permissao =
  | "materiais:editar"
  | "projetos:editar"
  | "movimentar"
  | "estoque:ajustar"
  | "admin";

const PERMISSOES: Record<Permissao, Papel[]> = {
  "materiais:editar": ["admin", "gestor"],
  "projetos:editar": ["admin", "gestor"],
  movimentar: ["admin", "gestor", "operador"],
  "estoque:ajustar": ["admin", "gestor"],
  admin: ["admin"],
};

interface AuthCtx {
  session: Session | null;
  perfil: Perfil | null;
  carregando: boolean;
  pode: (p: Permissao) => boolean;
  sair: () => Promise<void>;
}

const Ctx = createContext<AuthCtx>(null as unknown as AuthCtx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [sessaoCarregada, setSessaoCarregada] = useState(false);
  const [perfil, setPerfil] = useState<Perfil | null>(null);
  const [perfilCarregando, setPerfilCarregando] = useState(false);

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
      setPerfil(null);
      return;
    }
    let ativo = true;
    setPerfilCarregando(true);
    supabase
      .from("estoque_perfis")
      .select("*")
      .eq("id", uid)
      .maybeSingle()
      .then(({ data }) => {
        if (!ativo) return;
        setPerfil(data && data.ativo ? (data as Perfil) : null);
        setPerfilCarregando(false);
      });
    return () => {
      ativo = false;
    };
  }, [uid]);

  const valor: AuthCtx = {
    session,
    perfil,
    carregando: !sessaoCarregada || perfilCarregando,
    pode: (p) => !!perfil && PERMISSOES[p].includes(perfil.papel),
    sair: async () => {
      await supabase.auth.signOut();
    },
  };

  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
