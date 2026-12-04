/** Reduz a foto antes do upload (fotos de celular costumam ter 5-10 MB) */
export async function comprimirImagem(arquivo: File, maxLado = 1600, qualidade = 0.82): Promise<Blob> {
  if (!arquivo.type.startsWith("image/")) return arquivo;
  try {
    const bitmap = await createImageBitmap(arquivo);
    const escala = Math.min(1, maxLado / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * escala);
    canvas.height = Math.round(bitmap.height * escala);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Falha ao comprimir"))), "image/jpeg", qualidade),
    );
  } catch {
    return arquivo; // formato não suportado pelo navegador (ex.: HEIC) - envia original
  }
}
