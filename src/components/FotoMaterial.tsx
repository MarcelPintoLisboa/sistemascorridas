import { Package } from "lucide-react";

export function FotoMaterial({ url, tamanho = 44 }: { url?: string; tamanho?: number }) {
  return url ? (
    <img src={url} className="foto-mini" style={{ width: tamanho, height: tamanho }} alt="" loading="lazy" />
  ) : (
    <div className="foto-mini vazia" style={{ width: tamanho, height: tamanho }}>
      <Package size={tamanho * 0.5} />
    </div>
  );
}
