// Cria (ou atualiza) o agente do Assistente IA na Anthropic, sem precisar do `ant`.
//
//   PowerShell:  $env:ANTHROPIC_API_KEY="sk-ant-..."; npm run claude:agente
//
// Lê claude/agents/assistente-estoque.md (modelo, ferramentas e instruções) e
// claude/environments/estoque-assistente.yaml, cria o ambiente e o agente e grava os IDs
// em claude/ids-agente.json. Rodar de novo atualiza o agente (nova versão) com o .md atual.
// No fim mostra os dois IDs para cadastrar no Supabase.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import YAML from "yaml";

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const arq = (p) => path.join(raiz, p);
const ARQ_IDS = arq("claude/ids-agente.json");

// a chave também pode ficar no arquivo .env.local (ignorado pelo git; o Vite só expõe variáveis VITE_):
//   ANTHROPIC_API_KEY=sk-ant-...
const ARQ_LOCAL = arq(".env.local");
if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN && fs.existsSync(ARQ_LOCAL)) {
  const linha = fs.readFileSync(ARQ_LOCAL, "utf8").split(/\r?\n/).find((l) => /^\s*ANTHROPIC_API_KEY\s*=/.test(l));
  const valor = linha?.split("=").slice(1).join("=").trim().replace(/^["']|["']$/g, "");
  if (valor && !/COLE-A-CHAVE/i.test(valor)) process.env.ANTHROPIC_API_KEY = valor;
}

// agente: frontmatter YAML entre "---" + corpo em markdown = instruções (system)
const md = fs.readFileSync(arq("claude/agents/assistente-estoque.md"), "utf8").replace(/\r\n/g, "\n");
const m = md.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
if (!m) throw new Error("claude/agents/assistente-estoque.md sem cabeçalho --- ... ---");
const def = YAML.parse(m[1]);
const system = (def.system ?? m[2]).trim();
const amb = YAML.parse(fs.readFileSync(arq("claude/environments/estoque-assistente.yaml"), "utf8"));
const dados = { name: def.name, description: def.description ?? null, model: def.model, system, tools: def.tools ?? [] };

// cópia da definição para a Edge Function (ela cria o agente sozinha se ainda não existir)
fs.writeFileSync(arq("supabase/functions/estoque-assistente/agente.json"), JSON.stringify(dados, null, 2) + "\n");
if (process.argv.includes("--so-json")) {
  console.log("supabase/functions/estoque-assistente/agente.json atualizado.");
  process.exit(0);
}

if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
  console.error('Coloque a chave no arquivo .env.local (linha  ANTHROPIC_API_KEY=sk-ant-...)  ou defina  $env:ANTHROPIC_API_KEY="sk-ant-..."   (crie em https://platform.claude.com/settings/keys)');
  process.exit(1);
}

const client = new Anthropic();
const ids = fs.existsSync(ARQ_IDS) ? JSON.parse(fs.readFileSync(ARQ_IDS, "utf8")) : {};
const salvar = () => fs.writeFileSync(ARQ_IDS, JSON.stringify(ids, null, 2) + "\n");

try {
  if (!ids.environment_id) {
    const env = await client.beta.environments.create({ name: amb.name, config: amb.config });
    ids.environment_id = env.id;
    salvar(); // guarda já, para não criar outro ambiente se o passo seguinte falhar
    console.log(`Ambiente criado: ${env.id}`);
  } else {
    console.log(`Ambiente já existe: ${ids.environment_id}`);
  }

  if (!ids.agent_id) {
    // a Edge Function pode já ter criado o agente (mesmo nome) na primeira pergunta
    for await (const a of client.beta.agents.list()) if (a.name === dados.name) { ids.agent_id = a.id; break; }
  }
  if (!ids.agent_id) {
    const agente = await client.beta.agents.create(dados);
    ids.agent_id = agente.id;
    console.log(`Agente criado: ${agente.id} (versão ${agente.version})`);
  } else {
    const atual = await client.beta.agents.retrieve(ids.agent_id);
    const agente = await client.beta.agents.update(ids.agent_id, { ...dados, version: atual.version });
    console.log(`Agente atualizado: ${agente.id} (versão ${agente.version})`);
  }

  salvar();
  console.log(`\nIDs gravados em claude/ids-agente.json. Cadastre no Supabase (Edge Functions > Secrets):`);
  console.log(`  ESTOQUE_ASSISTENTE_AGENT_ID        = ${ids.agent_id}`);
  console.log(`  ESTOQUE_ASSISTENTE_ENVIRONMENT_ID  = ${ids.environment_id}`);
  console.log(`  ANTHROPIC_API_KEY                  = (a mesma chave sk-ant-... usada aqui)`);
} catch (e) {
  if (/credit balance/i.test(String(e?.message))) console.error("A conta da Anthropic está sem créditos. Compre créditos em https://platform.claude.com/settings/billing e rode de novo.");
  else if (e instanceof Anthropic.AuthenticationError) {
    const k = process.env.ANTHROPIC_API_KEY ?? process.env.ANTHROPIC_AUTH_TOKEN ?? "";
    console.error(`Chave da Anthropic inválida (${e.status}): ${e.message}`);
    console.error(`Chave usada começa com "${k.slice(0, 12)}" e tem ${k.length} caracteres (chave de API do Console começa com "sk-ant-api03-").`);
  }
  else if (e instanceof Anthropic.PermissionDeniedError) console.error(`Sem permissão: ${e.message}`);
  else if (e instanceof Anthropic.APIError) console.error(`Erro da Anthropic (${e.status}): ${e.message}`);
  else console.error(e);
  process.exit(1);
}
