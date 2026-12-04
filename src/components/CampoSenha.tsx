import { useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "lucide-react";

/** Campo de senha com o ícone de olho para mostrar/ocultar o que foi digitado */
export function CampoSenha(props: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [ver, setVer] = useState(false);
  return (
    <div className="campo-senha">
      <input {...props} type={ver ? "text" : "password"} />
      <button
        type="button"
        className="olho"
        onClick={() => setVer((v) => !v)}
        aria-label={ver ? "Ocultar senha" : "Mostrar senha"}
        title={ver ? "Ocultar senha" : "Mostrar senha"}
        tabIndex={-1}
      >
        {ver ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </div>
  );
}
