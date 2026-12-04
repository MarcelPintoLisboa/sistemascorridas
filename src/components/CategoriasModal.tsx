import { useCallback, useEffect, useState } from "react";
import { Check, Pencil, Plus, Trash2, X } from "lucide-react";
import { msgErro, supabase } from "../lib/supabase";
import { Modal } from "./Modal";
import type { Categoria } from "../lib/types";

/**
 * Cadastro de categorias de materiais (incluir, renomear e excluir).
 * Aberto pela tela de Materiais e pelo formulário do material.
 * `aoSelecionar` (opcional): ao criar uma categoria, já devolve ela para o formulário.
 */
export function CategoriasModal({ aoFechar, aoMudar, aoSelecionar }: {
  aoFechar: () => void;
  aoMudar: () => void;
  aoSelecionar?: (c: Categoria) => void;
}) {
  return (
    <Modal titulo="Categorias de materiais" aoFechar={aoFechar}>
      <CategoriasLista aoMudar={aoMudar} aoSelecionar={aoSelecionar && ((c) => { aoSelecionar(c); aoFechar(); })} />
      <div className="acoes"><button type="button" className="btn" onClick={aoFechar}>Fechar</button></div>
    </Modal>
  );
}

/** Lista e formulário de categorias (usado no modal e na tela Cadastros > Categorias). */
export function CategoriasLista({ aoMudar, aoSelecionar }: {
  aoMudar?: () => void;
  aoSelecionar?: (c: Categoria) => void;
}) {
  const [lista, setLista] = useState<(Categoria & { qtd: number })[]>([]);
  const [nova, setNova] = useState("");
  const [editando, setEditando] = useState<{ id: string; nome: string } | null>(null);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(async () => {
    const [c, m] = await Promise.all([
      supabase.from("estoque_categorias").select("id, nome").order("nome"),
      supabase.from("estoque_materiais").select("categoria_id"),
    ]);
    const cont = new Map<string, number>();
    for (const x of (m.data ?? []) as { categoria_id: string | null }[]) {
      if (x.categoria_id) cont.set(x.categoria_id, (cont.get(x.categoria_id) ?? 0) + 1);
    }
    setLista(((c.data ?? []) as Categoria[]).map((x) => ({ ...x, qtd: cont.get(x.id) ?? 0 })));
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  const traduzir = (e: { code?: string; message: string }) =>
    e.code === "23505" ? "Já existe uma categoria com esse nome." : msgErro(e);

  async function incluir(ev: React.FormEvent) {
    ev.preventDefault();
    const nome = nova.trim();
    if (!nome) return setErro("Digite o nome da categoria.");
    setErro("");
    setSalvando(true);
    const { data, error } = await supabase.from("estoque_categorias").insert({ nome }).select("id, nome").single();
    setSalvando(false);
    if (error) return setErro(traduzir(error));
    setNova("");
    await carregar();
    aoMudar?.();
    if (aoSelecionar && data) aoSelecionar(data as Categoria);
  }

  async function renomear() {
    if (!editando) return;
    const nome = editando.nome.trim();
    if (!nome) return setErro("O nome não pode ficar vazio.");
    setErro("");
    const { error } = await supabase.from("estoque_categorias").update({ nome }).eq("id", editando.id);
    if (error) return setErro(traduzir(error));
    setEditando(null);
    await carregar();
    aoMudar?.();
  }

  async function excluir(c: Categoria & { qtd: number }) {
    const aviso = c.qtd > 0
      ? `A categoria "${c.nome}" tem ${c.qtd} material(is). Eles ficarão "Sem categoria". Excluir mesmo assim?`
      : `Excluir a categoria "${c.nome}"?`;
    if (!confirm(aviso)) return;
    setErro("");
    const { error } = await supabase.from("estoque_categorias").delete().eq("id", c.id);
    if (error) return setErro(traduzir(error));
    await carregar();
    aoMudar?.();
  }

  return (
    <>
      <form className="linha-senha" onSubmit={incluir} style={{ marginBottom: "1rem" }}>
        <input placeholder="Nova categoria (ex.: Tendas, Gradis, Cronometragem)" value={nova}
          onChange={(e) => { setNova(e.target.value); setErro(""); }} autoFocus />
        <button className="btn primario" disabled={salvando}><Plus size={16} /> Incluir</button>
      </form>
      {erro && <div className="erro">{erro}</div>}
      <ul className="lista-categorias">
        {lista.map((c) => (
          <li key={c.id}>
            {editando?.id === c.id ? (
              <>
                <input value={editando.nome} autoFocus
                  onChange={(e) => setEditando({ id: c.id, nome: e.target.value })}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); renomear(); } if (e.key === "Escape") setEditando(null); }} />
                <button type="button" className="btn-icone" title="Salvar" onClick={renomear}><Check size={16} /></button>
                <button type="button" className="btn-icone" title="Cancelar" onClick={() => setEditando(null)}><X size={16} /></button>
              </>
            ) : (
              <>
                <span className="nome">{c.nome}</span>
                <small>{c.qtd} material(is)</small>
                <button type="button" className="btn-icone" title="Renomear" onClick={() => setEditando({ id: c.id, nome: c.nome })}><Pencil size={16} /></button>
                <button type="button" className="btn-icone" title="Excluir" onClick={() => excluir(c)}><Trash2 size={16} /></button>
              </>
            )}
          </li>
        ))}
        {lista.length === 0 && <li className="vazio">Nenhuma categoria cadastrada.</li>}
      </ul>
    </>
  );
}
