const { app, BrowserWindow, shell, Menu, dialog } = require("electron");
const path = require("path");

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
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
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
