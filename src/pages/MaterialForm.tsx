import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Camera, ImagePlus, Star, Tags, Trash2 } from "lucide-react";
import { CategoriasModal } from "../components/CategoriasModal";
import { SeletorEndereco } from "../components/SeletorEndereco";
import { BUCKET_FOTOS, msgErro, supabase } from "../lib/supabase";
import { comprimirImagem } from "../lib/imagem";
import { useFotoUrls } from "../lib/fotos";
import type { Categoria, Foto, Material } from "../lib/types";

interface NovaFoto { arquivo: File; preview: string }

const VAZIO = {
  codigo: "", nome: "", descricao: "", categoria_id: "", unidade: "un",
  estoque_minimo: "0", localizacao: "", endereco_id: "", valor_unitario: "", ativo: true,
};

export function MaterialForm() {
  const { id } = useParams();
  const editando = !!id;
  const nav = useNavigate();
  const [f, setF] = useState(VAZIO);
  const [qtdInicial, setQtdInicial] = useState("0");
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [verCategorias, setVerCategorias] = useState(false);
  const carregarCategorias = () =>
    supabase.from("estoque_categorias").select("*").order("nome").then(({ data }) => setCategorias(data ?? []));
  const [fotos, setFotos] = useState<Foto[]>([]);
  const [novas, setNovas] = useState<NovaFoto[]>([]);
  const [removidas, setRemovidas] = useState<Foto[]>([]);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const inputGaleria = useRef<HTMLInputElement>(null);
  const inputCamera = useRef<HTMLInputElement>(null);
  const urls = useFotoUrls(fotos.map((x) => x.caminho));

  useEffect(() => {
    carregarCategorias();
    if (!id) return;
    supabase.from("estoque_materiais").select("*").eq("id", id).single().then(({ data }) => {
      const m = data as Material | null;
      if (!m) return;
      setF({
        codigo: m.codigo ?? "", nome: m.nome, descricao: m.descricao ?? "", categoria_id: m.categoria_id ?? "",
        unidade: m.unidade, estoque_minimo: String(m.estoque_minimo), localizacao: m.localizacao ?? "", endereco_id: m.endereco_id ?? "",
        valor_unitario: m.valor_unitario != null ? String(m.valor_unitario) : "", ativo: m.ativo,
      });
    });
    supabase.from("estoque_material_fotos").select("*").eq("material_id", id).order("principal", { ascending: false }).order("ordem")
      .then(({ data }) => setFotos((data as Foto[]) ?? []));
  }, [id]);

  const set = (campo: keyof typeof VAZIO) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF({ ...f, [campo]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value });

  function adicionarArquivos(lista: FileList | null) {
    // Copia os arquivos AGORA: o FileList é "vivo" e é esvaziado quando o input é limpo
    // (e.target.value = ""), antes de o React executar o updater do setNovas.
    const arquivos = Array.from(lista ?? []);
    if (!arquivos.length) return;
    const itens = arquivos.map((arquivo) => ({ arquivo, preview: URL.createObjectURL(arquivo) }));
    setNovas((n) => [...n, ...itens]);
  }

  function marcarPrincipal(fotoId: string) {
    setFotos((fs) => fs.map((x) => ({ ...x, principal: x.id === fotoId })));
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!f.nome.trim()) return setErro("Informe o nome do material");
    setSalvando(true);
    setErro("");
    try {
      const dados = {
        codigo: f.codigo.trim() || null,
        nome: f.nome.trim(),
        descricao: f.descricao.trim() || null,
        categoria_id: f.categoria_id || null,
        unidade: f.unidade.trim() || "un",
        estoque_minimo: parseInt(f.estoque_minimo, 10) || 0,
        localizacao: f.localizacao.trim() || null,
        endereco_id: f.endereco_id || null,
        valor_unitario: f.valor_unitario ? Number(f.valor_unitario.replace(",", ".")) : null,
        ativo: f.ativo,
      };

      let materialId = id;
      if (editando) {
        const { error } = await supabase.from("estoque_materiais").update(dados).eq("id", id!);
        if (error) throw error;
      } else {
        const { data, error } = await supabase.from("estoque_materiais").insert(dados).select("id").single();
        if (error) throw error;
        materialId = data.id;
        const q = parseInt(qtdInicial, 10) || 0;
        if (q > 0) {
          const { error: e2 } = await supabase.rpc("estoque_registrar_movimentacao", {
            p_tipo: "entrada", p_material_id: materialId, p_quantidade: q, p_observacao: "Estoque inicial (cadastro)",
          });
          if (e2) throw e2;
        }
      }

      // Fotos removidas
      for (const r of removidas) {
        await supabase.storage.from(BUCKET_FOTOS).remove([r.caminho]);
        const { error: del } = await supabase.from("estoque_material_fotos").delete().eq("id", r.id);
        if (del) throw del;
      }
      // Principal (fotos existentes)
      for (const x of fotos) {
        const { error: upd } = await supabase.from("estoque_material_fotos").update({ principal: x.principal }).eq("id", x.id);
        if (upd) throw upd;
      }
      // Fotos novas
      const temPrincipal = fotos.some((x) => x.principal);
      for (const [i, nova] of novas.entries()) {
        const blob = await comprimirImagem(nova.arquivo);
        const ext = blob.type === "image/jpeg" ? "jpg" : (nova.arquivo.name.split(".").pop() || "jpg");
        const uid = typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`; // fora de contexto seguro (http)
        const caminho = `${materialId}/${uid}.${ext}`;
        const { error: up } = await supabase.storage.from(BUCKET_FOTOS).upload(caminho, blob, { contentType: blob.type || "image/jpeg" });
        if (up) throw up;
        const { error: ins } = await supabase.from("estoque_material_fotos").insert({
          material_id: materialId, caminho, principal: !temPrincipal && i === 0, ordem: fotos.length + i,
        });
        if (ins) throw ins;
      }

      nav(`/materiais/${materialId}`, { replace: true });
    } catch (err) {
      setErro(msgErro(err));
      setSalvando(false);
    }
  }

  return (
    <div>
      <h1>{editando ? "Editar material" : "Novo material"}</h1>
      <form className="cartao form" onSubmit={salvar}>
        <div className="grade-form">
          <label className="col-2">Nome *<input value={f.nome} onChange={set("nome")} required /></label>
          <label>Código / patrimônio<input value={f.codigo} onChange={set("codigo")} /></label>
          <label>Categoria
            <div className="linha-senha">
              <select value={f.categoria_id} onChange={set("categoria_id")}>
                <option value="">Sem categoria</option>
                {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
              <button type="button" className="btn" title="Cadastrar / editar categorias" onClick={() => setVerCategorias(true)}><Tags size={16} /></button>
            </div>
          </label>
          <label>Unidade<input value={f.unidade} onChange={set("unidade")} placeholder="un, m, kg, par..." /></label>
          <label>Estoque mínimo<input type="number" min={0} value={f.estoque_minimo} onChange={set("estoque_minimo")} /></label>
          <label>Depósito
            <SeletorEndereco value={f.endereco_id} uso="materiais" tipo="deposito" vazio="Escolha o depósito"
              onChange={(id) => setF((x) => ({ ...x, endereco_id: id }))} />
          </label>
          <label>Posição no depósito<input value={f.localizacao} onChange={set("localizacao")} placeholder="Ex.: Galpão A, prateleira 3" /></label>
          <label>Preço unitário (R$)<input inputMode="decimal" value={f.valor_unitario} onChange={set("valor_unitario")} placeholder="Custo de reposição, ex.: 1250,00" /></label>
          {!editando && (
            <label>Quantidade inicial em estoque<input type="number" min={0} value={qtdInicial} onChange={(e) => setQtdInicial(e.target.value)} /></label>
          )}
          <label className="col-2">Descrição<textarea rows={3} value={f.descricao} onChange={set("descricao")} /></label>
          {editando && <label className="check"><input type="checkbox" checked={f.ativo} onChange={set("ativo")} /> Material ativo</label>}
        </div>
        {editando && <p className="ajuda">Quantidades são alteradas pelas movimentações (entrada, baixa, ajuste) na tela do material, para manter o histórico.</p>}

        <h3>Fotos</h3>
        <div className="galeria-edicao">
          {fotos.map((x) => (
            <div key={x.id} className={`foto-edit ${x.principal ? "principal" : ""}`}>
              {urls[x.caminho] && <img src={urls[x.caminho]} alt="" />}
              <div className="foto-acoes">
                <button type="button" title="Definir como principal" onClick={() => marcarPrincipal(x.id)}><Star size={16} fill={x.principal ? "currentColor" : "none"} /></button>
                <button type="button" title="Remover" onClick={() => { setRemovidas((r) => [...r, x]); setFotos((fs) => fs.filter((y) => y.id !== x.id)); }}><Trash2 size={16} /></button>
              </div>
            </div>
          ))}
          {novas.map((n, i) => (
            <div key={n.preview} className="foto-edit nova">
              <img src={n.preview} alt="" />
              <div className="foto-acoes">
                <button type="button" title="Remover" onClick={() => setNovas((ns) => ns.filter((_, j) => j !== i))}><Trash2 size={16} /></button>
              </div>
            </div>
          ))}
          <button type="button" className="foto-add" onClick={() => inputCamera.current?.click()}><Camera /> Tirar foto</button>
          <button type="button" className="foto-add" onClick={() => inputGaleria.current?.click()}><ImagePlus /> Galeria</button>
        </div>
        <input ref={inputCamera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { adicionarArquivos(e.target.files); e.target.value = ""; }} />
        <input ref={inputGaleria} type="file" accept="image/*" multiple hidden onChange={(e) => { adicionarArquivos(e.target.files); e.target.value = ""; }} />

        {erro && <div className="erro">{erro}</div>}
        <div className="acoes">
          <button type="button" className="btn" onClick={() => nav(-1)}>Cancelar</button>
          <button className="btn primario" disabled={salvando}>{salvando ? "Salvando..." : "Salvar"}</button>
        </div>
      </form>
      {verCategorias && (
        <CategoriasModal
          aoFechar={() => setVerCategorias(false)}
          aoMudar={carregarCategorias}
          aoSelecionar={(c) => { setCategorias((l) => (l.some((x) => x.id === c.id) ? l : [...l, c].sort((a, b) => a.nome.localeCompare(b.nome)))); setF((x) => ({ ...x, categoria_id: c.id })); }}
        />
      )}
    </div>
  );
}
