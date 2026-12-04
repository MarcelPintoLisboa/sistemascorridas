import { useState } from "react";

/** Logo da empresa: coloque o arquivo em public/logo.png (some sozinho se não existir) */
export function Logo({ className }: { className?: string }) {
  const [erro, setErro] = useState(false);
  if (erro) return null;
  return <img src="./logo.png" alt="Logo" className={className} onError={() => setErro(true)} />;
}
