import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowDownToLine, ArrowUpFromLine, Pencil, Plus, Trash2, MapPin } from "lucide-react";
import { msgErro, supabase } from "../lib/supabase";
import { useRealtime } from "../lib/realtime";
import { useFotoUrls } from "../lib/fotos";
import { useAuth } from "../auth/AuthProvider";
import { fmtData, fmtDataHora, fmtMoeda } from "../lib/format";
import { StatusBadge, TipoBadge } from "../components/Badges";
import { FotoMaterial } from "../components/FotoMaterial";
import { Modal } from "../components/Modal";
import { MovimentacaoModal } from "../components/MovimentacaoModal";
import { ProjetoFormModal } from "./ProjetoForm";
import type { MaterialVw, Movimentacao, ProjetoItem, ProjetoVw, StatusProjeto, TipoMov } from "../lib/types";
import { linkMapa } from "../lib/enderecos";

interface Linha extends ProjetoItem {
  mat?: MaterialVw;
  pendenteRetorno: number;
  aEnviar: number;
}

export function ProjetoDetalhe() {
  const { id } = useParams();
  const nav = useNavigate();
  const { pode } = useAuth();
  const [p, setP] = useState<ProjetoVw | null>(null);
  const [itens, setItens] = useState<ProjetoItem[]>([]);
  const [mats, setMats] = useState<Record<string, MaterialVw>>({});
  const [movs, setMovs] = useState<Movimentacao[]>([]);
  const [editar, setEditar] = useState(false);
  const [addItem, setAddItem] = useState(false);
  const [mov, setMov] = useState<{ tipo: TipoMov; linha: Linha } | null>(null);
  const [lote, setLote] = useState<"saida" | "retorno" | null>(null);
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => {
    if (!id) return;
    const [a, b, c] = await Promise.all([
      supabase.from("estoque_vw_projetos").select("*").eq("id", id).single(),
      supabase.from("estoque_projeto_itens").select("*").eq("projeto_id", id).order("created_at"),
      supabase.from("estoque_movimentacoes").select("*, material:estoque_materiais(nome,unidade,codigo)")
        .eq("projeto_id", id).order("created_at", { ascending: false }).limit(200),
    ]);
    setP(a.data as ProjetoVw);
    const its = (b.data as ProjetoItem[]) ?? [];
    setItens(its);
    setMovs((c.data as Movimentacao[]) ?? []);
    if (its.length) {
      const { data } = await supabase.from("estoque_vw_materiais").select("*").in("id", its.map((i) => i.material_id));
      setMats(Object.fromEntries(((data as MaterialVw[]) ?? []).map((m) => [m.id, m])));
    }
  }, [id]);

  useEffect(() => { carregar(); }, [carregar]);
  // Atualiza sozinho quando qualquer usuário movimenta material
  useRealtime(["estoque_projeto_itens", "estoque_materiais", "estoque_projetos", "estoque_movimentacoes"], carregar);

  const linhas: Linha[] = useMemo(() => itens.map((i) => ({
    ...i,
    mat: mats[i.material_id],
    pendenteRetorno: i.quantidade_enviada - i.quantidade_devolvida - i.quantidade_perdida,
    aEnviar: i.quantidade_solicitada - i.quantidade_enviada,
  })), [itens, mats]);

  const urls = useFotoUrls(linhas.map((l) => l.mat?.foto_principal));

  if (!p) return <p>Carregando...</p>;

  const aberto = p.status === "planejamento" || p.status === "em_andamento";
  const podeMov = pode("movimentar");
  const podeEditar = pode("projetos:editar");

  async function mudarStatus(status: StatusProjeto) {
    if (!confirm(`Alterar status do projeto para "${status}"?`)) return;
    setErro("");
    const { error } = await supabase.from("estoque_projetos").update({ status }).eq("id", p!.id);
    if (error) setErro(msgErro(error));
    carregar();
  }

  async function alterarSolicitada(linha: Linha, valor: string) {
    const n = parseInt(valor, 10);
    if (!n || n === linha.quantidade_solicitada) return;
    setErro("");
    const { error } = await supabase.from("estoque_projeto_itens").update({ quantidade_solicitada: n }).eq("id", linha.id);
    if (error) setErro(n < linha.quantidade_enviada ? `Não é possível solicitar menos do que já foi enviado (${linha.quantidade_enviada}).` : msgErro(error));
    carregar();
  }

  async function removerItem(linha: Linha) {
    if (!confirm(`Remover "${linha.mat?.nome}" da demanda?`)) return;
    const { error } = await supabase.from("estoque_projeto_itens").delete().eq("id", linha.id);
    if (error) setErro(msgErro(error));
    carregar();
  }

  async function excluirProjeto() {
    if (!confirm("Excluir este projeto? Só é possível se não houver movimentações.")) return;
    const { error } = await supabase.from("estoque_projetos").delete().eq("id", p!.id);
    if (error) return setErro("Não foi possível excluir: o projeto já possui movimentações. Use Cancelar.");
    nav("/projetos");
  }

  return (
    <div>
      <div className="cabecalho">
        <div>
          <h1>{p.nome} <StatusBadge status={p.status} /></h1>
          <p className="ajuda">
            {p.codigo && <>{p.codigo} · </>}{p.endereco_nome ?? p.local ?? "Local não informado"} · Evento: {fmtData(p.data_evento)} ·
            Saída: {fmtData(p.data_saida)} · Retorno previsto: {fmtData(p.data_retorno_prevista)} · Responsável: {p.responsavel_nome ?? "-"}
          </p>
          {p.endereco_texto && (
            <p className="endereco-linha">
              <MapPin size={14} /> {p.endereco_texto}
              {linkMapa(p.endereco_texto) && <a href={linkMapa(p.endereco_texto)!} target="_blank" rel="noreferrer">Abrir no mapa</a>}
            </p>
          )}
        </div>
        {podeEditar && (
          <div className="acoes">
            <button className="btn" onClick={() => setEditar(true)}><Pencil size={16} /> Editar</button>
            {p.status === "em_andamento" && <button className="btn primario" onClick={() => mudarStatus("finalizado")}>Finalizar</button>}
            {aberto && <button className="btn" onClick={() => mudarStatus("cancelado")}>Cancelar projeto</button>}
            {!aberto && <button className="btn" onClick={() => mudarStatus("em_andamento")}>Reabrir</button>}
            {pode("projetos:excluir") && p.total_enviado === 0 && <button className="btn perigo" onClick={excluirProjeto}><Trash2 size={16} /></button>}
          </div>
        )}
      </div>
      {p.descricao && <p>{p.descricao}</p>}

      <div className="cards">
        <div className="card-num"><span>Solicitado</span><strong>{p.total_solicitado}</strong></div>
        <div className="card-num"><span>Falta enviar</span><strong>{p.total_a_enviar}</strong></div>
        <div className="card-num"><span>Enviado</span><strong>{p.total_enviado}</strong></div>
        <div className="card-num"><span>Devolvido</span><strong>{p.total_devolvido}</strong></div>
        <div className="card-num alerta"><span>Pendente de retorno</span><strong>{p.total_pendente_retorno}</strong></div>
        <div className="card-num"><span>Perdido</span><strong>{p.total_perdido}</strong></div>
      </div>

      {(pode("relatorios:ver") || podeEditar) && (
        <div className="cards">
          <div className="card-num destaque">
            <span>Valor do projeto</span>
            <strong>{p.valor_contratado == null ? "-" : fmtMoeda(Number(p.valor_contratado))}</strong>
            <small>{p.valor_contratado == null ? "informe em Editar" : "receita (aluguel cobrado)"}</small>
          </div>
          <div className="card-num alerta"><span>Perdas no projeto</span><strong>{fmtMoeda(Number(p.valor_perdido))}</strong><small>{p.total_perdido} un perdidas</small></div>
          <div className={`card-num ${Number(p.resultado) < 0 ? "alerta" : ""}`}>
            <span>Resultado</span>
            <strong>{fmtMoeda(Number(p.resultado))}</strong>
            <small>{p.valor_contratado ? `margem ${Math.round((Number(p.resultado) / Number(p.valor_contratado)) * 100)}%` : "valor − perdas"}</small>
          </div>
          <div className="card-num"><span>Material enviado</span><strong>{fmtMoeda(Number(p.valor_enviado))}</strong><small>valor de reposição</small></div>
        </div>
      )}

      {erro && <div className="erro">{erro}</div>}

      <section className="cartao">
        <div className="cabecalho">
          <h2>Demanda de materiais</h2>
          <div className="acoes">
            {podeMov && aberto && p.total_a_enviar > 0 && (
              <button className="btn tipo-btn-saida" onClick={() => setLote("saida")}><ArrowUpFromLine size={16} /> Enviar tudo</button>
            )}
            {podeMov && p.total_pendente_retorno > 0 && (
              <button className="btn tipo-btn-retorno" onClick={() => setLote("retorno")}><ArrowDownToLine size={16} /> Retornar tudo</button>
            )}
            {podeEditar && aberto && <button className="btn primario" onClick={() => setAddItem(true)}><Plus size={16} /> Adicionar material</button>}
          </div>
        </div>
        <div className="tabela-wrap">
          <table>
            <thead>
              <tr>
                <th></th><th>Material</th>
                <th className="num">Solicitado</th><th className="num">Enviado</th><th className="num">Falta enviar</th>
                <th className="num">Devolvido</th><th className="num">Perdido</th><th className="num">Pendente retorno</th>
                <th className="num">No estoque</th><th></th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.id}>
                  <td><FotoMaterial url={l.mat?.foto_principal ? urls[l.mat.foto_principal] : undefined} tamanho={38} /></td>
                  <td><Link to={`/materiais/${l.material_id}`}><strong>{l.mat?.nome ?? "..."}</strong></Link><small className="bloco">{l.mat?.unidade}</small></td>
                  <td className="num">
                    {podeEditar && aberto ? (
                      <input className="input-num" type="number" min={Math.max(1, l.quantidade_enviada)} defaultValue={l.quantidade_solicitada}
                        key={l.quantidade_solicitada} onBlur={(e) => alterarSolicitada(l, e.target.value)} />
                    ) : l.quantidade_solicitada}
                  </td>
                  <td className="num">{l.quantidade_enviada}</td>
                  <td className="num">{l.aEnviar}</td>
                  <td className="num">{l.quantidade_devolvida}</td>
                  <td className="num">{l.quantidade_perdida}</td>
                  <td className={`num ${l.pendenteRetorno > 0 ? "txt-alerta" : ""}`}><strong>{l.pendenteRetorno}</strong></td>
                  <td className={`num ${l.mat && l.mat.quantidade_disponivel < l.aEnviar ? "txt-alerta" : ""}`}>{l.mat?.quantidade_disponivel ?? "-"}</td>
                  <td className="acoes-linha">
                    {podeMov && aberto && l.aEnviar > 0 && (
                      <button className="btn pequeno tipo-btn-saida" onClick={() => setMov({ tipo: "saida", linha: l })}>Saída</button>
                    )}
                    {podeMov && l.pendenteRetorno > 0 && (
                      <>
                        <button className="btn pequeno tipo-btn-retorno" onClick={() => setMov({ tipo: "retorno", linha: l })}>Retorno</button>
                        <button className="btn pequeno" onClick={() => setMov({ tipo: "perda", linha: l })}>Perda</button>
                      </>
                    )}
                    {podeEditar && l.quantidade_enviada === 0 && (
                      <button className="btn-icone" title="Remover da demanda" onClick={() => removerItem(l)}><Trash2 size={16} /></button>
                    )}
                  </td>
                </tr>
              ))}
              {linhas.length === 0 && <tr><td colSpan={10} className="vazio">Nenhum material na demanda. Adicione os materiais necessários para esta corrida.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="cartao">
        <h2>Movimentações do projeto</h2>
        <div className="tabela-wrap">
          <table>
            <thead><tr><th>Data</th><th>Tipo</th><th>Material</th><th className="num">Qtd</th><th>Usuário</th><th>Obs.</th></tr></thead>
            <tbody>
              {movs.map((m) => (
                <tr key={m.id}>
                  <td>{fmtDataHora(m.created_at)}</td>
                  <td><TipoBadge tipo={m.tipo} /></td>
                  <td>{m.material?.nome}</td>
                  <td className="num">{m.quantidade}</td>
                  <td>{m.usuario_nome ?? "-"}</td>
                  <td>{m.observacao ?? ""}</td>
                </tr>
              ))}
              {movs.length === 0 && <tr><td colSpan={6} className="vazio">Nenhuma movimentação ainda.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {editar && <ProjetoFormModal projeto={p} aoFechar={() => setEditar(false)} aoSalvar={() => carregar()} />}
      {addItem && <AdicionarItemModal projetoId={p.id} jaNaDemanda={itens.map((i) => i.material_id)} aoFechar={() => setAddItem(false)} aoSalvar={carregar} />}
      {mov && (
        <MovimentacaoModal
          tipo={mov.tipo}
          materialId={mov.linha.material_id}
          materialNome={mov.linha.mat?.nome ?? ""}
          unidade={mov.linha.mat?.unidade ?? "un"}
          projetoId={p.id}
          maximo={mov.tipo === "saida" ? Math.min(mov.linha.aEnviar, mov.linha.mat?.quantidade_disponivel ?? 0) : mov.linha.pendenteRetorno}
          aoFechar={() => setMov(null)}
          aoConcluir={carregar}
        />
      )}
      {lote && <LoteModal tipo={lote} projetoId={p.id} linhas={linhas} aoFechar={() => setLote(null)} aoConcluir={carregar} />}
    </div>
  );
}

function AdicionarItemModal({ projetoId, jaNaDemanda, aoFechar, aoSalvar }: {
  projetoId: string;
  jaNaDemanda: string[];
  aoFechar: () => void;
  aoSalvar: () => void;
}) {
  const [materiais, setMateriais] = useState<MaterialVw[]>([]);
  const [busca, setBusca] = useState("");
  const [sel, setSel] = useState<MaterialVw | null>(null);
  const [qtd, setQtd] = useState("1");
  const [erro, setErro] = useState("");

  useEffect(() => {
    supabase.from("estoque_vw_materiais").select("*").eq("ativo", true).order("nome").then(({ data }) =>
      setMateriais(((data as MaterialVw[]) ?? []).filter((m) => !jaNaDemanda.includes(m.id))));
  }, [jaNaDemanda]);

  const filtrados = materiais.filter((m) => {
    const b = busca.toLowerCase();
    return !b || m.nome.toLowerCase().includes(b) || (m.codigo ?? "").toLowerCase().includes(b);
  }).slice(0, 50);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!sel) return setErro("Selecione um material");
    const n = parseInt(qtd, 10);
    if (!n || n < 1) return setErro("Quantidade inválida");
    const { error } = await supabase.from("estoque_projeto_itens").insert({ projeto_id: projetoId, material_id: sel.id, quantidade_solicitada: n });
    if (error) return setErro(msgErro(error));
    aoSalvar();
    setSel(null);
    setQtd("1");
    setBusca("");
    setMateriais((ms) => ms.filter((m) => m.id !== sel.id));
  }

  const n = parseInt(qtd, 10) || 0;

  return (
    <Modal titulo="Adicionar material à demanda" aoFechar={aoFechar} largura={600}>
      <form className="form" onSubmit={salvar}>
        <input placeholder="Buscar material..." value={busca} onChange={(e) => setBusca(e.target.value)} autoFocus />
        <div className="lista-selecao">
          {filtrados.map((m) => (
            <button type="button" key={m.id} className={sel?.id === m.id ? "selecionado" : ""} onClick={() => setSel(m)}>
              <span>{m.nome} <small>{m.codigo ?? ""}</small></span>
              <small>Livre: <b className={m.quantidade_livre <= 0 ? "txt-alerta" : ""}>{m.quantidade_livre}</b> / estoque {m.quantidade_disponivel} {m.unidade}</small>
            </button>
          ))}
          {filtrados.length === 0 && <p className="vazio">Nenhum material.</p>}
        </div>
        {sel && (
          <>
            <label>Quantidade de "{sel.nome}" ({sel.unidade})
              <input type="number" min={1} value={qtd} onChange={(e) => setQtd(e.target.value)} />
            </label>
            <p className={n > sel.quantidade_livre ? "erro" : "ajuda"}>
              Livre para novos projetos: {sel.quantidade_livre} · Após esta reserva ficará: <b>{sel.quantidade_livre - n}</b>
              {n > sel.quantidade_livre && " - atenção: quantidade maior que a disponível (pode faltar material)."}
            </p>
          </>
        )}
        {erro && <div className="erro">{erro}</div>}
        <div className="acoes">
          <button type="button" className="btn" onClick={aoFechar}>Fechar</button>
          <button className="btn primario" disabled={!sel}>Adicionar</button>
        </div>
      </form>
    </Modal>
  );
}

function LoteModal({ tipo, projetoId, linhas, aoFechar, aoConcluir }: {
  tipo: "saida" | "retorno";
  projetoId: string;
  linhas: Linha[];
  aoFechar: () => void;
  aoConcluir: () => void;
}) {
  const candidatas = linhas
    .map((l) => ({ l, max: tipo === "saida" ? Math.min(l.aEnviar, l.mat?.quantidade_disponivel ?? 0) : l.pendenteRetorno }))
    .filter((x) => (tipo === "saida" ? x.l.aEnviar : x.l.pendenteRetorno) > 0);
  const [qtds, setQtds] = useState<Record<string, string>>(Object.fromEntries(candidatas.map((x) => [x.l.material_id, String(x.max)])));
  const [obs, setObs] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  async function salvar() {
    setSalvando(true);
    setErro("");
    const itens = Object.entries(qtds).map(([material_id, q]) => ({ material_id, quantidade: parseInt(q, 10) || 0 })).filter((i) => i.quantidade > 0);
    const { error } = await supabase.rpc("estoque_registrar_movimentacoes_lote", {
      p_tipo: tipo, p_projeto_id: projetoId, p_itens: itens, p_observacao: obs || null,
    });
    setSalvando(false);
    if (error) return setErro(msgErro(error));
    aoConcluir();
    aoFechar();
  }

  return (
    <Modal titulo={tipo === "saida" ? "Saída em lote para o projeto" : "Retorno em lote do projeto"} aoFechar={aoFechar} largura={640}>
      <div className="form">
        <table>
          <thead><tr><th>Material</th><th className="num">{tipo === "saida" ? "Falta enviar" : "Pendente"}</th>{tipo === "saida" && <th className="num">No estoque</th>}<th className="num">Quantidade</th></tr></thead>
          <tbody>
            {candidatas.map(({ l, max }) => (
              <tr key={l.id}>
                <td>{l.mat?.nome}</td>
                <td className="num">{tipo === "saida" ? l.aEnviar : l.pendenteRetorno}</td>
                {tipo === "saida" && <td className={`num ${(l.mat?.quantidade_disponivel ?? 0) < l.aEnviar ? "txt-alerta" : ""}`}>{l.mat?.quantidade_disponivel}</td>}
                <td className="num">
                  <input className="input-num" type="number" min={0} max={max} value={qtds[l.material_id] ?? ""}
                    onChange={(e) => setQtds({ ...qtds, [l.material_id]: e.target.value })} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <label>Observação<textarea rows={2} value={obs} onChange={(e) => setObs(e.target.value)} /></label>
        {erro && <div className="erro">{erro}</div>}
        <div className="acoes">
          <button className="btn" onClick={aoFechar}>Cancelar</button>
          <button className={`btn primario tipo-btn-${tipo}`} disabled={salvando} onClick={salvar}>{salvando ? "Registrando..." : "Confirmar"}</button>
        </div>
      </div>
    </Modal>
  );
}
