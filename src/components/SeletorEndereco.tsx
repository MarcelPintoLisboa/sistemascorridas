import { useCallback, useEffect, useState } from "react";
import { MapPin, Plus } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../auth/AuthProvider";
import { enderecoTexto, NOME_TIPO_ENDERECO } from "../lib/enderecos";
import { EnderecoModal } from "./EnderecoModal";
import type { Endereco, TipoEndereco } from "../lib/types";

/**
 * Campo para escolher um endereço do cadastro (com botão para cadastrar um novo na hora).
 * `uso` mostra só os endereços marcados para aparecer em materiais ou em projetos.
 * `tipo` deixa os endereços desse tipo no topo da lista e é o tipo sugerido no cadastro.
 */
export function SeletorEndereco({ value, onChange, uso, tipo = "evento", vazio = "Sem endereço" }: {
  value: string;
  onChange: (id: string, endereco: Endereco | null) => void;
  uso: "materiais" | "projetos";
  tipo?: TipoEndereco;
  vazio?: string;
}) {
  const { pode } = useAuth();
  const [lista, setLista] = useState<Endereco[]>([]);
  const [novo, setNovo] = useState(false);
  const podeCadastrar = pode("projetos:editar") || pode("materiais:editar");

  const carregar = useCallback(async () => {
    const { data } = await supabase.from("estoque_enderecos").select("*").order("nome");
    setLista((data as Endereco[]) ?? []);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  const atual = lista.find((e) => e.id === value) ?? null;
  // ativos e marcados para este cadastro (tipo pedido primeiro);
  // o endereço atual aparece mesmo se estiver inativo ou desmarcado
  const marcado = (e: Endereco) => (uso === "materiais" ? e.usar_materiais : e.usar_projetos) ?? true;
  const opcoes = lista
    .filter((e) => (e.ativo && marcado(e)) || e.id === value)
    .sort((a, b) => Number(b.tipo === tipo) - Number(a.tipo === tipo) || a.nome.localeCompare(b.nome));
  const texto = enderecoTexto(atual);

  return (
    <>
      <div className="linha-senha">
        <select value={value} onChange={(e) => onChange(e.target.value, lista.find((x) => x.id === e.target.value) ?? null)}>
          <option value="">{vazio}</option>
          {opcoes.map((e) => (
            <option key={e.id} value={e.id}>{e.nome}{e.tipo !== tipo ? ` (${NOME_TIPO_ENDERECO[e.tipo]})` : ""}</option>
          ))}
        </select>
        {podeCadastrar && (
          <button type="button" className="btn" title="Cadastrar novo endereço" onClick={() => setNovo(true)}><Plus size={16} /></button>
        )}
      </div>
      {texto && <small className="endereco-linha"><MapPin size={13} /> {texto}</small>}
      {novo && (
        <EnderecoModal
          tipoPadrao={tipo}
          usoObrigatorio={uso}
          aoFechar={() => setNovo(false)}
          aoSalvar={(e) => { setLista((l) => [...l, e]); onChange(e.id, e); }}
        />
      )}
    </>
  );
}
