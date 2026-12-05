import { useState } from "react";
import { Search } from "lucide-react";
import { msgErro, supabase } from "../lib/supabase";
import { buscarCep, formatarCep, NOME_TIPO_ENDERECO } from "../lib/enderecos";
import { Modal } from "./Modal";
import type { Endereco, TipoEndereco } from "../lib/types";

const UFS = ["AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"];

/** Incluir / editar um endereço (com busca pelo CEP) */
/** Onde um endereço novo aparece, conforme o tipo (depósito -> materiais; evento -> projetos; outro -> os dois) */
const usoDoTipo = (t: TipoEndereco) => ({ usar_materiais: t !== "evento", usar_projetos: t !== "deposito" });

export function EnderecoModal({ endereco, tipoPadrao = "evento", usoObrigatorio, aoFechar, aoSalvar }: {
  endereco?: Endereco | null;
  tipoPadrao?: TipoEndereco;
  /** cadastrado a partir do campo de materiais/projetos: já nasce aparecendo lá */
  usoObrigatorio?: "materiais" | "projetos";
  aoFechar: () => void;
  aoSalvar: (e: Endereco) => void;
}) {
  const [f, setF] = useState({
    nome: endereco?.nome ?? "",
    tipo: endereco?.tipo ?? tipoPadrao,
    cep: endereco?.cep ?? "",
    logradouro: endereco?.logradouro ?? "",
    numero: endereco?.numero ?? "",
    complemento: endereco?.complemento ?? "",
    bairro: endereco?.bairro ?? "",
    cidade: endereco?.cidade ?? "",
    uf: endereco?.uf ?? "",
    referencia: endereco?.referencia ?? "",
    ativo: endereco?.ativo ?? true,
    ...(endereco
      ? { usar_materiais: endereco.usar_materiais ?? true, usar_projetos: endereco.usar_projetos ?? true }
      : {
          ...usoDoTipo(tipoPadrao),
          ...(usoObrigatorio === "materiais" ? { usar_materiais: true } : usoObrigatorio === "projetos" ? { usar_projetos: true } : {}),
        }),
  });
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [salvando, setSalvando] = useState(false);

  const set = (c: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF((x) => ({ ...x, [c]: e.target.value }));

  async function porCep(cep = f.cep) {
    setAviso("");
    if (cep.replace(/\D/g, "").length !== 8) return;
    setBuscando(true);
    const r = await buscarCep(cep);
    setBuscando(false);
    if (!r) return setAviso("CEP não encontrado. Preencha o endereço manualmente.");
    setF((x) => ({
      ...x,
      logradouro: r.logradouro ?? x.logradouro,
      bairro: r.bairro ?? x.bairro,
      cidade: r.cidade ?? x.cidade,
      uf: r.uf ?? x.uf,
    }));
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    if (!f.nome.trim()) return setErro("Dê um nome para o endereço (ex.: Depósito principal, Parque Ibirapuera).");
    setSalvando(true);
    const limpo = (v: string) => v.trim() || null;
    const dados = {
      nome: f.nome.trim(), tipo: f.tipo, cep: limpo(f.cep), logradouro: limpo(f.logradouro), numero: limpo(f.numero),
      complemento: limpo(f.complemento), bairro: limpo(f.bairro), cidade: limpo(f.cidade), uf: f.uf || null,
      referencia: limpo(f.referencia), ativo: f.ativo,
      usar_materiais: f.usar_materiais, usar_projetos: f.usar_projetos,
    };
    const r = endereco
      ? await supabase.from("estoque_enderecos").update(dados).eq("id", endereco.id).select("*").single()
      : await supabase.from("estoque_enderecos").insert(dados).select("*").single();
    setSalvando(false);
    if (r.error) {
      return setErro(r.error.code === "23505" ? "Já existe um endereço com esse nome."
        : /usar_materiais|usar_projetos/.test(r.error.message) ? "Falta rodar no Supabase a migration 20261204000800_estoque_enderecos_uso.sql."
        : /estoque_enderecos/.test(r.error.message) ? "Falta rodar no Supabase a migration 20261204000600_estoque_enderecos.sql."
        : msgErro(r.error));
    }
    aoSalvar(r.data as Endereco);
    aoFechar();
  }

  return (
    <Modal titulo={endereco ? `Editar endereço - ${endereco.nome}` : "Novo endereço"} aoFechar={aoFechar} largura={640}>
      <form className="form" onSubmit={salvar} noValidate>
        <div className="grade-form">
          <label className="col-2">Nome do endereço *
            <input value={f.nome} onChange={set("nome")} placeholder="Ex.: Depósito principal, Parque Ibirapuera" autoFocus />
          </label>
          <label>Tipo
            <select value={f.tipo} onChange={(e) => {
              const t = e.target.value as TipoEndereco;
              // endereço novo: ao trocar o tipo, sugere onde ele aparece
              setF((x) => ({ ...x, tipo: t, ...(endereco ? {} : usoDoTipo(t)) }));
            }}>
              {(Object.keys(NOME_TIPO_ENDERECO) as TipoEndereco[]).map((t) => <option key={t} value={t}>{NOME_TIPO_ENDERECO[t]}</option>)}
            </select>
          </label>
          <label>CEP
            <div className="linha-senha">
              <input inputMode="numeric" placeholder="00000-000" value={f.cep}
                onChange={(e) => { const v = formatarCep(e.target.value); setF((x) => ({ ...x, cep: v })); if (v.length === 9) porCep(v); }}
                onBlur={() => porCep()} />
              <button type="button" className="btn" title="Buscar endereço pelo CEP" onClick={() => porCep()} disabled={buscando}><Search size={16} /></button>
            </div>
          </label>
          <label className="col-2">Rua / avenida<input value={f.logradouro} onChange={set("logradouro")} /></label>
          <label>Número<input value={f.numero} onChange={set("numero")} /></label>
          <label>Complemento<input value={f.complemento} onChange={set("complemento")} placeholder="Galpão, sala, portão..." /></label>
          <label>Bairro<input value={f.bairro} onChange={set("bairro")} /></label>
          <label>Cidade<input value={f.cidade} onChange={set("cidade")} /></label>
          <label>UF
            <select value={f.uf} onChange={set("uf")}>
              <option value="">-</option>
              {UFS.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </label>
          <label className="check" style={{ alignSelf: "end" }}>
            <input type="checkbox" checked={f.ativo} onChange={(e) => setF((x) => ({ ...x, ativo: e.target.checked }))} /> Ativo
          </label>
          <fieldset className="col-2 aparece-em">
            <legend>Aparece para escolha em</legend>
            <label className="check">
              <input type="checkbox" checked={f.usar_materiais} onChange={(e) => setF((x) => ({ ...x, usar_materiais: e.target.checked }))} />
              Cadastro de materiais <small>(depósito)</small>
            </label>
            <label className="check">
              <input type="checkbox" checked={f.usar_projetos} onChange={(e) => setF((x) => ({ ...x, usar_projetos: e.target.checked }))} />
              Cadastro de projetos <small>(local do evento)</small>
            </label>
            {!f.usar_materiais && !f.usar_projetos && <small className="txt-alerta">Não vai aparecer em nenhum cadastro.</small>}
          </fieldset>
          <label className="col-2">Ponto de referência / observações<textarea rows={2} value={f.referencia} onChange={set("referencia")} /></label>
        </div>
        {buscando && <p className="ajuda">Buscando o CEP...</p>}
        {aviso && <div className="aviso">{aviso}</div>}
        {erro && <div className="erro">{erro}</div>}
        <div className="acoes">
          <button type="button" className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn primario" disabled={salvando}>{salvando ? "Salvando..." : "Salvar"}</button>
        </div>
      </form>
    </Modal>
  );
}
