const { app, BrowserWindow, shell, Menu, dialog } = require("electron");
const path = require("path");

function criarJanela() {
  const win = new BrowserWindow({
    width: 1366,
    height: 860,
    minWidth: 900,
    minHeight: 600,
    title: "Estoque - Corpore Sano Esportes",
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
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
  criarJanela();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) criarJanela();
  });
});
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
