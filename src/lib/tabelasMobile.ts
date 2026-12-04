/**
 * No celular as tabelas viram cartões (ver styles.css, "Tabelas no celular").
 * Para cada célula mostrar o nome da coluna, este observador copia o texto do cabeçalho
 * (<th>) para o atributo data-rotulo de cada <td>. Vale para todas as telas, sem mexer nelas.
 */
function rotular(tabela: HTMLTableElement) {
  const ths = tabela.tHead?.rows[0]?.cells;
  if (!ths) return;
  // posição real de cada coluna, considerando colspan no cabeçalho
  const nomes: string[] = [];
  for (const th of Array.from(ths)) {
    for (let i = 0; i < (th.colSpan || 1); i++) nomes.push(th.textContent?.trim() ?? "");
  }
  for (const corpo of Array.from(tabela.tBodies)) {
    for (const tr of Array.from(corpo.rows)) {
      let col = 0;
      for (const td of Array.from(tr.cells)) {
        const nome = td.colSpan > 1 ? "" : nomes[col] ?? "";
        if (td.getAttribute("data-rotulo") !== nome) td.setAttribute("data-rotulo", nome);
        col += td.colSpan || 1;
      }
    }
  }
}

export function iniciarTabelasMobile() {
  let agendado = false;
  const rodar = () => {
    agendado = false;
    document.querySelectorAll("table").forEach((t) => rotular(t as HTMLTableElement));
  };
  const agendar = () => {
    if (agendado) return;
    agendado = true;
    requestAnimationFrame(rodar);
  };
  new MutationObserver(agendar).observe(document.body, { childList: true, subtree: true, characterData: true });
  agendar();
}
