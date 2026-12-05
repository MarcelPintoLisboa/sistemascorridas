import { useCallback, useEffect, useMemo, useState } from "react";
import { ExternalLink, MapPin, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { msgErro, supabase } from "../lib/supabase";
import { useAuth } from "../auth/AuthProvider";
import { useRealtime } from "../lib/realtime";
import { enderecoTexto, linkMapa, NOME_TIPO_ENDERECO } from "../lib/enderecos";
import { EnderecoModal } from "../components/EnderecoModal";
import type { Endereco, TipoEndereco } from "../lib/types";

type Uso = { projetos: number; materiais: number };
type Aparece = "" | "materiais" | "projetos" | "ambos" | "nenhum";

/** "Materiais e projetos", "Materiais", "Projetos" ou "Nenhum" */
function apareceEm(e: Endereco) {
  const m = e.usar_materiais ?? true, p = e.usar_projetos ?? true;
  return m && p ? "Materiais e projetos" : m ? "Materiais" : p ? "Projetos" : "Nenhum";
}

export function Enderecos() {
  const { pode } = useAuth();
  const podeEditar = pode("projetos:editar") || pode("materiais:editar");
  const [lista, setLista] = useState<Endereco[]>([]);
  const [uso, setUso] = useState<Record<string, Uso>>({});
  const [busca, setBusca] = useState("");
  const [tipo, setTipo] = useState<"" | TipoEndereco>("");
  const [inativos, setInativos] = useState(false);
  const [aparece, setAparece] = useState<Aparece>("");
  const [editar, setEditar] = useState<Endereco | "novo" | null>(null);
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => {
    const [e, p, m] = await Promise.all([
      supabase.from("estoque_enderecos").select("*").order("nome"),
      supabase.from("estoque_projetos").select("endereco_id").not("endereco_id", "is", null),
      supabase.from("estoque_materiais").select("endereco_id").not("endereco_id", "is", null),
    ]);
    if (e.error) setErro(/estoque_enderecos/.test(e.error.message) ? "Falta rodar no Supabase a migration 20261204000600_estoque_enderecos.sql." : msgErro(e.error));
    setLista((e.data as Endereco[]) ?? []);
    const u: Record<string, Uso> = {};
    for (const x of (p.data ?? []) as { endereco_id: string }[]) (u[x.endereco_id] ??= { projetos: 0, materiais: 0 }).projetos++;
    for (const x of (m.data ?? []) as { endereco_id: string }[]) (u[x.endereco_id] ??= { projetos: 0, materiais: 0 }).materiais++;
    setUso(u);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);
  useRealtime(["estoque_enderecos"], carregar);

  const filtrada = useMemo(() => {
    const b = busca.trim().toLowerCase();
    return lista.filter((e) =>
      (inativos || e.ativo) && (!tipo || e.tipo === tipo) &&
      (!aparece
        || (aparece === "materiais" && e.usar_materiais)
        || (aparece === "projetos" && e.usar_projetos)
        || (aparece === "ambos" && e.usar_materiais && e.usar_projetos)
        || (aparece === "nenhum" && !e.usar_materiais && !e.usar_projetos)) &&
      (!b || e.nome.toLowerCase().includes(b) || enderecoTexto(e).toLowerCase().includes(b)));
  }, [lista, busca, tipo, inativos, aparece]);

  async function excluir(e: Endereco) {
    const u = uso[e.id];
    const vinculos = u ? [u.projetos && `${u.projetos} projeto(s)`, u.materiais && `${u.materiais} material(is)`].filter(Boolean).join(" e ") : "";
    if (!confirm(vinculos
      ? `"${e.nome}" está em ${vinculos}, que ficarão sem endereço. Excluir mesmo assim?\n\n(Para só esconder da lista, edite e desmarque "Ativo".)`
      : `Excluir o endereço "${e.nome}"?`)) return;
    setErro("");
    const { error } = await supabase.from("estoque_enderecos").delete().eq("id", e.id);
    if (error) setErro(msgErro(error));
    carregar();
  }

  return (
    <div>
      <div className="cabecalho">
        <div>
          <h1><MapPin size={24} /> Endereços</h1>
          <p className="ajuda">Depósitos e locais de evento. Em cada endereço, escolha se ele aparece no cadastro de materiais, no de projetos, nos dois ou em nenhum.</p>
        </div>
        {podeEditar && <button className="btn primario" onClick={() => setEditar("novo")}><Plus size={18} /> Novo endereço</button>}
      </div>

      <div className="filtros">
        <div className="busca"><Search size={16} /><input placeholder="Buscar por nome, rua ou cidade" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
        <select value={tipo} onChange={(e) => setTipo(e.target.value as "" | TipoEndereco)}>
          <option value="">Todos os tipos</option>
          {(Object.keys(NOME_TIPO_ENDERECO) as TipoEndereco[]).map((t) => <option key={t} value={t}>{NOME_TIPO_ENDERECO[t]}</option>)}
        </select>
        <select value={aparece} onChange={(e) => setAparece(e.target.value as Aparece)}>
          <option value="">Aparece em: todos</option>
          <option value="materiais">Aparece em materiais</option>
          <option value="projetos">Aparece em projetos</option>
          <option value="ambos">Aparece nos dois</option>
          <option value="nenhum">Não aparece em nenhum</option>
        </select>
        <label className="check"><input type="checkbox" checked={inativos} onChange={(e) => setInativos(e.target.checked)} /> Mostrar inativos</label>
      </div>

      {erro && <div className="erro">{erro}</div>}
      <div className="tabela-wrap cartao">
        <table>
          <thead><tr><th>Nome</th><th>Tipo</th><th>Aparece em</th><th>Endereço</th><th>Uso</th><th></th></tr></thead>
          <tbody>
            {filtrada.map((e) => {
              const texto = enderecoTexto(e);
              const mapa = linkMapa(texto || e.nome);
              const u = uso[e.id];
              return (
                <tr key={e.id} className={!e.ativo ? "inativo" : ""}>
                  <td><strong>{e.nome}</strong>{e.referencia && <small className="bloco">{e.referencia}</small>}</td>
                  <td>{NOME_TIPO_ENDERECO[e.tipo]}</td>
                  <td className={apareceEm(e) === "Nenhum" ? "ajuda" : ""}>{apareceEm(e)}</td>
                  <td>{texto || <span className="ajuda">Sem endereço completo</span>}</td>
                  <td><small>{u ? [u.projetos && `${u.projetos} projeto(s)`, u.materiais && `${u.materiais} material(is)`].filter(Boolean).join(" · ") : "-"}</small></td>
                  <td className="acoes-linha">
                    {mapa && <a className="btn-icone" href={mapa} target="_blank" rel="noreferrer" title="Abrir no mapa"><ExternalLink size={16} /></a>}
                    {podeEditar && <button className="btn-icone" title="Editar" onClick={() => setEditar(e)}><Pencil size={16} /></button>}
                    {podeEditar && <button className="btn-icone" title="Excluir" onClick={() => excluir(e)}><Trash2 size={16} /></button>}
                  </td>
                </tr>
              );
            })}
            {filtrada.length === 0 && <tr><td colSpan={6} className="vazio">Nenhum endereço cadastrado.</td></tr>}
          </tbody>
        </table>
      </div>
      {editar && (
        <EnderecoModal endereco={editar === "novo" ? null : editar} aoFechar={() => setEditar(null)} aoSalvar={() => carregar()} />
      )}
    </div>
  );
}
