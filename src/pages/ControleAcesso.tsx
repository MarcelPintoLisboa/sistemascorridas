import { useCallback, useEffect, useMemo, useState } from "react";
import { KeyRound, Pencil, Plus, ShieldCheck, Trash2, UserPlus } from "lucide-react";
import { msgErro, supabase } from "../lib/supabase";
import { lerErroFuncao } from "../lib/funcoes";
import { PERMISSOES } from "../lib/permissoes";
import { useAuth } from "../auth/AuthProvider";
import { Modal } from "../components/Modal";
import type { Acesso, Perfil } from "../lib/types";

type Aba = "usuarios" | "perfis" | "quem";

export function ControleAcesso() {
  const [aba, setAba] = useState<Aba>("usuarios");
  const [usuarios, setUsuarios] = useState<Acesso[]>([]);
  const [perfis, setPerfis] = useState<Perfil[]>([]);
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => {
    const [u, p] = await Promise.all([
      supabase.from("estoque_controle_acesso").select("*, perfil:estoque_perfis(*)").order("nome"),
      supabase.from("estoque_perfis").select("*").order("nome"),
    ]);
    setUsuarios((u.data as Acesso[]) ?? []);
    setPerfis((p.data as Perfil[]) ?? []);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  return (
    <div>
      <div className="cabecalho">
        <div>
          <h1><ShieldCheck size={24} /> Controle de acesso</h1>
          <p className="ajuda">Quem tem acesso ao sistema e o que cada perfil pode fazer.</p>
        </div>
      </div>

      <div className="segmentado abas">
        <button className={aba === "usuarios" ? "ativo" : ""} onClick={() => setAba("usuarios")}>Usuários ({usuarios.length})</button>
        <button className={aba === "perfis" ? "ativo" : ""} onClick={() => setAba("perfis")}>Perfis e permissões ({perfis.length})</button>
        <button className={aba === "quem" ? "ativo" : ""} onClick={() => setAba("quem")}>Quem acessa o quê</button>
      </div>

      {erro && <div className="erro">{erro}</div>}
      {aba === "usuarios" && <AbaUsuarios usuarios={usuarios} perfis={perfis} recarregar={carregar} setErro={setErro} />}
      {aba === "perfis" && <AbaPerfis usuarios={usuarios} perfis={perfis} recarregar={carregar} setErro={setErro} />}
      {aba === "quem" && <AbaQuem usuarios={usuarios} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Usuários
// ---------------------------------------------------------------------------
function AbaUsuarios({ usuarios, perfis, recarregar, setErro }: {
  usuarios: Acesso[]; perfis: Perfil[]; recarregar: () => void; setErro: (s: string) => void;
}) {
  const { acesso: eu } = useAuth();
  const [modal, setModal] = useState<"existente" | "novo" | null>(null);
  const [senhaDe, setSenhaDe] = useState<Acesso | null>(null);
  const [filtro, setFiltro] = useState("");
  const [busca, setBusca] = useState("");

  async function atualizar(u: Acesso, dados: Partial<Pick<Acesso, "perfil_id" | "ativo">>) {
    setErro("");
    const { error } = await supabase.from("estoque_controle_acesso").update(dados).eq("id", u.id);
    if (error) setErro(msgErro(error));
    recarregar();
  }

  const b = busca.toLowerCase();
  const lista = usuarios.filter((u) =>
    (!filtro || u.perfil_id === filtro) &&
    (!b || u.nome.toLowerCase().includes(b) || (u.email ?? "").toLowerCase().includes(b)));

  return (
    <>
      <div className="filtros">
        <input placeholder="Buscar nome ou e-mail" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <select value={filtro} onChange={(e) => setFiltro(e.target.value)}>
          <option value="">Todos os perfis</option>
          {perfis.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
        </select>
        <div className="acoes" style={{ marginLeft: "auto" }}>
          <button className="btn" onClick={() => setModal("existente")}>Liberar usuário existente</button>
          <button className="btn primario" onClick={() => setModal("novo")}><UserPlus size={16} /> Criar novo usuário</button>
        </div>
      </div>
      <div className="tabela-wrap cartao">
        <table>
          <thead><tr><th>Nome</th><th>E-mail</th><th>Perfil</th><th>Ativo</th><th></th></tr></thead>
          <tbody>
            {lista.map((u) => (
              <tr key={u.id} className={!u.ativo ? "inativo" : ""}>
                <td><strong>{u.nome}</strong>{u.id === eu?.id && <small> (você)</small>}</td>
                <td>{u.email}</td>
                <td>
                  <select value={u.perfil_id} disabled={u.id === eu?.id} onChange={(e) => atualizar(u, { perfil_id: e.target.value })}>
                    {perfis.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                  </select>
                </td>
                <td><input type="checkbox" checked={u.ativo} disabled={u.id === eu?.id} onChange={(e) => atualizar(u, { ativo: e.target.checked })} /></td>
                <td><button className="btn-icone" title="Redefinir senha" onClick={() => setSenhaDe(u)}><KeyRound size={16} /></button></td>
              </tr>
            ))}
            {lista.length === 0 && <tr><td colSpan={5} className="vazio">Nenhum usuário.</td></tr>}
          </tbody>
        </table>
      </div>
      {modal && <NovoAcessoModal modo={modal} perfis={perfis} aoFechar={() => setModal(null)} aoSalvar={recarregar} />}
      {senhaDe && <SenhaModal usuario={senhaDe} aoFechar={() => setSenhaDe(null)} />}
    </>
  );
}

function NovoAcessoModal({ modo, perfis, aoFechar, aoSalvar }: {
  modo: "existente" | "novo"; perfis: Perfil[]; aoFechar: () => void; aoSalvar: () => void;
}) {
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [perfilId, setPerfilId] = useState(perfis.find((p) => p.nome === "Operador")?.id ?? perfis[0]?.id ?? "");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const perfil = perfis.find((p) => p.id === perfilId);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setSalvando(true);
    setErro("");
    let falha: string | null = null;
    if (modo === "existente") {
      const { error } = await supabase.rpc("estoque_conceder_acesso", { p_email: email, p_nome: nome, p_perfil_id: perfilId });
      if (error) falha = msgErro(error);
    } else {
      const { data, error } = await supabase.functions.invoke("estoque-usuarios", { body: { acao: "criar", nome, email, senha, perfil_id: perfilId } });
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
        <label>Perfil
          <select value={perfilId} onChange={(e) => setPerfilId(e.target.value)}>
            {perfis.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select>
        </label>
        {perfil && (
          <p className="ajuda">
            Poderá: {perfil.permissoes.length ? PERMISSOES.filter((x) => perfil.permissoes.includes(x.chave)).map((x) => x.nome).join(", ") : "somente consultar"}.
          </p>
        )}
        {erro && <div className="erro">{erro}</div>}
        <div className="acoes">
          <button type="button" className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn primario" disabled={salvando}>{salvando ? "Salvando..." : "Salvar"}</button>
        </div>
      </form>
    </Modal>
  );
}

function SenhaModal({ usuario, aoFechar }: { usuario: Acesso; aoFechar: () => void }) {
  const [senha, setSenha] = useState("");
  const [msg, setMsg] = useState("");
  const [erro, setErro] = useState("");

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    const { data, error } = await supabase.functions.invoke("estoque-usuarios", { body: { acao: "redefinir_senha", id: usuario.id, senha } });
    if (error) return setErro((await lerErroFuncao(error)) ?? msgErro(error));
    if (data?.erro) return setErro(data.erro);
    setMsg("Senha alterada.");
  }

  return (
    <Modal titulo={`Redefinir senha - ${usuario.nome}`} aoFechar={aoFechar}>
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

// ---------------------------------------------------------------------------
// Perfis e permissões (matriz)
// ---------------------------------------------------------------------------
function AbaPerfis({ usuarios, perfis, recarregar, setErro }: {
  usuarios: Acesso[]; perfis: Perfil[]; recarregar: () => void; setErro: (s: string) => void;
}) {
  const { perfil: meuPerfil } = useAuth();
  const [editar, setEditar] = useState<Perfil | "novo" | null>(null);
  const contagem = (id: string) => usuarios.filter((u) => u.perfil_id === id && u.ativo).length;
  const grupos = [...new Set(PERMISSOES.map((p) => p.grupo))];

  async function alternar(perfil: Perfil, chave: string) {
    setErro("");
    const nova = perfil.permissoes.includes(chave) ? perfil.permissoes.filter((x) => x !== chave) : [...perfil.permissoes, chave];
    const { error } = await supabase.from("estoque_perfis").update({ permissoes: nova }).eq("id", perfil.id);
    if (error) setErro(msgErro(error));
    recarregar();
  }

  async function excluir(perfil: Perfil) {
    if (contagem(perfil.id) > 0 || usuarios.some((u) => u.perfil_id === perfil.id)) {
      return setErro(`O perfil "${perfil.nome}" tem usuários vinculados. Mude o perfil deles antes de excluir.`);
    }
    if (!confirm(`Excluir o perfil "${perfil.nome}"?`)) return;
    const { error } = await supabase.from("estoque_perfis").delete().eq("id", perfil.id);
    if (error) setErro(msgErro(error));
    recarregar();
  }

  return (
    <>
      <div className="filtros">
        <p className="ajuda" style={{ margin: 0 }}>Marque o que cada perfil pode fazer. Todos os perfis podem consultar materiais, projetos e movimentações.</p>
        <button className="btn primario" style={{ marginLeft: "auto" }} onClick={() => setEditar("novo")}><Plus size={16} /> Novo perfil</button>
      </div>
      <div className="tabela-wrap cartao">
        <table className="matriz">
          <thead>
            <tr>
              <th>Permissão</th>
              {perfis.map((p) => (
                <th key={p.id} className="centro">
                  <div className="matriz-perfil">
                    <span>{p.nome}</span>
                    <small>{contagem(p.id)} usuário(s)</small>
                    <span className="matriz-acoes">
                      <button className="btn-icone" title="Editar nome/descrição" onClick={() => setEditar(p)}><Pencil size={14} /></button>
                      <button className="btn-icone" title="Excluir perfil" onClick={() => excluir(p)}><Trash2 size={14} /></button>
                    </span>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grupos.map((g) => (
              <GrupoLinhas key={g} grupo={g} perfis={perfis} meuPerfilId={meuPerfil?.id} alternar={alternar} />
            ))}
          </tbody>
        </table>
      </div>
      <p className="ajuda">Mudanças valem na hora para quem está usando o sistema. O seu próprio acesso a "Controle de acesso" não pode ser removido por aqui.</p>
      {editar && <PerfilModal perfil={editar === "novo" ? null : editar} perfis={perfis} aoFechar={() => setEditar(null)} aoSalvar={recarregar} />}
    </>
  );
}

function GrupoLinhas({ grupo, perfis, meuPerfilId, alternar }: {
  grupo: string; perfis: Perfil[]; meuPerfilId?: string; alternar: (p: Perfil, chave: string) => void;
}) {
  return (
    <>
      <tr className="matriz-grupo"><td colSpan={perfis.length + 1}>{grupo}</td></tr>
      {PERMISSOES.filter((x) => x.grupo === grupo).map((perm) => (
        <tr key={perm.chave}>
          <td><strong>{perm.nome}</strong><small className="bloco">{perm.descricao}</small></td>
          {perfis.map((p) => {
            const travado = perm.chave === "acesso:gerenciar" && p.id === meuPerfilId;
            return (
              <td key={p.id} className="centro">
                <input type="checkbox" className="check-grande" checked={p.permissoes.includes(perm.chave)} disabled={travado}
                  title={travado ? "Você não pode remover o seu próprio acesso ao controle de acesso" : ""}
                  onChange={() => alternar(p, perm.chave)} />
              </td>
            );
          })}
        </tr>
      ))}
    </>
  );
}

function PerfilModal({ perfil, perfis, aoFechar, aoSalvar }: {
  perfil: Perfil | null; perfis: Perfil[]; aoFechar: () => void; aoSalvar: () => void;
}) {
  const [nome, setNome] = useState(perfil?.nome ?? "");
  const [descricao, setDescricao] = useState(perfil?.descricao ?? "");
  const [copiarDe, setCopiarDe] = useState("");
  const [erro, setErro] = useState("");

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    const base = perfis.find((p) => p.id === copiarDe);
    const r = perfil
      ? await supabase.from("estoque_perfis").update({ nome: nome.trim(), descricao: descricao.trim() || null }).eq("id", perfil.id)
      : await supabase.from("estoque_perfis").insert({ nome: nome.trim(), descricao: descricao.trim() || null, permissoes: base?.permissoes ?? [] });
    if (r.error) return setErro(r.error.code === "23505" ? "Já existe um perfil com esse nome." : msgErro(r.error));
    aoSalvar();
    aoFechar();
  }

  return (
    <Modal titulo={perfil ? `Editar perfil ${perfil.nome}` : "Novo perfil"} aoFechar={aoFechar}>
      <form className="form" onSubmit={salvar}>
        <label>Nome<input value={nome} onChange={(e) => setNome(e.target.value)} required autoFocus /></label>
        <label>Descrição<input value={descricao} onChange={(e) => setDescricao(e.target.value)} /></label>
        {!perfil && (
          <label>Começar com as permissões de
            <select value={copiarDe} onChange={(e) => setCopiarDe(e.target.value)}>
              <option value="">Nenhuma (somente consulta)</option>
              {perfis.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </select>
          </label>
        )}
        {erro && <div className="erro">{erro}</div>}
        <div className="acoes">
          <button type="button" className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn primario">Salvar</button>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Quem acessa o quê
// ---------------------------------------------------------------------------
function AbaQuem({ usuarios }: { usuarios: Acesso[] }) {
  const ativos = useMemo(() => usuarios.filter((u) => u.ativo), [usuarios]);
  return (
    <div className="grade-quem">
      <section className="cartao">
        <h2>Consultar estoque, projetos e movimentações</h2>
        <p className="ajuda">Todos os usuários ativos ({ativos.length})</p>
      </section>
      {PERMISSOES.map((perm) => {
        const quem = ativos.filter((u) => u.perfil?.permissoes.includes(perm.chave));
        return (
          <section key={perm.chave} className="cartao">
            <h2>{perm.nome}</h2>
            <p className="ajuda">{perm.descricao}</p>
            {quem.length === 0 ? <p className="vazio">Ninguém</p> : (
              <ul className="chips">
                {quem.map((u) => <li key={u.id} title={u.email ?? ""}>{u.nome} <small>· {u.perfil?.nome}</small></li>)}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
