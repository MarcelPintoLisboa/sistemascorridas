import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../auth/AuthProvider";
import { useRealtime } from "../lib/realtime";
import { fmtData, fmtDataHora, fmtMoeda, fmtNum } from "../lib/format";
import { StatusBadge, TipoBadge } from "../components/Badges";
import type { MaterialVw, Movimentacao, ProjetoVw } from "../lib/types";

export function Dashboard() {
  const { pode } = useAuth();
  const [materiais, setMateriais] = useState<MaterialVw[]>([]);
  const [projetos, setProjetos] = useState<ProjetoVw[]>([]);
  const [movs, setMovs] = useState<Movimentacao[]>([]);

  const carregar = useCallback(async () => {
    const [m, p, mv] = await Promise.all([
      supabase.from("estoque_vw_materiais").select("*").eq("ativo", true),
      supabase.from("estoque_vw_projetos").select("*").in("status", ["planejamento", "em_andamento"]).order("data_evento"),
      supabase.from("estoque_movimentacoes")
        .select("*, material:estoque_materiais(nome,unidade,codigo), projeto:estoque_projetos(nome,codigo)")
        .order("created_at", { ascending: false }).limit(10),
    ]);
    setMateriais((m.data as MaterialVw[]) ?? []);
    setProjetos((p.data as ProjetoVw[]) ?? []);
    setMovs((mv.data as Movimentacao[]) ?? []);
  }, []);

  useEffect(() => { carregar(); }, [carregar]);
  useRealtime(["estoque_materiais", "estoque_projeto_itens", "estoque_movimentacoes", "estoque_projetos"], carregar);

  const emUso = materiais.reduce((s, m) => s + m.quantidade_em_uso, 0);
  const baixo = materiais.filter((m) => m.quantidade_disponivel <= m.estoque_minimo && m.estoque_minimo > 0);
  const pendentes = projetos.reduce((s, p) => s + p.total_pendente_retorno, 0);

  return (
    <div>
      <h1>Painel</h1>
      <div className="cards">
        {pode("relatorios:ver") && <Link to="/relatorios" className="card-num destaque"><span>Valor do estoque</span><strong>{fmtMoeda(materiais.reduce((s, m) => s + Number(m.valor_total), 0))}</strong><small>ver relatórios →</small></Link>}
        <div className="card-num"><span>Materiais cadastrados</span><strong>{fmtNum(materiais.length)}</strong></div>
        <div className="card-num"><span>Projetos ativos</span><strong>{fmtNum(projetos.length)}</strong></div>
        <div className="card-num"><span>Unidades em uso (fora)</span><strong>{fmtNum(emUso)}</strong></div>
        <div className="card-num alerta"><span>Pendentes de retorno</span><strong>{fmtNum(pendentes)}</strong></div>
      </div>

      <div className="grade-2">
        <section className="cartao">
          <h2>Projetos ativos</h2>
          {projetos.length === 0 && <p className="vazio">Nenhum projeto ativo.</p>}
          <ul className="lista">
            {projetos.map((p) => (
              <li key={p.id}>
                <Link to={`/projetos/${p.id}`}>
                  <div><strong>{p.nome}</strong><small>{fmtData(p.data_evento)} · {p.endereco_nome ?? p.local ?? "-"}</small></div>
                  <div className="dir">
                    <StatusBadge status={p.status} />
                    <small>{p.total_a_enviar} a enviar · {p.total_pendente_retorno} a retornar</small>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className="cartao">
          <h2>Estoque baixo</h2>
          {baixo.length === 0 && <p className="vazio">Nenhum material abaixo do mínimo.</p>}
          <ul className="lista">
            {baixo.map((m) => (
              <li key={m.id}>
                <Link to={`/materiais/${m.id}`}>
                  <div><strong>{m.nome}</strong><small>Mínimo: {m.estoque_minimo} {m.unidade}</small></div>
                  <div className="dir"><strong className="txt-alerta">{m.quantidade_disponivel} {m.unidade}</strong></div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="cartao">
        <h2>Últimas movimentações</h2>
        <div className="tabela-wrap">
          <table>
            <thead><tr><th>Data</th><th>Tipo</th><th>Material</th><th>Qtd</th><th>Projeto</th><th>Usuário</th></tr></thead>
            <tbody>
              {movs.map((m) => (
                <tr key={m.id}>
                  <td>{fmtDataHora(m.created_at)}</td>
                  <td><TipoBadge tipo={m.tipo} /></td>
                  <td>{m.material?.nome}</td>
                  <td>{m.quantidade}</td>
                  <td>{m.projeto?.nome ?? "-"}</td>
                  <td>{m.usuario_nome ?? "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
