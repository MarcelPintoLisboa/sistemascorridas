import { useEffect, useRef, useState } from "react";
import { Fingerprint, ScanFace } from "lucide-react";
import { supabase } from "../lib/supabase";
import { Logo } from "../components/Logo";
import { LoginError, useAuth } from "../auth/AuthProvider";
import { CampoSenha } from "../components/CampoSenha";
import {
  biometriaDisponivel, confirmarBiometria, emailComBiometria, lerComBiometria,
  marcarRecusaBiometria, recusouBiometria, removerBiometria, salvarBiometria, SAIU_AGORA,
} from "../lib/biometria";

// Login: validação por campo, descobre se o erro é no
// e-mail ou na senha, e oferece "Esqueci minha senha" depois de 3 tentativas.

const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

type Aviso = { tipo: "erro" | "info" | "ok"; texto: string; acao?: { titulo: string; onClick: () => void } };

/** Valida o formato antes de chamar o servidor; devolve a mensagem de cada campo */
function validar(email: string, senha: string) {
  const e = email.trim();
  return {
    email: !e ? "Informe seu e-mail" : !EMAIL_VALIDO.test(e) ? "E-mail inválido. Confira se digitou certo (ex.: nome@email.com)" : null,
    senha: !senha ? "Informe sua senha" : senha.length < 6 ? "A senha tem pelo menos 6 caracteres" : null,
  };
}

export function Login() {
  const { signIn, authNotice, clearAuthNotice } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [emailErr, setEmailErr] = useState<string | null>(null);
  const [senhaErr, setSenhaErr] = useState<string | null>(null);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const tentativasErradas = useRef(0);
  /** nome do recurso (Face ID, digital...) quando a biometria está ligada neste aparelho */
  const [bio, setBio] = useState<string | null>(null);
  const autoTentou = useRef(false);

  useEffect(() => {
    (async () => {
      const tipo = await biometriaDisponivel();
      const salvo = emailComBiometria();
      if (!tipo || !salvo) return;
      setBio(tipo);
      setEmail(salvo);
      // abre a biometria sozinho ao abrir o app (menos logo depois de clicar em Sair)
      if (!autoTentou.current && !sessionStorage.getItem(SAIU_AGORA)) {
        autoTentou.current = true;
        onBiometria();
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** depois de entrar com senha, oferece guardar o login na biometria do aparelho */
  async function oferecerBiometria(mail: string, senha: string) {
    const tipo = await biometriaDisponivel();
    const e = mail.trim().toLowerCase();
    if (!tipo || recusouBiometria()) return;
    const salvo = emailComBiometria();
    if (salvo === e) return salvarBiometria(e, senha); // mantém a senha guardada atualizada
    if (!window.confirm(`Entrar com ${tipo} da próxima vez?

Você entra sem digitar a senha. Ela fica guardada com segurança neste aparelho. Dá para mudar depois em Configurações.`)) {
      marcarRecusaBiometria();
      return;
    }
    if (await confirmarBiometria(`Ativar ${tipo}`)) await salvarBiometria(e, senha);
  }

  async function onBiometria() {
    setAviso(null);
    clearAuthNotice();
    const cred = await lerComBiometria();
    if (!cred) return;
    setLoading(true);
    try {
      await signIn(cred.email, cred.password);
    } catch (e) {
      if (e instanceof LoginError && e.code === "credenciais") {
        // a senha mudou: apaga o login guardado e pede a senha nova
        await removerBiometria();
        setBio(null);
        setAviso({ tipo: "info", texto: "Sua senha mudou. Entre com a senha nova para ativar a biometria de novo." });
      } else setAviso({ tipo: "erro", texto: (e as Error).message });
    } finally {
      setLoading(false);
    }
  }

  // aviso vindo da conta (desativada, sem acesso, e-mail não confirmado) depois de tentar entrar
  const avisoAtual: Aviso | null = aviso ?? (authNotice ? { tipo: "erro", texto: authNotice } : null);

  async function onLogin(ev: React.FormEvent) {
    ev.preventDefault();
    const v = validar(email, password);
    setEmailErr(v.email);
    setSenhaErr(v.senha);
    setAviso(null);
    clearAuthNotice();
    if (v.email || v.senha) {
      setAviso({ tipo: "erro", texto: v.email && v.senha ? "Preencha o e-mail e a senha corretamente." : (v.email ?? v.senha)! });
      return;
    }

    setLoading(true);
    try {
      await signIn(email, password);
      tentativasErradas.current = 0;
      sessionStorage.removeItem(SAIU_AGORA);
      await oferecerBiometria(email, password);
    } catch (e) {
      const err = e instanceof LoginError ? e : new LoginError("outro", (e as Error).message);
      if (err.code === "credenciais") {
        // descobre qual dos dois está errado para avisar no campo certo
        const { data: existe, error } = await supabase.rpc("estoque_email_cadastrado", { p_email: email.trim() });
        if (error) {
          setAviso({ tipo: "erro", texto: "E-mail ou senha incorretos" });
        } else if (!existe) {
          setEmailErr("E-mail não encontrado.");
          setAviso({ tipo: "erro", texto: "Não encontramos uma conta com este e-mail. Confira se digitou certo ou peça seu acesso ao administrador." });
        } else {
          tentativasErradas.current += 1;
          setSenhaErr("Senha incorreta.");
          if (tentativasErradas.current >= 3) onForgot();
          else setAviso({ tipo: "erro", texto: "Senha incorreta. Confira e tente de novo." });
        }
      } else {
        setAviso({ tipo: "erro", texto: err.message });
      }
    } finally {
      setLoading(false);
    }
  }

  // O link de recuperação por e-mail abre o endereço configurado no Supabase (compartilhado
  // com outros sistemas), não este app. Por isso a senha nova é uma senha provisória gerada
  // pelo administrador em Controle de acesso; no próximo acesso a pessoa cria a própria senha.
  function onForgot() {
    setAviso({
      tipo: "info",
      texto: "Esqueceu a senha? Peça ao administrador do Estoque uma senha provisória (Controle de acesso > ícone da chave). No próximo acesso você cria uma senha nova.",
    });
  }

  return (
    <div className="tela-login">
      <form className="cartao login" onSubmit={onLogin} noValidate>
        <Logo className="logo-login" />
        <h1>Controle de Estoque</h1>
        <p className="ajuda">Controle de entradas e saídas de equipamentos</p>
        {avisoAtual && <AvisoBox aviso={avisoAtual} />}
        <label>
          E-mail
          <input
            type="email"
            autoComplete="username"
            placeholder="voce@email.com"
            value={email}
            aria-invalid={!!emailErr}
            className={emailErr ? "invalido" : undefined}
            onChange={(e) => { setEmail(e.target.value); setEmailErr(null); setAviso(null); }}
          />
          {emailErr && <span className="erro-campo">{emailErr}</span>}
        </label>
        <label>
          Senha
          <CampoSenha
            autoComplete="current-password"
            placeholder="••••••"
            value={password}
            aria-invalid={!!senhaErr}
            className={senhaErr ? "invalido" : undefined}
            onChange={(e) => { setPassword(e.target.value); setSenhaErr(null); setAviso(null); }}
          />
          {senhaErr && <span className="erro-campo">{senhaErr}</span>}
        </label>
        <button type="button" className="link-esqueci" onClick={onForgot}>Esqueci minha senha</button>
        <button className="btn primario grande" disabled={loading}>{loading ? "Entrando..." : "Entrar"}</button>
        {bio && (
          <button type="button" className="btn grande" disabled={loading} onClick={onBiometria}>
            {/face|facial/i.test(bio) ? <ScanFace size={20} /> : <Fingerprint size={20} />} Entrar com {bio}
          </button>
        )}
      </form>
    </div>
  );
}

/** Caixa de aviso no topo do formulário (erro, informação ou sucesso) */
function AvisoBox({ aviso }: { aviso: Aviso }) {
  return (
    <div role="alert" className={`aviso-login ${aviso.tipo}`}>
      <div>{aviso.texto}</div>
      {aviso.acao && (
        <button type="button" className="link-esqueci" onClick={aviso.acao.onClick}>{aviso.acao.titulo}</button>
      )}
    </div>
  );
}
