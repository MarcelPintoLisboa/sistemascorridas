import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Plus, Search, Tags } from "lucide-react";
import { CategoriasModal } from "../components/CategoriasModal";
import { supabase } from "../lib/supabase";
import { useRealtime } from "../lib/realtime";
import { useFotoUrls } from "../lib/fotos";
import { useAuth } from "../auth/AuthProvider";
import { FotoMaterial } from "../components/FotoMaterial";
import { fmtMoeda } from "../lib/format";
import type { Categoria, MaterialVw } from "../lib/types";

export function Materiais() {
  const { pode } = useAuth();
  const [lista, setLista] = useState<MaterialVw[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [busca, setBusca] = useState("");
  const [cat, setCat] = useState("");
  const [inativos, setInativos] = useState(false);
  const [verCategorias, setVerCategorias] = useState(false);

  const carregar = useCallback(async () => {
    const { data } = await supabase.from("estoque_vw_materiais").select("*").order("nome");
    setLista((data as MaterialVw[]) ?? []);
  }, []);

  const carregarCategorias = useCallback(() => {
    supabase.from("estoque_categorias").select("*").order("nome").then(({ data }) => setCategorias(data ?? []));
  }, []);
  useEffect(() => {
    carregar();
    carregarCategorias();
  }, [carregar, carregarCategorias]);
  useRealtime(["estoque_materiais", "estoque_projeto_itens", "estoque_material_fotos"], carregar);

  const filtrada = useMemo(() => {
    const b = busca.trim().toLowerCase();
    return lista.filter((m) =>
      (inativos || m.ativo) &&
      (!cat || m.categoria_id === cat) &&
      (!b || m.nome.toLowerCase().includes(b) || (m.codigo ?? "").toLowerCase().includes(b)),
    );
  }, [lista, busca, cat, inativos]);

  const urls = useFotoUrls(filtrada.map((m) => m.foto_principal));
  const valorFiltrado = filtrada.reduce((s, m) => s + Number(m.valor_total), 0);

  return (
    <div>
      <div className="cabecalho">
        <h1>Materiais</h1>
        {pode("materiais:editar") && (
          <div className="acoes">
            <button className="btn" onClick={() => setVerCategorias(true)}><Tags size={18} /> Categorias</button>
            <Link to="/materiais/novo" className="btn primario"><Plus size={18} /> Novo material</Link>
          </div>
        )}
      </div>

      <div className="filtros">
        <div className="busca"><Search size={16} /><input placeholder="Buscar por nome ou código" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
        <select value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">Todas as categorias</option>
          {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
        <label className="check"><input type="checkbox" checked={inativos} onChange={(e) => setInativos(e.target.checked)} /> Mostrar inativos</label>
      </div>

      <div className="tabela-wrap cartao">
        <table>
          <thead>
            <tr>
              <th></th><th>Material</th><th>Categoria</th>
              <th className="num">Total</th><th className="num">No estoque</th><th className="num">Em uso</th>
              <th className="num">Reservado</th><th className="num">Livre</th><th className="num">Preço</th><th className="num">Valor total</th>
            </tr>
          </thead>
          <tbody>
            {filtrada.map((m) => (
              <tr key={m.id} className={!m.ativo ? "inativo" : ""}>
                <td><FotoMaterial url={m.foto_principal ? urls[m.foto_principal] : undefined} /></td>
                <td><Link to={`/materiais/${m.id}`}><strong>{m.nome}</strong></Link><small className="bloco">{[m.codigo, m.endereco_nome, m.localizacao].filter(Boolean).join(" · ")}</small></td>
                <td>{m.categoria_nome ?? "-"}</td>
                <td className="num">{m.quantidade_total}</td>
                <td className={`num ${m.estoque_minimo > 0 && m.quantidade_disponivel <= m.estoque_minimo ? "txt-alerta" : ""}`}><strong>{m.quantidade_disponivel}</strong></td>
                <td className="num">{m.quantidade_em_uso}</td>
                <td className="num">{m.quantidade_reservada}</td>
                <td className={`num ${m.quantidade_livre < 0 ? "txt-alerta" : ""}`}>{m.quantidade_livre}</td>
                <td className="num">{m.valor_unitario == null ? <small>sem preço</small> : fmtMoeda(m.valor_unitario)}</td>
                <td className="num">{fmtMoeda(Number(m.valor_total))}</td>
              </tr>
            ))}
            {filtrada.length === 0 && <tr><td colSpan={10} className="vazio">Nenhum material encontrado.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="ajuda"><b>Valor total dos materiais listados: {fmtMoeda(valorFiltrado)}</b></p>
      <p className="ajuda">
        <b>No estoque</b>: fisicamente no depósito · <b>Em uso</b>: está em projetos · <b>Reservado</b>: demandado por projetos ativos e ainda não enviado · <b>Livre</b>: no estoque menos reservado.
      </p>
      {verCategorias && <CategoriasModal aoFechar={() => setVerCategorias(false)} aoMudar={() => { carregarCategorias(); carregar(); }} />}
    </div>
  );
}
