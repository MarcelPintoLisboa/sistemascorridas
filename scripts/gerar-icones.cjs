// Gera os ícones e o splash dos instaladores (APK, IPA e Windows).
//
//   npm run icones
//
// Usa o logo oficial em public/logo.png (fundo branco, logo centralizado).
// Se ele não existir, usa o ícone provisório assets/icon.svg.
const fs = require("fs");
const path = require("path");
const { Resvg } = require("@resvg/resvg-js");

const raiz = path.join(__dirname, "..");
const arq = (p) => path.join(raiz, p);
const logoPng = arq("public/logo.png");

function png(svg, largura, destino) {
  const out = new Resvg(svg, { fitTo: { mode: "width", value: largura }, font: { loadSystemFonts: true } }).render().asPng();
  fs.mkdirSync(path.dirname(arq(destino)), { recursive: true });
  fs.writeFileSync(arq(destino), out);
  console.log(`  ${destino} (${largura}px)`);
}

/** tamanho (largura x altura) de um PNG, lido do cabeçalho */
function tamanhoPng(buf) {
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

const svg = (lado, conteudo) => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${lado} ${lado}">${conteudo}</svg>`;

if (fs.existsSync(logoPng)) {
  console.log("Usando o logo oficial public/logo.png");
  const buf = fs.readFileSync(logoPng);
  const { w, h } = tamanhoPng(buf);
  const href = `data:image/png;base64,${buf.toString("base64")}`;
  /** logo centralizado ocupando no máximo "ocupa" do lado */
  const logo = (lado, ocupa) => {
    const esc = Math.min((lado * ocupa) / w, (lado * ocupa) / h);
    const lw = w * esc, lh = h * esc;
    return `<image xlink:href="${href}" href="${href}" x="${(lado - lw) / 2}" y="${(lado - lh) / 2}" width="${lw}" height="${lh}"/>`;
  };
  const branco = (lado, rx = 0) => `<rect width="${lado}" height="${lado}" rx="${rx}" fill="#ffffff"/>`;

  png(svg(1024, branco(1024) + logo(1024, 0.84)), 1024, "assets/icon-only.png");          // iOS / base
  png(svg(1024, branco(1024, 200) + logo(1024, 0.84)), 512, "build/icon.png");              // Windows
  png(svg(1024, branco(1024, 200) + logo(1024, 0.84)), 512, "public/icon.png");             // navegador
  png(svg(1024, logo(1024, 0.62)), 1024, "assets/icon-foreground.png");                     // Android (área segura)
  png(svg(1024, branco(1024)), 1024, "assets/icon-background.png");
  png(svg(2732, branco(2732) + logo(2732, 0.45)), 2732, "assets/splash.png");
  png(svg(2732, branco(2732) + logo(2732, 0.45)), 2732, "assets/splash-dark.png");
} else {
  console.log("public/logo.png não encontrado: usando o ícone provisório assets/icon.svg");
  const base = fs.readFileSync(arq("assets/icon.svg"), "utf8");
  const marca = base.slice(base.indexOf('<g id="marca">'), base.lastIndexOf("</svg>")).trim();
  const defs = base.match(/<defs>[\s\S]*?<\/defs>/)[0];
  png(base, 1024, "assets/icon-only.png");
  png(base, 512, "build/icon.png");
  png(base, 512, "public/icon.png");
  png(svg(1024, `<g transform="translate(512 512) scale(.66) translate(-512 -512)">${marca}</g>`), 1024, "assets/icon-foreground.png");
  png(svg(1024, `${defs}<rect width="1024" height="1024" fill="url(#fundo)"/>`), 1024, "assets/icon-background.png");
  const splash = svg(2732, `${defs}<rect width="2732" height="2732" fill="url(#fundo)"/><g transform="translate(1366 1366) scale(1.1) translate(-512 -512)">${marca}</g>`);
  png(splash, 2732, "assets/splash.png");
  png(splash, 2732, "assets/splash-dark.png");
}
console.log("Pronto. Faça commit dos arquivos e rode o workflow para gerar os instaladores.");
