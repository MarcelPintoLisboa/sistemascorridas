import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Plus } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useRealtime } from "../lib/realtime";
import { useAuth } from "../auth/AuthProvider";
import { fmtData, fmtMoeda } from "../lib/format";
import { StatusBadge } from "../components/Badges";
import { ProjetoFormModal } from "./ProjetoForm";
import type { ProjetoVw, StatusProjeto } from "../lib/types";

export function Projetos() {
  const { pode } = useAuth();
  const nav = useNavigate();
  const [lista, setLista] = useState<ProjetoVw[]>([]);
  const [filtro, setFiltro] = useState<"ativos" | StatusProjeto | "todos">("ativos");
  const [novo, setNovo] = useState(false);
  const verValores = pode("relatorios:ver") || pode("projetos:editar");

  const carregar = useCallback(async () => {
    let q = supabase.from("estoque_vw_projetos").select("*").order("data_evento", { ascending: false, nullsFirst: true });
    if (filtro === "ativos") q = q.in("status", ["planejamento", "em_andamento"]);
    else if (filtro !== "todos") q = q.eq("status", filtro);
    const { data } = await q;
    setLista((data as ProjetoVw[]) ?? []);
  }, [filtro]);

  useEffect(() => { carregar(); }, [carregar]);
  useRealtime(["estoque_projetos", "estoque_projeto_itens"], carregar);

  return (
    <div>
      <div className="cabecalho">
        <h1>Projetos (corridas)</h1>
        {pode("projetos:editar") && <button className="btn primario" onClick={() => setNovo(true)}><Plus size={18} /> Novo projeto</button>}
      </div>
      <div className="filtros">
        <select value={filtro} onChange={(e) => setFiltro(e.target.value as typeof filtro)}>
          <option value="ativos">Ativos</option>
          <option value="planejamento">Planejamento</option>
          <option value="em_andamento">Em andamento</option>
          <option value="finalizado">Finalizados</option>
          <option value="cancelado">Cancelados</option>
          <option value="todos">Todos</option>
        </select>
      </div>
      <div className="tabela-wrap cartao">
        <table>
          <thead><tr><th>Projeto</th><th>Data do evento</th><th>Local</th><th>Responsável</th><th>Status</th>{verValores && <th className="num">Valor</th>}<th className="num">Itens</th><th className="num">A enviar</th><th className="num">A retornar</th></tr></thead>
          <tbody>
            {lista.map((p) => (
              <tr key={p.id} className="clicavel" onClick={() => nav(`/projetos/${p.id}`)}>
                <td><Link to={`/projetos/${p.id}`}><strong>{p.nome}</strong></Link><small className="bloco">{p.codigo ?? ""}</small></td>
                <td>{fmtData(p.data_evento)}</td>
                <td>{p.endereco_nome ?? p.local ?? "-"}{p.endereco_cidade && <small className="bloco">{p.endereco_cidade}{p.endereco_uf ? ` - ${p.endereco_uf}` : ""}</small>}</td>
                <td>{p.responsavel_nome ?? "-"}</td>
                <td><StatusBadge status={p.status} /></td>
                {verValores && <td className="num">{fmtMoeda(p.valor_contratado == null ? null : Number(p.valor_contratado))}</td>}
                <td className="num">{p.total_itens}</td>
                <td className="num">{p.total_a_enviar}</td>
                <td className={`num ${p.total_pendente_retorno > 0 ? "txt-alerta" : ""}`}>{p.total_pendente_retorno}</td>
              </tr>
            ))}
            {lista.length === 0 && <tr><td colSpan={verValores ? 9 : 8} className="vazio">Nenhum projeto.</td></tr>}
          </tbody>
        </table>
      </div>
      {novo && <ProjetoFormModal aoFechar={() => setNovo(false)} aoSalvar={(id) => nav(`/projetos/${id}`)} />}
    </div>
  );
}
