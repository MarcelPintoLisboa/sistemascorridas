import { useCallback, useEffect, useMemo, useState } from "react";
import { KeyRound, Pencil, Plus, RefreshCw, ShieldCheck, Trash2, UserPlus } from "lucide-react";
import { msgErro, supabase } from "../lib/supabase";
import { PERMISSOES } from "../lib/permissoes";
import { generatePassword } from "../lib/password";
import { useAuth } from "../auth/AuthProvider";
import { CampoSenha } from "../components/CampoSenha";
import { emailComBiometria, salvarBiometria } from "../lib/biometria";
import { Modal } from "../components/Modal";
import type { Perfil, Usuario } from "../lib/types";

type Aba = "usuarios" | "perfis" | "quem";

export function ControleAcesso() {
  const [aba, setAba] = useState<Aba>("usuarios");
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [perfis, setPerfis] = useState<Perfil[]>([]);
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => {
    const [u, p] = await Promise.all([
      supabase.from("estoque_usuarios").select("*, perfil:estoque_perfis(*)").order("full_name"),
      supabase.from("estoque_perfis").select("*").order("nome"),
    ]);
    setUsuarios((u.data as Usuario[]) ?? []);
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

const nomeDe = (u: Usuario) => u.full_name || u.email;

// ---------------------------------------------------------------------------
// Usuários (o administrador cadastra e o sistema gera
// uma senha provisória; no 1º acesso a pessoa cria a própria senha)
// ---------------------------------------------------------------------------
function AbaUsuarios({ usuarios, perfis, recarregar, setErro }: {
  usuarios: Usuario[]; perfis: Perfil[]; recarregar: () => void; setErro: (s: string) => void;
}) {
  const { usuario: eu } = useAuth();
  const [novo, setNovo] = useState(false);
  const [editar, setEditar] = useState<Usuario | null>(null);
  const [senhaDe, setSenhaDe] = useState<Usuario | null>(null);
  const [filtro, setFiltro] = useState("");
  const [busca, setBusca] = useState("");

  async function atualizar(u: Usuario, dados: Partial<Pick<Usuario, "perfil_id" | "ativo" | "trocar_senha">>) {
    setErro("");
    const { error } = await supabase.from("estoque_usuarios").update(dados).eq("id", u.id);
    if (error) setErro(msgErro(error));
    recarregar();
  }

  async function excluir(u: Usuario) {
    if (!confirm(`Excluir o cadastro de ${nomeDe(u)}?\n\nSe o login foi criado só para o Estoque, ele também é apagado. Se a pessoa usa outros sistemas da empresa, o login dela continua lá.`)) return;
    setErro("");
    const { data, error } = await supabase.from("estoque_usuarios").delete().eq("id", u.id).select("id");
    if (error) setErro(msgErro(error));
    else if (!data?.length) setErro("Este usuário não pode ser excluído (administrador geral ou você mesmo).");
    recarregar();
  }

  const b = busca.toLowerCase();
  const lista = usuarios.filter((u) =>
    (!filtro || u.perfil_id === filtro) &&
    (!b || u.full_name.toLowerCase().includes(b) || u.email.toLowerCase().includes(b)));

  return (
    <>
      <div className="filtros">
        <input placeholder="Buscar nome ou e-mail" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <select value={filtro} onChange={(e) => setFiltro(e.target.value)}>
          <option value="">Todos os perfis</option>
          {perfis.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
        </select>
        <button className="btn primario" style={{ marginLeft: "auto" }} onClick={() => setNovo(true)}><UserPlus size={16} /> Cadastrar usuário</button>
      </div>
      <div className="tabela-wrap cartao">
        <table>
          <thead><tr><th>Nome</th><th>E-mail</th><th>Telefone</th><th>Perfil</th><th>Ativo</th><th>Situação</th><th></th></tr></thead>
          <tbody>
            {lista.map((u) => {
              const souEu = u.id === eu?.id;
              return (
                <tr key={u.id} className={!u.ativo ? "inativo" : ""}>
                  <td><strong>{u.full_name || "-"}</strong>{souEu && <small> (você)</small>}</td>
                  <td>{u.email}</td>
                  <td>{u.phone ?? "-"}</td>
                  <td>
                    <select value={u.perfil_id} disabled={souEu} onChange={(e) => atualizar(u, { perfil_id: e.target.value })}>
                      {perfis.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                    </select>
                  </td>
                  <td><input type="checkbox" checked={u.ativo} disabled={souEu} onChange={(e) => atualizar(u, { ativo: e.target.checked })} /></td>
                  <td>
                    {!u.user_id ? <small>Aguardando 1º acesso</small>
                      : u.trocar_senha ? (
                        <span className="situacao-provisoria">
                          <small className="txt-alerta">Senha provisória</small>
                          <button className="btn-link" title="Liberar: a pessoa continua com a senha atual, sem precisar trocar"
                            onClick={() => atualizar(u, { trocar_senha: false })}>Ativar</button>
                        </span>
                      )
                      : <small>Ativo</small>}
                  </td>
                  <td className="acoes-linha">
                    <button className="btn-icone" title="Editar dados" onClick={() => setEditar(u)}><Pencil size={16} /></button>
                    <button className="btn btn-senha" title="Alterar a senha deste usuário" onClick={() => setSenhaDe(u)}><KeyRound size={15} /> Alterar senha</button>
                    {!souEu && <button className="btn-icone" title="Excluir usuário" onClick={() => excluir(u)}><Trash2 size={16} /></button>}
                  </td>
                </tr>
              );
            })}
            {lista.length === 0 && <tr><td colSpan={7} className="vazio">Nenhum usuário.</td></tr>}
          </tbody>
        </table>
      </div>
      {novo && <NovoUsuarioModal perfis={perfis} aoFechar={() => setNovo(false)} aoSalvar={recarregar} />}
      {editar && <EditarUsuarioModal usuario={editar} aoFechar={() => setEditar(null)} aoSalvar={recarregar} />}
      {senhaDe && <SenhaModal usuario={senhaDe} aoFechar={() => setSenhaDe(null)} aoSalvar={recarregar} />}
    </>
  );
}

/** Mostra a senha provisória para o administrador passar à pessoa */
function SenhaGerada({ email, senha, provisoria = true }: { email: string; senha: string; provisoria?: boolean }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <div className="form">
      <p>Passe estes dados para a pessoa. {provisoria ? "No primeiro acesso ela vai criar uma senha só dela." : "Ela entra com esta senha normalmente."}</p>
      <div className="email-acesso"><small>E-MAIL DE ACESSO</small><strong>{email}</strong></div>
      <div className="senha-gerada">{senha}</div>
      <button type="button" className="btn" onClick={() => navigator.clipboard?.writeText(`E-mail: ${email}\n${provisoria ? "Senha provisória" : "Senha"}: ${senha}`).then(() => setCopiado(true))}>
        {copiado ? "Copiado ✓" : "Copiar e-mail e senha"}
      </button>
    </div>
  );
}

function NovoUsuarioModal({ perfis, aoFechar, aoSalvar }: { perfis: Perfil[]; aoFechar: () => void; aoSalvar: () => void }) {
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [telefone, setTelefone] = useState("");
  const [perfilId, setPerfilId] = useState(perfis.find((p) => p.nome === "Operador")?.id ?? perfis[0]?.id ?? "");
  const [modo, setModo] = useState<"gerar" | "digitar">("gerar");
  const [gerada, setGerada] = useState(() => generatePassword());
  const [digitada, setDigitada] = useState("");
  const [confirma, setConfirma] = useState("");
  const [ativo, setAtivo] = useState(true);
  const [exigirTroca, setExigirTroca] = useState(true);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [resultado, setResultado] = useState<{ status: "criado" | "ja_tinha_conta"; senha: string } | null>(null);
  const perfil = perfis.find((p) => p.id === perfilId);

  function trocarModo(m: "gerar" | "digitar") {
    setModo(m);
    setErro("");
    // senha escolhida pelo administrador normalmente já é a definitiva
    setExigirTroca(m === "gerar");
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    if (!nome.trim()) return setErro("Informe o nome.");
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setErro("Informe um e-mail válido.");
    const senha = modo === "gerar" ? gerada : digitada;
    if (modo === "digitar") {
      if (senha.length < 6) return setErro("A senha deve ter pelo menos 6 caracteres.");
      if (senha !== confirma) return setErro("As senhas não conferem.");
    }
    setSalvando(true);
    const { data, error } = await supabase.rpc("estoque_criar_usuario", {
      p_email: email.trim().toLowerCase(), p_full_name: nome.trim(), p_perfil_id: perfilId, p_password: senha,
    });
    if (error) {
      setSalvando(false);
      return setErro(msgErro(error));
    }
    const status: "criado" | "ja_tinha_conta" = data?.status === "ja_tinha_conta" ? "ja_tinha_conta" : "criado";
    // situação inicial: ativo/inativo, senha provisória ou definitiva, telefone
    if (data?.usuario_id) {
      const ajuste: Record<string, unknown> = { ativo };
      if (status === "criado") ajuste.trocar_senha = exigirTroca;
      if (telefone.trim()) ajuste.phone = telefone.trim();
      const { error: e2 } = await supabase.from("estoque_usuarios").update(ajuste).eq("id", data.usuario_id);
      if (e2) {
        setSalvando(false);
        aoSalvar();
        return setErro(`Usuário criado, mas não foi possível definir a situação: ${msgErro(e2)}. Ajuste na lista.`);
      }
    }
    setSalvando(false);
    setResultado({ status, senha });
    aoSalvar();
  }

  if (resultado) {
    return (
      <Modal titulo="Usuário cadastrado" aoFechar={aoFechar}>
        {resultado.status === "criado" ? (
          <>
            <SenhaGerada email={email.trim().toLowerCase()} senha={resultado.senha} provisoria={exigirTroca} />
            {!ativo && <p className="ajuda txt-alerta">O usuário foi cadastrado como inativo: ele só entra depois de ativado na lista.</p>}
          </>
        ) : (
          <p>Este e-mail já tinha login nos outros sistemas da empresa. O acesso ao Estoque foi liberado e a pessoa entra com a <strong>mesma senha</strong> que já usa.</p>
        )}
        <div className="acoes"><button className="btn primario" onClick={aoFechar}>Concluir</button></div>
      </Modal>
    );
  }

  return (
    <Modal titulo="Cadastrar usuário" aoFechar={aoFechar}>
      <form className="form" onSubmit={salvar} noValidate>
        <label>Nome completo<input value={nome} onChange={(e) => setNome(e.target.value)} required autoFocus /></label>
        <label>E-mail<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label>Telefone<input type="tel" value={telefone} onChange={(e) => setTelefone(e.target.value)} placeholder="opcional" /></label>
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

        <div className="segmentado">
          <button type="button" className={modo === "gerar" ? "ativo" : ""} onClick={() => trocarModo("gerar")}>Gerar senha</button>
          <button type="button" className={modo === "digitar" ? "ativo" : ""} onClick={() => trocarModo("digitar")}>Digitar a senha</button>
        </div>
        {modo === "gerar" ? (
          <label>Senha gerada
            <div className="linha-senha">
              <input value={gerada} readOnly className="senha-mono" />
              <button type="button" className="btn" title="Gerar outra" onClick={() => setGerada(generatePassword())}><RefreshCw size={16} /></button>
            </div>
          </label>
        ) : (
          <>
            <label>Senha<CampoSenha autoComplete="new-password" placeholder="mínimo 6 caracteres" value={digitada} onChange={(e) => { setDigitada(e.target.value); setErro(""); }} /></label>
            <label>Confirmar senha<CampoSenha autoComplete="new-password" value={confirma} onChange={(e) => { setConfirma(e.target.value); setErro(""); }} /></label>
          </>
        )}

        <label className="check">
          <input type="checkbox" checked={exigirTroca} onChange={(e) => setExigirTroca(e.target.checked)} />
          Pedir para a pessoa criar uma senha nova no primeiro acesso
        </label>
        <label className="check">
          <input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />
          Usuário ativo (já pode entrar no sistema)
        </label>
        <p className="ajuda">Se o e-mail já tiver login nos outros sistemas da empresa, a senha dele continua a mesma.</p>
        {erro && <div className="erro">{erro}</div>}
        <div className="acoes">
          <button type="button" className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn primario" disabled={salvando}>{salvando ? "Salvando..." : "Cadastrar"}</button>
        </div>
      </form>
    </Modal>
  );
}

function EditarUsuarioModal({ usuario, aoFechar, aoSalvar }: { usuario: Usuario; aoFechar: () => void; aoSalvar: () => void }) {
  const [nome, setNome] = useState(usuario.full_name);
  const [telefone, setTelefone] = useState(usuario.phone ?? "");
  const [cidade, setCidade] = useState(usuario.city ?? "");
  const [erro, setErro] = useState("");

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    const { error } = await supabase.from("estoque_usuarios")
      .update({ full_name: nome.trim(), phone: telefone.trim() || null, city: cidade.trim() || null }).eq("id", usuario.id);
    if (error) return setErro(msgErro(error));
    aoSalvar();
    aoFechar();
  }

  return (
    <Modal titulo={`Editar ${nomeDe(usuario)}`} aoFechar={aoFechar}>
      <form className="form" onSubmit={salvar}>
        <label>E-mail<input value={usuario.email} disabled /></label>
        <label>Nome completo<input value={nome} onChange={(e) => setNome(e.target.value)} required autoFocus /></label>
        <label>Telefone<input type="tel" value={telefone} onChange={(e) => setTelefone(e.target.value)} /></label>
        <label>Cidade<input value={cidade} onChange={(e) => setCidade(e.target.value)} /></label>
        {erro && <div className="erro">{erro}</div>}
        <div className="acoes">
          <button type="button" className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn primario">Salvar</button>
        </div>
      </form>
    </Modal>
  );
}

/** Alterar a senha de um usuário: gerar uma provisória ou digitar a senha escolhida */
function SenhaModal({ usuario, aoFechar, aoSalvar }: { usuario: Usuario; aoFechar: () => void; aoSalvar: () => void }) {
  const { usuario: eu, refreshProfile } = useAuth();
  const souEu = usuario.id === eu?.id;
  const [modo, setModo] = useState<"gerar" | "digitar">(souEu ? "digitar" : "gerar");
  const [gerada, setGerada] = useState(() => generatePassword());
  const [senha, setSenha] = useState("");
  const [confirma, setConfirma] = useState("");
  const [exigirTroca, setExigirTroca] = useState(!souEu);
  const [feito, setFeito] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  async function salvar(ev: React.FormEvent) {
    ev.preventDefault();
    setErro("");
    const nova = modo === "gerar" ? gerada : senha;
    if (modo === "digitar") {
      if (senha.length < 6) return setErro("A senha deve ter pelo menos 6 caracteres.");
      if (senha !== confirma) return setErro("As senhas não conferem.");
    }
    setSalvando(true);
    const { error } = await supabase.rpc("estoque_definir_senha", {
      p_usuario_id: usuario.id, p_password: nova, p_exigir_troca: souEu ? false : exigirTroca,
    });
    setSalvando(false);
    if (error) {
      return setErro(/estoque_definir_senha/.test(error.message)
        ? "Falta rodar no Supabase a migration 20261204000500_estoque_definir_senha.sql."
        : msgErro(error));
    }
    if (souEu) {
      if (emailComBiometria() === usuario.email) await salvarBiometria(usuario.email, nova).catch(() => {});
      await refreshProfile();
    }
    setFeito(nova);
    aoSalvar();
  }

  if (feito) {
    return (
      <Modal titulo={`Senha alterada - ${nomeDe(usuario)}`} aoFechar={aoFechar}>
        {souEu ? <div className="sucesso">Sua senha foi alterada. Use a senha nova nos próximos acessos.</div>
          : <SenhaGerada email={usuario.email} senha={feito} />}
        {!souEu && (
          <p className="ajuda">{exigirTroca ? "No próximo acesso a pessoa vai criar uma senha só dela." : "A pessoa entra com esta senha normalmente."}</p>
        )}
        <div className="acoes"><button className="btn primario" onClick={aoFechar}>Concluir</button></div>
      </Modal>
    );
  }

  return (
    <Modal titulo={`Alterar senha - ${nomeDe(usuario)}`} aoFechar={aoFechar}>
      <form className="form" onSubmit={salvar} noValidate>
        <div className="segmentado">
          <button type="button" className={modo === "gerar" ? "ativo" : ""} onClick={() => { setModo("gerar"); setErro(""); }}>Gerar senha</button>
          <button type="button" className={modo === "digitar" ? "ativo" : ""} onClick={() => { setModo("digitar"); setErro(""); }}>Digitar a senha</button>
        </div>
        {modo === "gerar" ? (
          <label>Senha gerada
            <div className="linha-senha">
              <input value={gerada} readOnly className="senha-mono" />
              <button type="button" className="btn" title="Gerar outra" onClick={() => setGerada(generatePassword())}><RefreshCw size={16} /></button>
            </div>
          </label>
        ) : (
          <>
            <label>Senha nova<CampoSenha autoComplete="new-password" placeholder="mínimo 6 caracteres" value={senha} onChange={(e) => { setSenha(e.target.value); setErro(""); }} autoFocus /></label>
            <label>Confirmar senha nova<CampoSenha autoComplete="new-password" value={confirma} onChange={(e) => { setConfirma(e.target.value); setErro(""); }} /></label>
          </>
        )}
        {!souEu && (
          <label className="check">
            <input type="checkbox" checked={exigirTroca} onChange={(e) => setExigirTroca(e.target.checked)} />
            Pedir para a pessoa criar uma senha nova no próximo acesso
          </label>
        )}
        <p className="ajuda">Atenção: o login pode ser compartilhado com os outros sistemas da empresa; a nova senha vale para todos.</p>
        {erro && <div className="erro">{erro}</div>}
        <div className="acoes">
          <button type="button" className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn primario" disabled={salvando}>{salvando ? "Salvando..." : "Alterar senha"}</button>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Perfis e permissões (matriz)
// ---------------------------------------------------------------------------
function AbaPerfis({ usuarios, perfis, recarregar, setErro }: {
  usuarios: Usuario[]; perfis: Perfil[]; recarregar: () => void; setErro: (s: string) => void;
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
function AbaQuem({ usuarios }: { usuarios: Usuario[] }) {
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
                {quem.map((u) => <li key={u.id} title={u.email}>{nomeDe(u)} <small>· {u.perfil?.nome}</small></li>)}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
