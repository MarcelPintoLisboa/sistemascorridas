import { Capacitor } from "@capacitor/core";

type Celula = string | number | null | undefined;

/** Ponte do app do Windows (electron/preload.cjs). Ausente no navegador e no celular. */
interface EstoqueDesktop {
  salvarPdf(nome: string): Promise<{ ok: boolean; cancelado?: boolean }>;
  salvarArquivo(nome: string, conteudo: string): Promise<{ ok: boolean; cancelado?: boolean }>;
}
const desktop = () => (window as unknown as { estoqueDesktop?: EstoqueDesktop }).estoqueDesktop;

const dataHoje = () => new Date().toISOString().slice(0, 10);

function celula(c: Celula): string {
  // números com vírgula decimal: o Excel em português lê como número
  // (valores numeric do Postgres podem chegar como texto "1250.00")
  const s = typeof c === "number" || (typeof c === "string" && /^-?\d+\.\d+$/.test(c))
    ? String(c).replace(".", ",")
    : String(c ?? "");
  return `"${s.replace(/"/g, '""')}"`;
}

/** Gera e baixa um CSV (separador ";" e BOM para abrir certo no Excel) */
export async function baixarCsv(nome: string, linhas: Celula[][]) {
  const csv = "﻿" + linhas.map((l) => l.map(celula).join(";")).join("\r\n");
  const arquivo = `${nome}-${dataHoje()}.csv`;
  try {
    const d = desktop();
    if (d) {
      await d.salvarArquivo(arquivo, csv);
      return;
    }
    if (Capacitor.isNativePlatform()) {
      // WebView do Android/iOS não baixa blobs: grava no cache e abre o "Compartilhar"
      const { Filesystem, Directory, Encoding } = await import("@capacitor/filesystem");
      const { Share } = await import("@capacitor/share");
      const r = await Filesystem.writeFile({ path: arquivo, data: csv, directory: Directory.Cache, encoding: Encoding.UTF8 });
      await Share.share({ title: arquivo, url: r.uri, dialogTitle: "Salvar ou enviar o CSV" });
      return;
    }
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = arquivo;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  } catch (e) {
    if (String(e).includes("cancel")) return; // usuário fechou o compartilhar
    alert("Não foi possível gerar o CSV: " + (e instanceof Error ? e.message : String(e)));
  }
}

/** Imprime / salva em PDF a tela atual (usa os estilos @media print). */
export async function imprimirPdf(nome: string) {
  const arquivo = `${nome}-${dataHoje()}`;
  try {
    const d = desktop();
    if (d) {
      await d.salvarPdf(arquivo); // app do Windows: gera o PDF direto e pergunta onde salvar
      return;
    }
    const tituloAntes = document.title;
    document.title = arquivo; // nome sugerido no "Salvar como PDF" do navegador
    window.print();
    setTimeout(() => { document.title = tituloAntes; }, 1000);
  } catch (e) {
    alert("Não foi possível gerar o PDF: " + (e instanceof Error ? e.message : String(e)));
  }
}

/** No app de celular a WebView não imprime: o botão de PDF fica escondido. */
export const podeImprimir = () => !Capacitor.isNativePlatform();
