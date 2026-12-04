import { useEffect, useState } from "react";
import { Fingerprint, KeyRound, ScanFace, Settings } from "lucide-react";
import { Capacitor } from "@capacitor/core";
import { useAuth } from "../auth/AuthProvider";
import { supabase } from "../lib/supabase";
import { Modal } from "../components/Modal";
import { CampoSenha } from "../components/CampoSenha";
import { biometriaDisponivel, confirmarBiometria, emailComBiometria, removerBiometria, salvarBiometria } from "../lib/biometria";

export function Configuracoes() {
  return (
    <div>
      <div className="cabecalho">
        <div>
          <h1><Settings size={24} /> Configurações</h1>
          <p className="ajuda">Sua senha e as preferências deste aparelho.</p>
        </div>
      </div>
      <Biometria />
      <MinhaSenha />
    </div>
  );
}

/** Entrar com Face ID / digital: liga e desliga neste aparelho */
function Biometria() {
  const { usuario } = useAuth();
  const [tipo, setTipo] = useState<string | null | undefined>(undefined); // undefined = verificando
  const [ligada, setLigada] = useState(false);
  const [pedirSenha, setPedirSenha] = useState(false);
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);

  useEffect(() => {
    biometriaDisponivel().then((t) => {
      setTipo(t);
      setLigada(!!t && emailComBiometria() === usuario?.email);
    });
  }, [usuario?.email]);

  const Icone = tipo && /face|facial/i.test(tipo) ? ScanFace : Fingerprint;
  const nome = tipo ?? "Face ID / biometria";
  const nativo = Capacitor.isNativePlatform();
  const podeUsar = nativo && !!tipo;
  const motivo = !nativo
    ? "Disponível no app para Android e iPhone. No computador o acesso é sempre com e-mail e senha."
    : tipo === undefined
      ? "Verificando o aparelho..."
      : tipo === null
        ? "Este aparelho não tem Face ID ou digital cadastrados. Cadastre nos ajustes do celular e volte aqui para habilitar."
        : null;

  async function desligar() {
    await removerBiometria();
    setLigada(false);
    setMsg({ tipo: "ok", texto: `Entrar com ${nome} foi desligado neste aparelho.` });
  }

  return (
    <section className="cartao">
      <h2><Icone size={20} /> Entrar com {nome}</h2>
      <p className="ajuda">Entre no Estoque sem digitar a senha. Ela fica guardada com segurança neste aparelho (Keychain / Keystore) e só é usada depois que o {nome} confirma que é você.</p>
      <label className={`interruptor ${podeUsar ? "" : "desabilitado"}`}>
        <input type="checkbox" role="switch" checked={ligada} disabled={!podeUsar}
          onChange={(e) => { setMsg(null); if (e.target.checked) setPedirSenha(true); else desligar(); }} />
        <span className="trilho"><span className="bolinha" /></span>
        <span>{ligada ? `${nome} habilitado neste aparelho` : `${nome} desabilitado`}</span>
      </label>
      {motivo && <p className="ajuda">{motivo}</p>}
      {msg && <div className={msg.tipo === "ok" ? "sucesso" : "erro"} style={{ marginTop: ".75rem" }}>{msg.texto}</div>}
      {pedirSenha && usuario && (
        <ConfirmarSenhaModal
          email={usuario.email}
          nome={nome}
          aoFechar={() => setPedirSenha(false)}
          aoLigar={() => { setLigada(true); setMsg({ tipo: "ok", texto: `Pronto! Da próxima vez entre com ${nome}.` }); }}
        />
      )}
    </section>
  );
}

/** Para guardar o login, confirma a senha atual e depois a biometria */
function ConfirmarSenhaModal({ email, nome, aoFechar, aoLigar }: { email: string; nome: string; aoFechar: () => void; aoLigar: () => void }) {
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  async function ligar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    if (!senha) return setErro("Informe sua senha");
    setSalvando(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
    if (error) {
      setSalvando(false);
      return setErro(/invalid login/i.test(error.message) ? "Senha incorreta. Confira e tente de novo." : error.message);
    }
    if (!(await confirmarBiometria(`Ativar ${nome}`))) {
      setSalvando(false);
      return setErro(`O ${nome} não foi confirmado. Tente de novo.`);
    }
    try {
      await salvarBiometria(email, senha);
    } catch (er) {
      setSalvando(false);
      return setErro(`Não foi possível guardar o login: ${(er as Error).message}`);
    }
    setSalvando(false);
    aoLigar();
    aoFechar();
  }

  return (
    <Modal titulo={`Ativar ${nome}`} aoFechar={aoFechar}>
      <form className="form" onSubmit={ligar}>
        <p>Digite sua senha para guardar o login neste aparelho.</p>
        <label>Senha<CampoSenha autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} autoFocus /></label>
        {erro && <div className="erro">{erro}</div>}
        <div className="acoes">
          <button type="button" className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn primario" disabled={salvando}>{salvando ? "Confirmando..." : "Ativar"}</button>
        </div>
      </form>
    </Modal>
  );
}

/** Qualquer usuário troca a própria senha (confirma a senha atual antes) */
function MinhaSenha() {
  const { usuario } = useAuth();
  const [atual, setAtual] = useState("");
  const [nova, setNova] = useState("");
  const [confirma, setConfirma] = useState("");
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [salvando, setSalvando] = useState(false);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (!usuario) return;
    if (!atual) return setMsg({ tipo: "erro", texto: "Informe a senha atual." });
    if (nova.length < 6) return setMsg({ tipo: "erro", texto: "A senha nova deve ter pelo menos 6 caracteres." });
    if (nova !== confirma) return setMsg({ tipo: "erro", texto: "As senhas não conferem." });
    setSalvando(true);
    const { error: errAtual } = await supabase.auth.signInWithPassword({ email: usuario.email, password: atual });
    if (errAtual) {
      setSalvando(false);
      return setMsg({ tipo: "erro", texto: /invalid login/i.test(errAtual.message) ? "Senha atual incorreta." : errAtual.message });
    }
    const { error } = await supabase.auth.updateUser({ password: nova });
    if (error) {
      setSalvando(false);
      return setMsg({ tipo: "erro", texto: /different|same/i.test(error.message) ? "A senha nova precisa ser diferente da atual." : error.message });
    }
    if (emailComBiometria() === usuario.email) await salvarBiometria(usuario.email, nova).catch(() => {});
    setSalvando(false);
    setAtual(""); setNova(""); setConfirma("");
    setMsg({ tipo: "ok", texto: "Senha alterada. Use a senha nova nos próximos acessos." });
  }

  return (
    <section className="cartao" style={{ marginTop: "1rem" }}>
      <h2><KeyRound size={20} /> Alterar minha senha</h2>
      <form className="form" onSubmit={salvar} noValidate style={{ maxWidth: 420 }}>
        <label>Senha atual<CampoSenha autoComplete="current-password" value={atual} onChange={(e) => { setAtual(e.target.value); setMsg(null); }} /></label>
        <label>Senha nova<CampoSenha autoComplete="new-password" placeholder="mínimo 6 caracteres" value={nova} onChange={(e) => { setNova(e.target.value); setMsg(null); }} /></label>
        <label>Confirmar senha nova<CampoSenha autoComplete="new-password" value={confirma} onChange={(e) => { setConfirma(e.target.value); setMsg(null); }} /></label>
        {msg && <div className={msg.tipo === "ok" ? "sucesso" : "erro"}>{msg.texto}</div>}
        <div className="acoes"><button className="btn primario" disabled={salvando}>{salvando ? "Salvando..." : "Alterar senha"}</button></div>
      </form>
    </section>
  );
}
