import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import { SAIU_AGORA } from "../lib/biometria";
import { escutarLinks, lerLink } from "../lib/linkAuth";
import type { Permissao } from "../lib/permissoes";
import type { Perfil, Usuario } from "../lib/types";

// Autenticação: a cada entrada, estoque_minha_conta liga o login ao cadastro em
// estoque_usuarios e devolve a situação da conta e o perfil com as permissões.

interface AuthCtx {
  session: Session | null;
  /** cadastro do usuário em estoque_usuarios */
  usuario: Usuario | null;
  /** perfil do usuário (com as permissões) */
  perfil: Perfil | null;
  /** administrador geral fixo: sempre tem todas as permissões */
  isAdminGeral: boolean;
  carregando: boolean;
  pode: (p: Permissao) => boolean;
  refreshProfile: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  sair: () => Promise<void>;
  /** aviso para a tela de login (conta desativada, sem acesso, e-mail não confirmado...) */
  authNotice: string | null;
  clearAuthNotice: () => void;
  /** e-mail em recuperação de senha (tela de código); null = fora da recuperação */
  recuperacao: string | null;
  iniciarRecuperacao: (email: string) => void;
  encerrarRecuperacao: () => void;
  /** abriu o link do e-mail "Redefinir senha": mostra a tela de senha nova */
  novaSenhaPorLink: boolean;
  encerrarNovaSenhaPorLink: () => void;
}

const Ctx = createContext<AuthCtx | null>(null);

/** Motivo da falha no login, para a tela mostrar a mensagem no campo certo */
export type LoginErrorCode = "credenciais" | "nao_confirmado" | "limite" | "rede" | "outro";

export class LoginError extends Error {
  code: LoginErrorCode;
  constructor(code: LoginErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

function loginErrorCode(msg: string): LoginErrorCode {
  if (/invalid login|invalid credentials/i.test(msg)) return "credenciais";
  if (/email not confirmed/i.test(msg)) return "nao_confirmado";
  if (/rate limit|too many|security purposes/i.test(msg)) return "limite";
  if (/network|fetch|timeout|failed to/i.test(msg)) return "rede";
  return "outro";
}

interface MinhaConta {
  situacao: "ok" | "desativado" | "nao_confirmado" | "sem_acesso";
  usuario: Usuario;
  perfil: Perfil | null;
  admin_geral: boolean;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [perfil, setPerfil] = useState<Perfil | null>(null);
  const [isAdminGeral, setIsAdminGeral] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [recuperacao, setRecuperacao] = useState<string | null>(null);
  const [novaSenhaPorLink, setNovaSenhaPorLink] = useState(false);

  /** Liga o cadastro de estoque_usuarios ao login e carrega o perfil (controle de acesso) */
  const loadAccount = useCallback(async (s: Session | null) => {
    if (!s) {
      setUsuario(null);
      setPerfil(null);
      setIsAdminGeral(false);
      return;
    }
    const meta = s.user.user_metadata ?? {};
    const { data, error } = await supabase.rpc("estoque_minha_conta", {
      p_full_name: (meta.full_name as string) ?? null,
      p_phone: (meta.phone as string) ?? null,
    });
    if (error || !data) {
      setUsuario(null);
      setPerfil(null);
      setAuthNotice(`Não foi possível carregar sua conta${error ? `: ${error.message}` : ""}. Tente de novo.`);
      await supabase.auth.signOut();
      return;
    }
    const conta = data as MinhaConta;
    // os avisos aparecem na tela de login
    if (conta.situacao === "nao_confirmado") {
      setAuthNotice("Confirme seu e-mail pelo link que enviamos e depois entre de novo.");
      await supabase.auth.signOut();
      return;
    }
    if (conta.situacao === "desativado") {
      setAuthNotice("Seu acesso ao Estoque foi desativado. Fale com o administrador.");
      await supabase.auth.signOut();
      return;
    }
    if (conta.situacao === "sem_acesso") {
      setAuthNotice("Seu login ainda não tem acesso ao Estoque. Peça ao administrador para cadastrar seu e-mail.");
      await supabase.auth.signOut();
      return;
    }
    setUsuario(conta.usuario);
    setPerfil(conta.perfil);
    setIsAdminGeral(conta.admin_geral);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      await loadAccount(data.session);
      setCarregando(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_evt, s) => {
      setSession(s);
      // fora do callback do Supabase (evita travar o cliente de auth)
      setTimeout(() => loadAccount(s), 0);
    });
    return () => sub.subscription.unsubscribe();
  }, [loadAccount]);

  // Link do e-mail "Redefinir senha" aberto no app (Android, iPhone, Windows ou navegador)
  useEffect(() => escutarLinks(async (url) => {
    const d = lerLink(url);
    if (!d) return;
    if (d.erro || !d.access_token || !d.refresh_token) {
      setAuthNotice("O link de recuperação expirou ou já foi usado. Clique em “Esqueci minha senha” para receber outro.");
      return;
    }
    if (d.type === "recovery") setNovaSenhaPorLink(true); // antes de abrir a sessão, para não entrar direto no sistema
    const { error } = await supabase.auth.setSession({ access_token: d.access_token, refresh_token: d.refresh_token });
    if (error) {
      setNovaSenhaPorLink(false);
      setAuthNotice("O link de recuperação expirou ou já foi usado. Clique em “Esqueci minha senha” para receber outro.");
    }
  }), []);

  // Se o administrador mudar o perfil/permissões, a tela se ajusta sem precisar sair
  const uid = session?.user.id;
  useEffect(() => {
    if (!uid) return;
    const recarregar = () => supabase.auth.getSession().then(({ data }) => loadAccount(data.session));
    const canal = supabase
      .channel(`conta-${uid}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "estoque_usuarios", filter: `user_id=eq.${uid}` }, recarregar)
      .on("postgres_changes", { event: "*", schema: "public", table: "estoque_perfis" }, recarregar)
      .subscribe();
    return () => {
      supabase.removeChannel(canal);
    };
  }, [uid, loadAccount]);

  const value: AuthCtx = {
    session,
    usuario,
    perfil,
    isAdminGeral,
    carregando,
    pode: (p) => isAdminGeral || !!perfil?.permissoes.includes(p),
    refreshProfile: () => loadAccount(session),
    async signIn(email, password) {
      setAuthNotice(null);
      let error: { message: string } | null = null;
      try {
        ({ error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password }));
      } catch (e) {
        error = { message: (e as Error).message || "network" };
      }
      if (error) {
        const code = loginErrorCode(error.message);
        const msg = code === "rede" ? "Sem conexão com a internet. Confira sua rede e tente de novo." : translateAuthError(error.message);
        throw new LoginError(code, msg);
      }
      await supabase.rpc("estoque_registrar_acesso"); // registra o login no log de auditoria
    },
    async sair() {
      sessionStorage.setItem(SAIU_AGORA, "1");
      await supabase.auth.signOut();
    },
    authNotice,
    clearAuthNotice: () => setAuthNotice(null),
    recuperacao,
    iniciarRecuperacao: (email) => { setAuthNotice(null); setRecuperacao(email.trim().toLowerCase()); },
    encerrarRecuperacao: () => setRecuperacao(null),
    novaSenhaPorLink,
    encerrarNovaSenhaPorLink: () => setNovaSenhaPorLink(false),
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAuth precisa estar dentro do AuthProvider");
  return ctx;
}

function translateAuthError(msg: string) {
  if (/invalid login/i.test(msg)) return "E-mail ou senha incorretos";
  if (/password should be/i.test(msg)) return "A senha deve ter pelo menos 6 caracteres";
  if (/email not confirmed/i.test(msg)) return "Confirme seu e-mail antes de entrar. Abra o link que enviamos (veja também o spam).";
  if (/too many/i.test(msg)) return "Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo.";
  if (/rate limit|security purposes/i.test(msg)) return "Aguarde um minuto antes de pedir outro e-mail.";
  return msg;
}
