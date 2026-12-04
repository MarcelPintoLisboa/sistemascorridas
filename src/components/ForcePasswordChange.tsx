import { useState } from "react";
import { KeyRound } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../auth/AuthProvider";
import { CampoSenha } from "./CampoSenha";
import { emailComBiometria, salvarBiometria } from "../lib/biometria";

/** 1º acesso com senha provisória: a pessoa cria a própria senha antes de usar o sistema */
export function ForcePasswordChange() {
  const { usuario, refreshProfile, sair } = useAuth();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [erro, setErro] = useState("");

  async function save(ev: React.FormEvent) {
    ev.preventDefault();
    setErro("");
    if (password.length < 6) return setErro("A senha deve ter pelo menos 6 caracteres");
    if (password !== confirm) return setErro("As senhas não conferem");
    setSaving(true);
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      setSaving(false);
      // o Supabase recusa repetir a mesma senha
      return setErro(/different|same/i.test(error.message) ? "Escolha uma senha diferente da provisória." : error.message);
    }
    // se o login está guardado na biometria deste aparelho, guarda a senha nova
    if (usuario?.email && emailComBiometria() === usuario.email) await salvarBiometria(usuario.email, password).catch(() => {});
    await supabase.rpc("estoque_senha_trocada");
    await refreshProfile();
    setSaving(false);
  }

  return (
    <div className="tela-login">
      <form className="cartao login" onSubmit={save} noValidate>
        <div className="icone-chave"><KeyRound size={30} /></div>
        <h1>Crie sua senha</h1>
        <p className="ajuda">Você entrou com uma senha provisória. Para continuar, crie uma senha só sua.</p>
        {usuario?.email && (
          <div className="email-acesso">
            <small>SEU E-MAIL DE ACESSO</small>
            <strong>{usuario.email}</strong>
          </div>
        )}
        <label>Nova senha
          <CampoSenha autoComplete="new-password" placeholder="mínimo 6 caracteres" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <label>Confirmar nova senha
          <CampoSenha autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </label>
        {erro && <div className="erro">{erro}</div>}
        <button className="btn primario grande" disabled={saving}>{saving ? "Salvando..." : "Salvar minha senha"}</button>
        <button type="button" className="link-esqueci centro" onClick={sair}>Sair</button>
      </form>
    </div>
  );
}
