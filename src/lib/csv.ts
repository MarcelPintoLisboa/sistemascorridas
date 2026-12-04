/** Gera e baixa um CSV (separador ";" e BOM para abrir certo no Excel) */
export function baixarCsv(nome: string, linhas: (string | number | null | undefined)[][]) {
  const csv = "﻿" + linhas
    .map((l) => l.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(";"))
    .join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = `${nome}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
}
