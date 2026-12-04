import type { Endereco, TipoEndereco } from "./types";

export const NOME_TIPO_ENDERECO: Record<TipoEndereco, string> = {
  deposito: "Depósito",
  evento: "Local de evento",
  outro: "Outro",
};

/** Endereço em uma linha: "Rua X, 100, Centro, São Paulo - SP, 01000-000" */
export function enderecoTexto(e: Partial<Endereco> | null | undefined): string {
  if (!e) return "";
  const cidadeUf = [e.cidade, e.uf].filter(Boolean).join(" - ");
  return [e.logradouro, e.numero, e.complemento, e.bairro, cidadeUf, e.cep].map((x) => (x ?? "").trim()).filter(Boolean).join(", ");
}

/** Link para abrir o endereço no Google Maps */
export function linkMapa(texto: string | null | undefined): string | null {
  const t = (texto ?? "").trim();
  return t ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(t)}` : null;
}

export const formatarCep = (v: string) => {
  const d = v.replace(/\D/g, "").slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
};

/** Busca rua, bairro, cidade e UF pelo CEP (ViaCEP, serviço público e gratuito) */
export async function buscarCep(cep: string): Promise<Partial<Endereco> | null> {
  const d = cep.replace(/\D/g, "");
  if (d.length !== 8) return null;
  try {
    const r = await fetch(`https://viacep.com.br/ws/${d}/json/`);
    if (!r.ok) return null;
    const j = await r.json();
    if (j.erro) return null;
    return { logradouro: j.logradouro || null, bairro: j.bairro || null, cidade: j.localidade || null, uf: j.uf || null };
  } catch {
    return null;
  }
}
