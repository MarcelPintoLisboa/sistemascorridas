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

if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
  console.error('Defina a chave antes:  $env:ANTHROPIC_API_KEY="sk-ant-..."   (crie em https://platform.claude.com/settings/keys)');
  process.exit(1);
}

// agente: frontmatter YAML entre "---" + corpo em markdown = instruções (system)
const md = fs.readFileSync(arq("claude/agents/assistente-estoque.md"), "utf8").replace(/\r\n/g, "\n");
const m = md.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
if (!m) throw new Error("claude/agents/assistente-estoque.md sem cabeçalho --- ... ---");
const def = YAML.parse(m[1]);
const system = (def.system ?? m[2]).trim();
const amb = YAML.parse(fs.readFileSync(arq("claude/environments/estoque-assistente.yaml"), "utf8"));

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

  const dados = { name: def.name, description: def.description ?? null, model: def.model, system, tools: def.tools ?? [] };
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
  else if (e instanceof Anthropic.AuthenticationError) console.error("Chave da Anthropic inválida. Confira a ANTHROPIC_API_KEY.");
  else if (e instanceof Anthropic.PermissionDeniedError) console.error(`Sem permissão: ${e.message}`);
  else if (e instanceof Anthropic.APIError) console.error(`Erro da Anthropic (${e.status}): ${e.message}`);
  else console.error(e);
  process.exit(1);
}
