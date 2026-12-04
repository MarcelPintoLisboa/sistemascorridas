import { NOME_STATUS, NOME_TIPO } from "../lib/format";
import type { StatusProjeto, TipoMov } from "../lib/types";

export const StatusBadge = ({ status }: { status: StatusProjeto }) => (
  <span className={`badge status-${status}`}>{NOME_STATUS[status]}</span>
);

export const TipoBadge = ({ tipo }: { tipo: TipoMov }) => (
  <span className={`badge tipo-${tipo}`}>{NOME_TIPO[tipo]}</span>
);
