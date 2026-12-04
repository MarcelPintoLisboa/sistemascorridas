import { useState } from "react";
import { msgErro, supabase } from "../lib/supabase";
import { Logo } from "../components/Logo";

export function Login() {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [entrando, setEntrando] = useState(false);

  async function entrar(e: React.FormEvent) {
    e.preventDefault();
    setEntrando(true);
    setErro("");
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: senha });
    if (error) {
      setEntrando(false);
      return setErro(error.message === "Invalid login credentials" ? "E-mail ou senha inválidos" : msgErro(error));
    }
    await supabase.rpc("estoque_registrar_acesso"); // registra o login no log de auditoria
  }

  return (
    <div className="tela-login">
      <form className="cartao login" onSubmit={entrar}>
        <Logo className="logo-login" />
        <h1>Controle de Estoque</h1>
        <p className="ajuda">Controle de entradas e saídas de equipamentos</p>
        <label>E-mail<input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label>Senha<input type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} required /></label>
        {erro && <div className="erro">{erro}</div>}
        <button className="btn primario grande" disabled={entrando}>{entrando ? "Entrando..." : "Entrar"}</button>
      </form>
    </div>
  );
}

export function SemAcesso({ sair }: { sair: () => void }) {
  return (
    <div className="tela-login">
      <div className="cartao login">
        <h1>Acesso não liberado</h1>
        <p>Seu usuário não tem permissão para o sistema de estoque (ou foi desativado).</p>
        <p className="ajuda">Peça a um administrador para liberar seu acesso.</p>
        <button className="btn grande" onClick={sair}>Sair</button>
      </div>
    </div>
  );
}
