import type { Papel, StatusProjeto, TipoMov } from "./types";

export const fmtData = (d: string | null | undefined) =>
  d ? new Date(d.length === 10 ? d + "T00:00:00" : d).toLocaleDateString("pt-BR") : "-";

export const fmtDataHora = (d: string | null | undefined) =>
  d ? new Date(d).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "-";

export const fmtNum = (n: number | null | undefined) => (n ?? 0).toLocaleString("pt-BR");

export const fmtMoeda = (n: number | null | undefined) =>
  n == null ? "-" : n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export const NOME_STATUS: Record<StatusProjeto, string> = {
  planejamento: "Planejamento",
  em_andamento: "Em andamento",
  finalizado: "Finalizado",
  cancelado: "Cancelado",
};

export const NOME_TIPO: Record<TipoMov, string> = {
  entrada: "Entrada",
  saida: "Saída",
  retorno: "Retorno",
  perda: "Perda",
  baixa: "Baixa",
  ajuste: "Ajuste",
};

export const NOME_PAPEL: Record<Papel, string> = {
  admin: "Administrador",
  gestor: "Gestor",
  operador: "Operador",
  consulta: "Consulta",
};
