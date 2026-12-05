const { app, BrowserWindow, shell, Menu, dialog, ipcMain } = require("electron");
const path = require("path");
const fs = require("fs/promises");

// ---------------------------------------------------------------- PDF e CSV (chamados pelo preload.cjs)
function nomeSeguro(nome) {
  return String(nome).replace(/[\\/:*?"<>|]+/g, "-").slice(0, 120) || "arquivo";
}

ipcMain.handle("estoque:salvar-pdf", async (e, nome) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: "Salvar PDF",
    defaultPath: path.join(app.getPath("documents"), nomeSeguro(nome) + ".pdf"),
    filters: [{ name: "PDF", extensions: ["pdf"] }],
  });
  if (canceled || !filePath) return { ok: false, cancelado: true };
  const pdf = await e.sender.printToPDF({
    pageSize: "A4",
    printBackground: true,
    preferCSSPageSize: true, // usa o @page do styles.css (margens)
  });
  await fs.writeFile(filePath, pdf);
  shell.openPath(filePath);
  return { ok: true, caminho: filePath };
});

ipcMain.handle("estoque:salvar-arquivo", async (e, nome, conteudo) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const ext = path.extname(nome).slice(1) || "csv";
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: "Salvar arquivo",
    defaultPath: path.join(app.getPath("documents"), nomeSeguro(nome)),
    filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
  });
  if (canceled || !filePath) return { ok: false, cancelado: true };
  await fs.writeFile(filePath, conteudo, "utf8");
  return { ok: true, caminho: filePath };
});

// Link do e-mail "Redefinir senha" (estoque-corpore-sano://recuperar#access_token=...) abre este app
const ESQUEMA = "estoque-corpore-sano";
let janela = null;
let linkPendente = process.argv.find((a) => a.startsWith(ESQUEMA + ":")) || null;

function entregarLink(url) {
  if (!url) return;
  if (!janela || janela.webContents.isLoading()) { linkPendente = url; return; }
  const js = JSON.stringify(url);
  janela.webContents.executeJavaScript(
    `window.__estoqueLinkPendente = ${js}; window.dispatchEvent(new CustomEvent("estoque-link", { detail: ${js} }));`,
  ).catch(() => {});
  if (janela.isMinimized()) janela.restore();
  janela.focus();
}

// uma janela só: se o app já está aberto, o link vai para ele
const primeiraInstancia = app.requestSingleInstanceLock();
if (!primeiraInstancia) {
  app.quit();
} else {
  app.on("second-instance", (_e, argv) => {
    const url = argv.find((a) => a.startsWith(ESQUEMA + ":"));
    if (url) entregarLink(url);
    else if (janela) { if (janela.isMinimized()) janela.restore(); janela.focus(); }
  });
}
app.on("open-url", (e, url) => { e.preventDefault(); entregarLink(url); }); // macOS

if (process.defaultApp && process.argv.length >= 2) {
  app.setAsDefaultProtocolClient(ESQUEMA, process.execPath, [path.resolve(process.argv[1])]);
} else {
  app.setAsDefaultProtocolClient(ESQUEMA);
}

function criarJanela() {
  const win = new BrowserWindow({
    width: 1366,
    height: 860,
    minWidth: 900,
    minHeight: 600,
    title: "Estoque - Corpore Sano Esportes",
    webPreferences: {
      contextIsolation: true, nodeIntegration: false, sandbox: true,
      preload: path.join(__dirname, "preload.cjs"),
    },
  });
  janela = win;
  win.on("closed", () => { janela = null; });
  win.webContents.on("did-finish-load", () => {
    if (linkPendente) { const u = linkPendente; linkPendente = null; entregarLink(u); }
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    win.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    win.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  }

  // F12 / Ctrl+Shift+I abrem as ferramentas de diagnóstico
  win.webContents.on("before-input-event", (_e, input) => {
    if (input.type === "keyDown" && (input.key === "F12" || (input.control && input.shift && input.key.toLowerCase() === "i"))) {
      win.webContents.toggleDevTools();
    }
  });

  // Se a página não carregar ou travar, avisa em vez de ficar em branco
  win.webContents.on("did-fail-load", (_e, codigo, descricao, url) => {
    dialog.showErrorBox("Erro ao abrir o sistema", `Não foi possível carregar ${url}
${codigo} - ${descricao}`);
  });
  win.webContents.on("render-process-gone", (_e, detalhes) => {
    dialog.showErrorBox("Erro no sistema", `A tela parou de responder (${detalhes.reason}). Feche e abra novamente.`);
  });

  // links externos abrem no navegador padrão
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });
}

Menu.setApplicationMenu(null);
app.whenReady().then(() => {
  if (!primeiraInstancia) return;
  criarJanela();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) criarJanela();
  });
});
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
