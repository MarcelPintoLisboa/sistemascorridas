import { useEffect, useState } from "react";
import { Modal } from "../components/Modal";
import { SeletorEndereco } from "../components/SeletorEndereco";
import { msgErro, supabase } from "../lib/supabase";
import type { Projeto, Usuario } from "../lib/types";

/** "15.000,50" / "15000.50" / "R$ 15000" -> 15000.5; vazio -> null; inválido -> NaN */
function paraNumero(texto: string): number | null {
  let t = texto.replace(/[R$\s]/g, "");
  if (!t) return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, ""); // "15.000" = quinze mil
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
}

export function ProjetoFormModal({ projeto, aoFechar, aoSalvar }: {
  projeto?: Projeto;
  aoFechar: () => void;
  aoSalvar: (id: string) => void;
}) {
  const [f, setF] = useState({
    nome: projeto?.nome ?? "",
    codigo: projeto?.codigo ?? "",
    local: projeto?.local ?? "",
    endereco_id: projeto?.endereco_id ?? "",
    data_evento: projeto?.data_evento ?? "",
    data_saida: projeto?.data_saida ?? "",
    data_retorno_prevista: projeto?.data_retorno_prevista ?? "",
    responsavel_id: projeto?.responsavel_id ?? "",
    descricao: projeto?.descricao ?? "",
    valor_contratado: projeto?.valor_contratado != null ? String(projeto.valor_contratado).replace(".", ",") : "",
  });
  const [perfis, setPerfis] = useState<Usuario[]>([]);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    supabase.from("estoque_usuarios").select("*").eq("ativo", true).order("full_name").then(({ data }) => setPerfis((data as Usuario[]) ?? []));
  }, []);

  const set = (c: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF({ ...f, [c]: e.target.value });

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const valor = paraNumero(f.valor_contratado);
    if (Number.isNaN(valor)) return setErro("Valor do projeto inválido. Use, por exemplo, 15000,00");
    setSalvando(true);
    setErro("");
    const dados = {
      valor_contratado: valor,
      nome: f.nome.trim(),
      codigo: f.codigo.trim() || null,
      endereco_id: f.endereco_id || null,
      local: f.local.trim() || null, // nome do endereço (mantido para relatórios e assistente)
      data_evento: f.data_evento || null,
      data_saida: f.data_saida || null,
      data_retorno_prevista: f.data_retorno_prevista || null,
      responsavel_id: f.responsavel_id || null,
      descricao: f.descricao.trim() || null,
    };
    const r = projeto
      ? await supabase.from("estoque_projetos").update(dados).eq("id", projeto.id).select("id").single()
      : await supabase.from("estoque_projetos").insert(dados).select("id").single();
    setSalvando(false);
    if (r.error) return setErro(msgErro(r.error));
    aoSalvar(r.data.id);
    aoFechar();
  }

  return (
    <Modal titulo={projeto ? "Editar projeto" : "Novo projeto"} aoFechar={aoFechar} largura={640}>
      <form className="form" onSubmit={salvar}>
        <div className="grade-form">
          <label className="col-2">Nome da corrida / projeto *<input value={f.nome} onChange={set("nome")} required autoFocus /></label>
          <label>Código<input value={f.codigo} onChange={set("codigo")} /></label>
          <label>Valor do projeto (R$)
            <input inputMode="decimal" value={f.valor_contratado} onChange={set("valor_contratado")} placeholder="Quanto vai receber, ex.: 15.000,00" />
          </label>
          <label className="col-2">Local do evento
            <SeletorEndereco value={f.endereco_id} uso="projetos" tipo="evento" vazio="Escolha o local do evento"
              onChange={(id, e) => setF((x) => ({ ...x, endereco_id: id, local: e?.nome ?? "" }))} />
          </label>
          <label>Data do evento<input type="date" value={f.data_evento} onChange={set("data_evento")} /></label>
          <label>Saída do material<input type="date" value={f.data_saida} onChange={set("data_saida")} /></label>
          <label>Retorno previsto<input type="date" value={f.data_retorno_prevista} onChange={set("data_retorno_prevista")} /></label>
          <label>Responsável
            <select value={f.responsavel_id} onChange={set("responsavel_id")}>
              <option value="">-</option>
              {perfis.map((p) => <option key={p.id} value={p.id}>{p.full_name || p.email}</option>)}
            </select>
          </label>
          <label className="col-2">Descrição<textarea rows={3} value={f.descricao} onChange={set("descricao")} /></label>
        </div>
        {erro && <div className="erro">{erro}</div>}
        <div className="acoes">
          <button type="button" className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn primario" disabled={salvando}>{salvando ? "Salvando..." : "Salvar"}</button>
        </div>
      </form>
    </Modal>
  );
}
