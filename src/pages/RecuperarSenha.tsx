import { useEffect, useState } from "react";
import { KeyRound } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../auth/AuthProvider";
import { CampoSenha } from "../components/CampoSenha";
import { emailComBiometria, salvarBiometria } from "../lib/biometria";
import { urlDeRetorno } from "../lib/linkAuth";

// Recuperação de senha por CÓDIGO enviado por e-mail (funciona no desktop, Android e iPhone).
// O link do e-mail abre o endereço configurado no Supabase (compartilhado com outros sistemas),
// então o app usa o código {{ .Token }} do mesmo e-mail: verifyOtp(type "recovery") abre a
// sessão e a pessoa cria a senha nova aqui mesmo.

const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ESPERA = 60; // segundos entre um envio e outro (limite do Supabase)

type Msg = { tipo: "erro" | "info" | "ok"; texto: string };

export function RecuperarSenha({ porLink = false }: { porLink?: boolean }) {
  const { recuperacao, encerrarRecuperacao, refreshProfile, session, encerrarNovaSenhaPorLink } = useAuth();
  const [email, setEmail] = useState(recuperacao ?? "");
  const [etapa, setEtapa] = useState<"email" | "codigo">("email");
  const [codigo, setCodigo] = useState("");
  const [senha, setSenha] = useState("");
  const [confirma, setConfirma] = useState("");
  const [msg, setMsg] = useState<Msg | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [espera, setEspera] = useState(0);

  useEffect(() => {
    if (espera <= 0) return;
    const t = setTimeout(() => setEspera((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [espera]);

  async function enviarCodigo(ev?: React.FormEvent) {
    ev?.preventDefault();
    const e = email.trim().toLowerCase();
    if (!EMAIL_VALIDO.test(e)) return setMsg({ tipo: "erro", texto: "Informe um e-mail válido (ex.: nome@email.com)." });
    setOcupado(true);
    setMsg(null);
    const { error } = await supabase.auth.resetPasswordForEmail(e, { redirectTo: urlDeRetorno() });
    setOcupado(false);
    if (error) {
      return setMsg({
        tipo: "erro",
        texto: /rate limit|security purposes|seconds/i.test(error.message)
          ? "Aguarde um minuto antes de pedir outro código."
          : error.message,
      });
    }
    setEtapa("codigo");
    setEspera(ESPERA);
    setMsg({ tipo: "ok", texto: `Se existir uma conta com ${e}, enviamos um e-mail. Abra o link "Reset Password" no aparelho onde o app está instalado: o app abre para você criar a senha nova. Confira também o spam.` });
  }

  async function redefinir(ev: React.FormEvent) {
    ev.preventDefault();
    const token = codigo.replace(/\D/g, "");
    if (token.length < 6) return setMsg({ tipo: "erro", texto: "Digite o código de 6 dígitos que chegou no e-mail." });
    if (senha.length < 6) return setMsg({ tipo: "erro", texto: "A senha nova deve ter pelo menos 6 caracteres." });
    if (senha !== confirma) return setMsg({ tipo: "erro", texto: "As senhas não conferem." });
    setOcupado(true);
    setMsg(null);
    const e = email.trim().toLowerCase();
    const { error: errCodigo } = await supabase.auth.verifyOtp({ email: e, token, type: "recovery" });
    if (errCodigo) {
      setOcupado(false);
      return setMsg({ tipo: "erro", texto: "Código inválido ou expirado. Confira os números ou peça um código novo." });
    }
    const { error } = await supabase.auth.updateUser({ password: senha });
    if (error) {
      setOcupado(false);
      return setMsg({ tipo: "erro", texto: /different|same/i.test(error.message) ? "Escolha uma senha diferente da atual." : error.message });
    }
    // senha criada pela própria pessoa: sai do modo "senha provisória" e atualiza a biometria
    await supabase.rpc("estoque_senha_trocada");
    if (emailComBiometria() === e) await salvarBiometria(e, senha).catch(() => {});
    await supabase.rpc("estoque_registrar_acesso");
    await refreshProfile();
    setOcupado(false);
    encerrarRecuperacao(); // segue para o sistema já logado
  }

  async function salvarPorLink(ev: React.FormEvent) {
    ev.preventDefault();
    if (senha.length < 6) return setMsg({ tipo: "erro", texto: "A senha nova deve ter pelo menos 6 caracteres." });
    if (senha !== confirma) return setMsg({ tipo: "erro", texto: "As senhas não conferem." });
    setOcupado(true);
    setMsg(null);
    const { error } = await supabase.auth.updateUser({ password: senha });
    if (error) {
      setOcupado(false);
      return setMsg({ tipo: "erro", texto: /different|same/i.test(error.message) ? "Escolha uma senha diferente da atual." : error.message });
    }
    const e = session?.user.email?.toLowerCase();
    await supabase.rpc("estoque_senha_trocada");
    if (e && emailComBiometria() === e) await salvarBiometria(e, senha).catch(() => {});
    await supabase.rpc("estoque_registrar_acesso");
    await refreshProfile();
    setOcupado(false);
    encerrarNovaSenhaPorLink(); // segue para o sistema já logado
  }

  async function voltar() {
    await supabase.auth.signOut();
    encerrarRecuperacao();
    encerrarNovaSenhaPorLink();
  }

  if (porLink) {
    return (
      <div className="tela-login">
        <form className="cartao login" onSubmit={salvarPorLink} noValidate>
          <div className="icone-chave"><KeyRound size={30} /></div>
          <h1>Criar senha nova</h1>
          {session?.user.email && <div className="email-acesso"><small>SEU E-MAIL DE ACESSO</small><strong>{session.user.email}</strong></div>}
          {!session && <p className="ajuda">Validando o link...</p>}
          {msg && <div role="alert" className={`aviso-login ${msg.tipo}`}>{msg.texto}</div>}
          <label>Senha nova
            <CampoSenha autoComplete="new-password" placeholder="mínimo 6 caracteres" value={senha} onChange={(e) => { setSenha(e.target.value); setMsg(null); }} autoFocus />
          </label>
          <label>Confirmar senha nova
            <CampoSenha autoComplete="new-password" value={confirma} onChange={(e) => { setConfirma(e.target.value); setMsg(null); }} />
          </label>
          <button className="btn primario grande" disabled={ocupado || !session}>{ocupado ? "Salvando..." : "Salvar senha nova e entrar"}</button>
          <button type="button" className="link-esqueci centro" onClick={voltar}>Cancelar</button>
        </form>
      </div>
    );
  }

  return (
    <div className="tela-login">
      {etapa === "email" ? (
        <form className="cartao login" onSubmit={enviarCodigo} noValidate>
          <div className="icone-chave"><KeyRound size={30} /></div>
          <h1>Recuperar senha</h1>
          <p className="ajuda">Vamos enviar um código para o seu e-mail. Com ele você cria uma senha nova aqui no app.</p>
          {msg && <div role="alert" className={`aviso-login ${msg.tipo}`}>{msg.texto}</div>}
          <label>E-mail
            <input type="email" autoComplete="username" placeholder="voce@email.com" value={email}
              onChange={(e) => { setEmail(e.target.value); setMsg(null); }} autoFocus />
          </label>
          <button className="btn primario grande" disabled={ocupado}>{ocupado ? "Enviando..." : "Enviar código"}</button>
          <button type="button" className="link-esqueci centro" onClick={voltar}>Voltar para o login</button>
        </form>
      ) : (
        <form className="cartao login" onSubmit={redefinir} noValidate>
          <div className="icone-chave"><KeyRound size={30} /></div>
          <h1>Criar senha nova</h1>
          <div className="email-acesso"><small>CÓDIGO ENVIADO PARA</small><strong>{email.trim().toLowerCase()}</strong></div>
          {msg && <div role="alert" className={`aviso-login ${msg.tipo}`}>{msg.texto}</div>}
          <p className="ajuda">Se o e-mail trouxer um código de 6 dígitos, você também pode digitar aqui:</p>
          <label>Código do e-mail
            <input inputMode="numeric" autoComplete="one-time-code" placeholder="000000" maxLength={10} className="senha-mono"
              value={codigo} onChange={(e) => { setCodigo(e.target.value.replace(/\D/g, "")); setMsg(null); }} autoFocus />
          </label>
          <label>Senha nova
            <CampoSenha autoComplete="new-password" placeholder="mínimo 6 caracteres" value={senha} onChange={(e) => { setSenha(e.target.value); setMsg(null); }} />
          </label>
          <label>Confirmar senha nova
            <CampoSenha autoComplete="new-password" value={confirma} onChange={(e) => { setConfirma(e.target.value); setMsg(null); }} />
          </label>
          <button className="btn primario grande" disabled={ocupado}>{ocupado ? "Salvando..." : "Salvar senha nova e entrar"}</button>
          <button type="button" className="btn" disabled={ocupado || espera > 0} onClick={() => enviarCodigo()}>
            {espera > 0 ? `Reenviar código (${espera}s)` : "Reenviar código"}
          </button>
          <button type="button" className="link-esqueci centro" onClick={voltar}>Voltar para o login</button>
        </form>
      )}
    </div>
  );
}
