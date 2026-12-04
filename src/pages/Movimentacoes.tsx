import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useRealtime } from "../lib/realtime";
import { fmtDataHora, NOME_TIPO } from "../lib/format";
import { TipoBadge } from "../components/Badges";
import type { Movimentacao, TipoMov } from "../lib/types";

export function Movimentacoes() {
  const [lista, setLista] = useState<Movimentacao[]>([]);
  const [tipo, setTipo] = useState<"" | TipoMov>("");
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [busca, setBusca] = useState("");

  const carregar = useCallback(async () => {
    let q = supabase.from("estoque_movimentacoes")
      .select("*, material:estoque_materiais(nome,unidade,codigo), projeto:estoque_projetos(nome,codigo)")
      .order("created_at", { ascending: false }).limit(500);
    if (tipo) q = q.eq("tipo", tipo);
    if (de) q = q.gte("created_at", new Date(de + "T00:00:00").toISOString());
    if (ate) q = q.lte("created_at", new Date(ate + "T23:59:59").toISOString());
    const { data } = await q;
    setLista((data as Movimentacao[]) ?? []);
  }, [tipo, de, ate]);

  useEffect(() => { carregar(); }, [carregar]);
  useRealtime(["estoque_movimentacoes"], carregar);

  const b = busca.trim().toLowerCase();
  const filtrada = lista.filter((m) => !b ||
    m.material?.nome.toLowerCase().includes(b) ||
    (m.projeto?.nome ?? "").toLowerCase().includes(b) ||
    (m.usuario_nome ?? "").toLowerCase().includes(b));

  function exportarCsv() {
    const linhas = [["Data", "Tipo", "Material", "Código", "Quantidade", "Projeto", "Estoque após", "Usuário", "Observação"],
      ...filtrada.map((m) => [fmtDataHora(m.created_at), NOME_TIPO[m.tipo], m.material?.nome ?? "", m.material?.codigo ?? "",
        String(m.quantidade), m.projeto?.nome ?? "", String(m.saldo_disponivel_apos ?? ""), m.usuario_nome ?? "", m.observacao ?? ""])];
    const csv = "﻿" + linhas.map((l) => l.map((c) => `"${c.replace(/"/g, '""')}"`).join(";")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `movimentacoes-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  }

  return (
    <div>
      <div className="cabecalho">
        <h1>Movimentações</h1>
        <button className="btn" onClick={exportarCsv}>Exportar CSV</button>
      </div>
      <div className="filtros">
        <input placeholder="Material, projeto ou usuário" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoMov | "")}>
          <option value="">Todos os tipos</option>
          {Object.entries(NOME_TIPO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <label className="inline">De <input type="date" value={de} onChange={(e) => setDe(e.target.value)} /></label>
        <label className="inline">Até <input type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></label>
      </div>
      <div className="tabela-wrap cartao">
        <table>
          <thead><tr><th>Data</th><th>Tipo</th><th>Material</th><th className="num">Qtd</th><th>Projeto</th><th className="num">Estoque após</th><th>Usuário</th><th>Obs.</th></tr></thead>
          <tbody>
            {filtrada.map((m) => (
              <tr key={m.id}>
                <td>{fmtDataHora(m.created_at)}</td>
                <td><TipoBadge tipo={m.tipo} /></td>
                <td><Link to={`/materiais/${m.material_id}`}>{m.material?.nome}</Link></td>
                <td className="num">{m.quantidade}</td>
                <td>{m.projeto_id ? <Link to={`/projetos/${m.projeto_id}`}>{m.projeto?.nome}</Link> : "-"}</td>
                <td className="num">{m.saldo_disponivel_apos ?? "-"}</td>
                <td>{m.usuario_nome ?? "-"}</td>
                <td>{m.observacao ?? ""}</td>
              </tr>
            ))}
            {filtrada.length === 0 && <tr><td colSpan={8} className="vazio">Nenhuma movimentação.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
