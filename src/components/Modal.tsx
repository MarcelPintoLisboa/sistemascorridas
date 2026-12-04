import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

// Renderizado direto no <body> (portal): um modal aberto de dentro de outro formulário
// (ex.: "novo endereço" dentro do projeto) não fica com um <form> dentro do outro.
// Eventos (submit, click...) não sobem para o formulário de fora.
export function Modal({ titulo, aoFechar, children, largura = 520 }: {
  titulo: string;
  aoFechar: () => void;
  children: ReactNode;
  largura?: number;
}) {
  const parar = (e: React.SyntheticEvent) => e.stopPropagation();
  return createPortal(
    <div className="modal-fundo" onMouseDown={(e) => e.target === e.currentTarget && aoFechar()}
      onSubmit={parar} onClick={parar} onChange={parar} onKeyDown={parar}>
      <div className="modal" style={{ maxWidth: largura }}>
        <div className="modal-topo">
          <h3>{titulo}</h3>
          <button type="button" className="btn-icone" onClick={aoFechar} aria-label="Fechar"><X size={20} /></button>
        </div>
        <div className="modal-corpo">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
