import { useState } from "react";
import { Modal } from "./Modal";
import { msgErro, supabase } from "../lib/supabase";
import { NOME_TIPO } from "../lib/format";
import type { TipoMov } from "../lib/types";

const AJUDA: Record<TipoMov, string> = {
  entrada: "Compra ou chegada de novos itens. Aumenta o total e o disponível.",
  baixa: "Descarte de itens que estão no estoque (quebrados, vencidos).",
  ajuste: "Correção de inventário. Use número negativo para diminuir.",
  saida: "Material saindo do estoque para o projeto.",
  retorno: "Material voltando do projeto para o estoque.",
  perda: "Material que não voltará do projeto (perdido/danificado). Sai do total.",
};

export function MovimentacaoModal({ tipo, materialId, materialNome, unidade, projetoId, maximo, aoFechar, aoConcluir }: {
  tipo: TipoMov;
  materialId: string;
  materialNome: string;
  unidade: string;
  projetoId?: string;
  maximo?: number;
  aoFechar: () => void;
  aoConcluir: () => void;
}) {
  const [qtd, setQtd] = useState<string>(maximo && maximo > 0 ? String(maximo) : "");
  const [obs, setObs] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const n = parseInt(qtd, 10);
    if (!n || (tipo !== "ajuste" && n < 0)) return setErro("Informe uma quantidade válida");
    setSalvando(true);
    setErro("");
    const { error } = await supabase.rpc("estoque_registrar_movimentacao", {
      p_tipo: tipo,
      p_material_id: materialId,
      p_quantidade: n,
      p_projeto_id: projetoId ?? null,
      p_observacao: obs || null,
    });
    setSalvando(false);
    if (error) return setErro(msgErro(error));
    aoConcluir();
    aoFechar();
  }

  return (
    <Modal titulo={`${NOME_TIPO[tipo]} - ${materialNome}`} aoFechar={aoFechar}>
      <form onSubmit={salvar} className="form">
        <p className="ajuda">{AJUDA[tipo]}</p>
        <label>
          Quantidade ({unidade}){maximo != null && tipo !== "entrada" && tipo !== "ajuste" ? ` - máximo ${maximo}` : ""}
          <input type="number" inputMode="numeric" autoFocus value={qtd} onChange={(e) => setQtd(e.target.value)}
            min={tipo === "ajuste" ? undefined : 1} max={tipo === "ajuste" || tipo === "entrada" ? undefined : maximo} />
        </label>
        <label>
          Observação
          <textarea rows={2} value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Opcional (ex.: nota fiscal, responsável pelo transporte...)" />
        </label>
        {erro && <div className="erro">{erro}</div>}
        <div className="acoes">
          <button type="button" className="btn" onClick={aoFechar}>Cancelar</button>
          <button className={`btn primario tipo-btn-${tipo}`} disabled={salvando}>
            {salvando ? "Registrando..." : `Registrar ${NOME_TIPO[tipo].toLowerCase()}`}
          </button>
        </div>
      </form>
    </Modal>
  );
}
