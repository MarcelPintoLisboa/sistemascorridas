// Ponte segura entre a página e o Electron (contextIsolation: a página só vê estas funções)
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("estoqueDesktop", {
  /** Gera o PDF da tela atual (estilos de impressão) e pergunta onde salvar. */
  salvarPdf: (nome) => ipcRenderer.invoke("estoque:salvar-pdf", String(nome || "relatorio")),
  /** Salva um arquivo de texto (CSV) perguntando onde. */
  salvarArquivo: (nome, conteudo) => ipcRenderer.invoke("estoque:salvar-arquivo", String(nome || "arquivo"), String(conteudo ?? "")),
});
