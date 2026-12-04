import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Pencil, MapPin } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useRealtime } from "../lib/realtime";
import { useFotoUrls } from "../lib/fotos";
import { useAuth } from "../auth/AuthProvider";
import { fmtDataHora, fmtMoeda } from "../lib/format";
import { StatusBadge, TipoBadge } from "../components/Badges";
import { MovimentacaoModal } from "../components/MovimentacaoModal";
import type { Foto, MaterialVw, Movimentacao, ProjetoItem, StatusProjeto, TipoMov } from "../lib/types";
import { linkMapa } from "../lib/enderecos";

type ItemComProjeto = ProjetoItem & { projeto: { id: string; nome: string; status: StatusProjeto } | null };

export function MaterialDetalhe() {
  const { id } = useParams();
  const { pode } = useAuth();
  const [m, setM] = useState<MaterialVw | null>(null);
  const [fotos, setFotos] = useState<Foto[]>([]);
  const [fotoAtiva, setFotoAtiva] = useState(0);
  const [itens, setItens] = useState<ItemComProjeto[]>([]);
  const [movs, setMovs] = useState<Movimentacao[]>([]);
  const [modal, setModal] = useState<TipoMov | null>(null);

  const carregar = useCallback(async () => {
    if (!id) return;
    const [a, b, c, d] = await Promise.all([
      supabase.from("estoque_vw_materiais").select("*").eq("id", id).single(),
      supabase.from("estoque_material_fotos").select("*").eq("material_id", id).order("principal", { ascending: false }).order("ordem"),
      supabase.from("estoque_projeto_itens").select("*, projeto:estoque_projetos(id,nome,status)").eq("material_id", id),
      supabase.from("estoque_movimentacoes").select("*, projeto:estoque_projetos(nome,codigo)").eq("material_id", id)
        .order("created_at", { ascending: false }).limit(100),
    ]);
    setM(a.data as MaterialVw);
    setFotos((b.data as Foto[]) ?? []);
    setItens(((c.data as ItemComProjeto[]) ?? []).filter((i) =>
      i.quantidade_enviada - i.quantidade_devolvida - i.quantidade_perdida > 0 ||
      (i.projeto && ["planejamento", "em_andamento"].includes(i.projeto.status))));
    setMovs((d.data as Movimentacao[]) ?? []);
  }, [id]);

  useEffect(() => { carregar(); }, [carregar]);
  useRealtime(["estoque_materiais", "estoque_projeto_itens", "estoque_movimentacoes"], carregar);
  const urls = useFotoUrls(fotos.map((f) => f.caminho));

  if (!m) return <p>Carregando...</p>;
  const fotoUrl = fotos[fotoAtiva] ? urls[fotos[fotoAtiva].caminho] : undefined;

  return (
    <div>
      <div className="cabecalho">
        <div>
          <h1>{m.nome} {!m.ativo && <span className="badge">Inativo</span>}</h1>
          <p className="ajuda">{m.codigo ?? "Sem código"} · {m.categoria_nome ?? "Sem categoria"} · {m.endereco_nome ?? "Sem depósito"}{m.localizacao ? ` (${m.localizacao})` : ""}</p>
          {m.endereco_texto && (
            <p className="endereco-linha">
              <MapPin size={14} /> {m.endereco_texto}
              {linkMapa(m.endereco_texto) && <a href={linkMapa(m.endereco_texto)!} target="_blank" rel="noreferrer">Abrir no mapa</a>}
            </p>
          )}
        </div>
        {pode("materiais:editar") && <Link to={`/materiais/${m.id}/editar`} className="btn"><Pencil size={16} /> Editar</Link>}
      </div>

      <div className="grade-material">
        <section className="cartao galeria">
          {fotoUrl ? <img className="foto-grande" src={fotoUrl} alt={m.nome} /> : <div className="foto-grande vazia">Sem foto</div>}
          {fotos.length > 1 && (
            <div className="miniaturas">
              {fotos.map((f, i) => (
                <img key={f.id} src={urls[f.caminho]} className={i === fotoAtiva ? "ativa" : ""} onClick={() => setFotoAtiva(i)} alt="" />
              ))}
            </div>
          )}
        </section>

        <section className="cartao">
          <div className="saldos">
            <div><span>Total da empresa</span><strong>{m.quantidade_total}</strong></div>
            <div className="destaque"><span>No estoque</span><strong>{m.quantidade_disponivel}</strong></div>
            <div><span>Em uso (projetos)</span><strong>{m.quantidade_em_uso}</strong></div>
            <div><span>Reservado</span><strong>{m.quantidade_reservada}</strong></div>
            <div><span>Livre p/ novos projetos</span><strong className={m.quantidade_livre < 0 ? "txt-alerta" : ""}>{m.quantidade_livre}</strong></div>
            <div><span>Mínimo</span><strong>{m.estoque_minimo}</strong></div>
          </div>
          <div className="saldos valores">
            <div><span>Preço unitário</span><strong>{m.valor_unitario == null ? "-" : fmtMoeda(m.valor_unitario)}</strong></div>
            <div><span>Valor total</span><strong>{fmtMoeda(Number(m.valor_total))}</strong></div>
            <div><span>Valor em uso</span><strong>{fmtMoeda(Number(m.valor_em_uso))}</strong></div>
          </div>
          <p className="ajuda">Unidade: {m.unidade}{m.valor_unitario == null && " · cadastre o preço para entrar nos relatórios financeiros"}</p>
          {m.descricao && <p>{m.descricao}</p>}
          {pode("estoque:ajustar") && (
            <div className="acoes esquerda">
              <button className="btn tipo-btn-entrada" onClick={() => setModal("entrada")}>+ Entrada</button>
              <button className="btn" onClick={() => setModal("baixa")}>Baixa</button>
              <button className="btn" onClick={() => setModal("ajuste")}>Ajuste</button>
            </div>
          )}
        </section>
      </div>

      <section className="cartao">
        <h2>Onde está / reservas</h2>
        {itens.length === 0 ? <p className="vazio">Este material não está em nenhum projeto ativo.</p> : (
          <div className="tabela-wrap">
            <table>
              <thead><tr><th>Projeto</th><th>Status</th><th className="num">Solicitado</th><th className="num">Enviado</th><th className="num">Devolvido</th><th className="num">Perdido</th><th className="num">Fora (pendente)</th></tr></thead>
              <tbody>
                {itens.map((i) => (
                  <tr key={i.id}>
                    <td><Link to={`/projetos/${i.projeto_id}`}>{i.projeto?.nome}</Link></td>
                    <td>{i.projeto && <StatusBadge status={i.projeto.status} />}</td>
                    <td className="num">{i.quantidade_solicitada}</td>
                    <td className="num">{i.quantidade_enviada}</td>
                    <td className="num">{i.quantidade_devolvida}</td>
                    <td className="num">{i.quantidade_perdida}</td>
                    <td className="num"><strong>{i.quantidade_enviada - i.quantidade_devolvida - i.quantidade_perdida}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="cartao">
        <h2>Histórico de movimentações</h2>
        <div className="tabela-wrap">
          <table>
            <thead><tr><th>Data</th><th>Tipo</th><th className="num">Qtd</th><th>Projeto</th><th className="num">Estoque após</th><th>Usuário</th><th>Obs.</th></tr></thead>
            <tbody>
              {movs.map((mv) => (
                <tr key={mv.id}>
                  <td>{fmtDataHora(mv.created_at)}</td>
                  <td><TipoBadge tipo={mv.tipo} /></td>
                  <td className="num">{mv.quantidade}</td>
                  <td>{mv.projeto?.nome ?? "-"}</td>
                  <td className="num">{mv.saldo_disponivel_apos ?? "-"}</td>
                  <td>{mv.usuario_nome ?? "-"}</td>
                  <td>{mv.observacao ?? ""}</td>
                </tr>
              ))}
              {movs.length === 0 && <tr><td colSpan={7} className="vazio">Nenhuma movimentação.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {modal && (
        <MovimentacaoModal tipo={modal} materialId={m.id} materialNome={m.nome} unidade={m.unidade}
          maximo={modal === "baixa" ? m.quantidade_disponivel : undefined}
          aoFechar={() => setModal(null)} aoConcluir={carregar} />
      )}
    </div>
  );
}
