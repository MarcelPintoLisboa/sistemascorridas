import type { ReactNode } from "react";
import { X } from "lucide-react";

export function Modal({ titulo, aoFechar, children, largura = 520 }: {
  titulo: string;
  aoFechar: () => void;
  children: ReactNode;
  largura?: number;
}) {
  return (
    <div className="modal-fundo" onMouseDown={(e) => e.target === e.currentTarget && aoFechar()}>
      <div className="modal" style={{ maxWidth: largura }}>
        <div className="modal-topo">
          <h3>{titulo}</h3>
          <button className="btn-icone" onClick={aoFechar} aria-label="Fechar"><X size={20} /></button>
        </div>
        <div className="modal-corpo">{children}</div>
      </div>
    </div>
  );
}
