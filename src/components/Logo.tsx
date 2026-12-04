import { useState } from "react";

/** Logo da empresa: coloque o arquivo em public/logo.png (some sozinho se não existir) */
export function Logo({ className }: { className?: string }) {
  // tenta public/logo.png; se não existir, usa o logotipo em texto (public/logo.svg)
  const [src, setSrc] = useState("./logo.png");
  return <img src={src} alt="Corpore Sano Esportes" className={className} onError={() => src !== "./logo.svg" && setSrc("./logo.svg")} />;
}
