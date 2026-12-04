import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { fmtDataHora } from "../lib/format";
import type { LogAuditoria } from "../lib/types";

const TABELAS: Record<string, string> = {
  auth: "Acesso / usuários",
  estoque_materiais: "Materiais",
  estoque_material_fotos: "Fotos",
  estoque_projetos: "Projetos",
  estoque_projeto_itens: "Demanda dos projetos",
  estoque_controle_acesso: "Controle de acesso (usuários)",
  estoque_perfis: "Perfis de acesso",
  assistente: "Assistente IA",
  estoque_categorias: "Categorias",
};

function diferencas(log: LogAuditoria): string {
  if (log.operacao === "UPDATE" && log.dados_antigos && log.dados_novos) {
    const mud = Object.keys(log.dados_novos)
      .filter((k) => k !== "updated_at" && JSON.stringify(log.dados_novos![k]) !== JSON.stringify(log.dados_antigos![k]))
      .map((k) => `${k}: ${JSON.stringify(log.dados_antigos![k])} → ${JSON.stringify(log.dados_novos![k])}`);
    return mud.join("; ") || "(sem alterações relevantes)";
  }
  const d = log.dados_novos ?? log.dados_antigos;
  if (!d) return "";
  return String(d.nome ?? d.email ?? d.caminho ?? log.registro_id ?? "");
}

export function Logs() {
  const [lista, setLista] = useState<LogAuditoria[]>([]);
  const [tabela, setTabela] = useState("");
  const [busca, setBusca] = useState("");

  const carregar = useCallback(async () => {
    let q = supabase.from("estoque_logs").select("*").order("created_at", { ascending: false }).limit(500);
    if (tabela) q = q.eq("tabela", tabela);
    const { data } = await q;
    setLista((data as LogAuditoria[]) ?? []);
  }, [tabela]);

  useEffect(() => { carregar(); }, [carregar]);

  const b = busca.toLowerCase();
  const filtrada = lista.filter((l) => !b || (l.usuario_email ?? "").toLowerCase().includes(b) || diferencas(l).toLowerCase().includes(b));

  return (
    <div>
      <h1>Logs de auditoria</h1>
      <p className="ajuda">Registro automático de toda criação, alteração e exclusão, além dos logins. As entradas e saídas de material ficam em "Movimentações".</p>
      <div className="filtros">
        <select value={tabela} onChange={(e) => setTabela(e.target.value)}>
          <option value="">Todas as áreas</option>
          {Object.entries(TABELAS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <input placeholder="Buscar usuário ou conteúdo" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <button className="btn" onClick={carregar}>Atualizar</button>
      </div>
      <div className="tabela-wrap cartao">
        <table>
          <thead><tr><th>Data</th><th>Usuário</th><th>Área</th><th>Operação</th><th>Detalhes</th></tr></thead>
          <tbody>
            {filtrada.map((l) => (
              <tr key={l.id}>
                <td className="nowrap">{fmtDataHora(l.created_at)}</td>
                <td>{l.usuario_email ?? "sistema"}</td>
                <td>{TABELAS[l.tabela] ?? l.tabela}</td>
                <td><span className={`badge op-${l.operacao.toLowerCase()}`}>{l.operacao}</span></td>
                <td className="detalhe-log">{diferencas(l)}</td>
              </tr>
            ))}
            {filtrada.length === 0 && <tr><td colSpan={5} className="vazio">Nenhum registro.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
