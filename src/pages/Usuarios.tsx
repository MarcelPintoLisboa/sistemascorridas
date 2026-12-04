import { useCallback, useEffect, useState } from "react";
import { KeyRound, UserPlus } from "lucide-react";
import { msgErro, supabase } from "../lib/supabase";
import { useAuth } from "../auth/AuthProvider";
import { Modal } from "../components/Modal";
import { NOME_PAPEL } from "../lib/format";
import type { Papel, Perfil } from "../lib/types";

const PAPEIS: Papel[] = ["admin", "gestor", "operador", "consulta"];

export function Usuarios() {
  const { perfil: eu } = useAuth();
  const [lista, setLista] = useState<Perfil[]>([]);
  const [modal, setModal] = useState<"existente" | "novo" | null>(null);
  const [senhaDe, setSenhaDe] = useState<Perfil | null>(null);
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => {
    const { data } = await supabase.from("estoque_perfis").select("*").order("nome");
    setLista((data as Perfil[]) ?? []);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  async function atualizar(p: Perfil, dados: Partial<Perfil>) {
    setErro("");
    const { error } = await supabase.from("estoque_perfis").update(dados).eq("id", p.id);
    if (error) setErro(msgErro(error));
    carregar();
  }

  return (
    <div>
      <div className="cabecalho">
        <h1>Usuários e acessos</h1>
        <div className="acoes">
          <button className="btn" onClick={() => setModal("existente")}>Liberar usuário existente</button>
          <button className="btn primario" onClick={() => setModal("novo")}><UserPlus size={16} /> Criar novo usuário</button>
        </div>
      </div>
      <div className="cartao ajuda">
        <b>Administrador</b>: tudo, inclusive usuários e logs · <b>Gestor</b>: cadastra materiais/projetos, entradas e baixas ·
        <b> Operador</b>: registra saída, retorno e perda · <b>Consulta</b>: somente visualiza.
      </div>
      {erro && <div className="erro">{erro}</div>}
      <div className="tabela-wrap cartao">
        <table>
          <thead><tr><th>Nome</th><th>E-mail</th><th>Papel</th><th>Ativo</th><th></th></tr></thead>
          <tbody>
            {lista.map((p) => (
              <tr key={p.id} className={!p.ativo ? "inativo" : ""}>
                <td>{p.nome}</td>
                <td>{p.email}</td>
                <td>
                  <select value={p.papel} disabled={p.id === eu?.id} onChange={(e) => atualizar(p, { papel: e.target.value as Papel })}>
                    {PAPEIS.map((x) => <option key={x} value={x}>{NOME_PAPEL[x]}</option>)}
                  </select>
                </td>
                <td><input type="checkbox" checked={p.ativo} disabled={p.id === eu?.id} onChange={(e) => atualizar(p, { ativo: e.target.checked })} /></td>
                <td><button className="btn-icone" title="Redefinir senha" onClick={() => setSenhaDe(p)}><KeyRound size={16} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {modal && <NovoAcessoModal modo={modal} aoFechar={() => setModal(null)} aoSalvar={carregar} />}
      {senhaDe && <SenhaModal perfil={senhaDe} aoFechar={() => setSenhaDe(null)} />}
    </div>
  );
}

function NovoAcessoModal({ modo, aoFechar, aoSalvar }: { modo: "existente" | "novo"; aoFechar: () => void; aoSalvar: () => void }) {
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [papel, setPapel] = useState<Papel>("operador");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setSalvando(true);
    setErro("");
    let falha: string | null = null;
    if (modo === "existente") {
      const { error } = await supabase.rpc("estoque_conceder_acesso", { p_email: email, p_nome: nome, p_papel: papel });
      if (error) falha = msgErro(error);
    } else {
      const { data, error } = await supabase.functions.invoke("estoque-usuarios", { body: { acao: "criar", nome, email, senha, papel } });
      if (error) falha = (await lerErroFuncao(error)) ?? msgErro(error);
      else if (data?.erro) falha = data.erro;
    }
    setSalvando(false);
    if (falha) return setErro(falha);
    aoSalvar();
    aoFechar();
  }

  return (
    <Modal titulo={modo === "novo" ? "Criar novo usuário" : "Liberar acesso a usuário existente"} aoFechar={aoFechar}>
      <form className="form" onSubmit={salvar}>
        {modo === "existente" && <p className="ajuda">Para quem já tem login nos outros sistemas da empresa (mesmo banco de dados).</p>}
        <label>Nome<input value={nome} onChange={(e) => setNome(e.target.value)} required={modo === "novo"} /></label>
        <label>E-mail<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        {modo === "novo" && <label>Senha inicial (mín. 8 caracteres)<input type="text" value={senha} onChange={(e) => setSenha(e.target.value)} minLength={8} required /></label>}
        <label>Papel
          <select value={papel} onChange={(e) => setPapel(e.target.value as Papel)}>
            {PAPEIS.map((x) => <option key={x} value={x}>{NOME_PAPEL[x]}</option>)}
          </select>
        </label>
        {erro && <div className="erro">{erro}</div>}
        <div className="acoes">
          <button type="button" className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn primario" disabled={salvando}>{salvando ? "Salvando..." : "Salvar"}</button>
        </div>
      </form>
    </Modal>
  );
}

function SenhaModal({ perfil, aoFechar }: { perfil: Perfil; aoFechar: () => void }) {
  const [senha, setSenha] = useState("");
  const [msg, setMsg] = useState("");
  const [erro, setErro] = useState("");

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    const { data, error } = await supabase.functions.invoke("estoque-usuarios", { body: { acao: "redefinir_senha", id: perfil.id, senha } });
    if (error) return setErro((await lerErroFuncao(error)) ?? msgErro(error));
    if (data?.erro) return setErro(data.erro);
    setMsg("Senha alterada.");
  }

  return (
    <Modal titulo={`Redefinir senha - ${perfil.nome}`} aoFechar={aoFechar}>
      <form className="form" onSubmit={salvar}>
        <p className="ajuda">Atenção: o login é compartilhado com os outros sistemas da empresa; a nova senha vale para todos.</p>
        <label>Nova senha<input type="text" minLength={8} value={senha} onChange={(e) => setSenha(e.target.value)} required /></label>
        {erro && <div className="erro">{erro}</div>}
        {msg && <div className="sucesso">{msg}</div>}
        <div className="acoes">
          <button type="button" className="btn" onClick={aoFechar}>Fechar</button>
          <button className="btn primario">Salvar</button>
        </div>
      </form>
    </Modal>
  );
}

/** Edge Functions retornam o corpo do erro em error.context (Response) */
export async function lerErroFuncao(error: unknown): Promise<string | null> {
  const ctx = (error as { context?: Response }).context;
  if (ctx && typeof ctx.json === "function") {
    try {
      const corpo = await ctx.json();
      return corpo?.erro ?? null;
    } catch {
      return null;
    }
  }
  return null;
}
