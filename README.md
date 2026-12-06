# Estoque Corpore Sano

Controle de entradas e saídas de equipamentos por **projeto** (cada corrida).
Uma única base de código React + TypeScript roda como:

- **Desktop** (Windows/macOS/Linux) via Electron
- **Android e iOS** via Capacitor
- **Navegador** (PWA)

Backend: **Supabase** (o mesmo banco dos outros sistemas). Todas as tabelas, views e funções usam o prefixo `estoque_`.

## Funcionalidades

- **Login e controle de acesso** (validado no banco via RLS, não só na tela):
  - `estoque_usuarios`: cadastro de quem tem acesso (nome, e-mail, telefone, cidade, `trocar_senha` etc.), ligado ao login do Supabase Auth pelo `user_id`.
  - `estoque_perfis`: os perfis e as permissões de cada um, editáveis na tela **Controle de acesso** (matriz de permissões e aba "Quem acessa o quê").
  - Perfis iniciais: Administrador (tudo), Gestor, Operador e Consulta.
  - **Menu**: *Cadastros* (materiais, categorias, endereços) e *Administração* (indicadores, relatórios, controle de acesso e logs; por padrão só o perfil Administrador vê).
- **Cadastro de endereços** (depósitos e locais de evento, com busca pelo CEP): o projeto escolhe o local do evento e o material escolhe o depósito; as telas mostram o endereço completo e o link do mapa.
- **Cadastro de materiais com fotos** (câmera do celular ou galeria; compressão automática; bucket privado).
- **Projetos (corridas)** com demanda de materiais. Ao adicionar um material, o sistema mostra quanto fica **livre** no estoque.
- **Saída / retorno / perda** item a item ou em lote ("Enviar tudo" / "Retornar tudo"). Os saldos são atualizados de forma atômica no banco e **aparecem ao vivo** em todas as telas abertas (Supabase Realtime).
- Saldos por material: total, no estoque, em uso, reservado, livre.
- Não é possível finalizar um projeto com material pendente de retorno.
- **Movimentações**: quem, quando, quanto, qual projeto, e o saldo depois de cada uma (com exportação CSV).
- **Logs de auditoria**: toda criação, alteração e exclusão, além de logins, criação de usuários e perguntas ao assistente.
- **Assistente IA (Claude)**: perguntas em linguagem natural sobre estoque, projetos e movimentações. Somente leitura, e respeita o perfil de quem pergunta.

## 1. Banco de dados (Supabase)

No **SQL Editor** do projeto `gchvpknsxvxozbfmsplf`, rode em ordem:

1. `supabase/migrations/20261204000000_estoque_inicial.sql`
2. `supabase/migrations/20261204000100_estoque_assistente.sql`
3. `supabase/migrations/20261204000200_estoque_valores_relatorios.sql`
4. `supabase/migrations/20261204000300_estoque_controle_acesso.sql`
5. `supabase/migrations/20261204000400_estoque_usuarios.sql`
6. `supabase/migrations/20261204000500_estoque_definir_senha.sql`
7. `supabase/migrations/20261204000600_estoque_enderecos.sql`
8. `supabase/migrations/20261204000700_estoque_valor_projeto.sql`
9. `supabase/migrations/20261204000800_estoque_enderecos_uso.sql`

Os scripts só criam objetos `estoque_*`, o bucket `estoque-materiais` e políticas próprias. Não alteram tabelas dos outros sistemas.

### Autenticação

- **Administrador geral**: o e-mail definido em `estoque_admin_geral_email()` (hoje `mapl11@hotmail.com`) tem sempre todas as permissões. No primeiro login o cadastro dele é criado sozinho. Para trocar, edite essa função.
- **Demais usuários**: o administrador cadastra na tela **Controle de acesso** (nome, e-mail, telefone e perfil). O sistema gera uma **senha provisória** para passar à pessoa.
  - No primeiro acesso a pessoa é obrigada a criar a própria senha.
  - Se o e-mail já tiver login em outro sistema da empresa, o acesso é liberado com a mesma senha de sempre.
- **Login**: validação por campo e aviso de "e-mail não encontrado" ou "senha incorreta". Depois de 3 tentativas erradas aparece "Esqueci minha senha" (link por e-mail).
- **Esqueci minha senha** (por código): o app pede o e-mail, o Supabase manda o e-mail de recuperação e a pessoa digita o **código** no app e cria a senha nova. Para o código aparecer no e-mail, em *Authentication > Emails > Reset Password* acrescente ao modelo: `<p>Código para criar a senha nova no app: <strong>{{ .Token }}</strong></p>` (o link continua lá para os outros sistemas).
- **Face ID / digital** (app Android e iPhone): liga e desliga em **Configurações**, por aparelho. O login fica guardado no Keychain/Keystore do celular e só é usado depois da biometria. No computador o acesso é sempre com e-mail e senha.
- **Desativar** um usuário bloqueia o login no Estoque. **Excluir** apaga o cadastro e também o login, se ele foi criado só para o Estoque.

## 2. Edge Functions

```sh
supabase functions deploy estoque-assistente --project-ref gchvpknsxvxozbfmsplf
```

## 3. Assistente IA (Claude Managed Agents)

O agente (modelo, instruções e ferramentas) está em `claude/agents/assistente-estoque.md` e o ambiente em `claude/environments/estoque-assistente.yaml`. O loop do agente roda na Anthropic. As ferramentas (consultas ao estoque) rodam na Edge Function `estoque-assistente` com o token do usuário logado.

1. **Chave da Anthropic**: crie em https://platform.claude.com/settings/keys (a conta precisa de créditos).
2. **Criar o agente** (Windows, PowerShell, na pasta do projeto):
   ```powershell
   $env:ANTHROPIC_API_KEY="sk-ant-..."; npm run claude:agente
   ```
   Mostra os IDs do agente e do ambiente (gravados em `claude/ids-agente.json`).
   Alternativa com o CLI `ant`: `ant apply agents/assistente-estoque.md environments/estoque-assistente.yaml` na pasta `claude`.
3. **Publicar a função**: `npx supabase login` (uma vez) e depois `npm run assistente:publicar`.
4. **Secrets** no painel do Supabase (*Edge Functions > Secrets*): `ANTHROPIC_API_KEY`, `ESTOQUE_ASSISTENTE_AGENT_ID` e `ESTOQUE_ASSISTENTE_ENVIRONMENT_ID`.

Para mudar o comportamento do assistente, edite o `.md` e rode `npm run claude:agente` de novo (gera nova versão do agente).

Observações:
- Managed Agents está em **beta**.
- Cobra o tempo de sessão além dos tokens.
- Guarda o histórico das conversas na Anthropic até que sejam apagadas.

## 4. App

```sh
cp .env.example .env    # preencha VITE_SUPABASE_ANON_KEY (Project Settings > API)
npm install
npm run dev             # navegador: http://localhost:5173
npm run desktop         # abre no Electron
npm run desktop:dist    # gera instalador em release/
```

Android / iOS (iOS exige macOS + Xcode):

```sh
npx cap add android     # uma vez
npx cap add ios         # uma vez
npm run android         # build + sync + abre o Android Studio
npm run ios             # build + sync + abre o Xcode
```

Para tirar fotos no celular, adicione as permissões de câmera:
- **Android**: `CAMERA` no `AndroidManifest.xml`;
- **iOS**: `NSCameraUsageDescription` e `NSPhotoLibraryUsageDescription` no `Info.plist`.

## Instaladores (GitHub Actions)

O workflow `.github/workflows/build.yml` gera o APK Android, o IPA iOS (não assinado) e o instalador Windows.
- **Antes**: cadastre os secrets `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` no repositório.
- **Rodar manualmente**: Actions > "Build instaladores" > Run workflow (os arquivos ficam em *Artifacts*).
- **Gerar uma Release**: `git tag v1.0.0 && git push origin v1.0.0`.
- **APK assinado** (Play Store): cadastre também `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` e `ANDROID_KEY_PASSWORD`.
  Sem eles, o APK é assinado com a chave fixa `.github/android/debug.keystore` (mesma assinatura em todas as versões, para atualizar por cima).

### Instalar o APK no Android (Android 8 ou mais novo)

1. Na Release do GitHub, baixe **`estoque-corpore-sano-android.apk`** pelo celular. Se baixou de *Artifacts* no Actions, vem um `.zip`: extraia antes.
2. Abra o arquivo. Quando o Android pedir, permita **"Instalar apps desconhecidos"** para o navegador ou o gerenciador de arquivos usado.
3. Se o **Play Protect** avisar "App não verificado/desconhecido": toque em **Mais detalhes → Instalar mesmo assim**. Se bloquear, abra a Play Store → foto do perfil → **Play Protect → ⚙ → desative "Verificar apps"** só durante a instalação.
4. **Xiaomi/Redmi/POCO**: em Configurações → Privacidade/Segurança, permita a instalação e desligue a "verificação de segurança" ao instalar.
5. **"App não instalado" / "conflita com um pacote existente"**: desinstale a versão antiga do app e instale de novo. Isso acontece uma única vez, ao passar para a versão 1.4.1 (que trocou para a assinatura fixa).

### Instalar no Mac (macOS 12 ou mais novo)

1. Na Release do GitHub, baixe o `.dmg` do seu Mac:
   - **`estoque-corpore-sano-mac-arm64.dmg`**: Macs com chip Apple (M1, M2, M3, M4). Veja em  → Sobre este Mac → "Chip".
   - **`estoque-corpore-sano-mac-x64.dmg`**: Macs com processador Intel.
2. Abra o `.dmg` e arraste **Estoque Corpore Sano** para a pasta **Aplicativos**.
3. Na primeira vez, o Mac avisa que não pode verificar o desenvolvedor (o app não é notarizado pela Apple). Clique em **OK**, abra **Ajustes do Sistema → Privacidade e Segurança**, role até o aviso do app e clique em **Abrir Mesmo Assim**. Nas próximas vezes abre direto.
4. Se aparecer **"está danificado e não pode ser aberto"**, abra o Terminal e rode:
   `xattr -cr "/Applications/Estoque Corpore Sano.app"`. Depois abra de novo.
5. Para atualizar, baixe o `.dmg` da versão nova e arraste por cima (substituir).

- **Mac sem avisos** (assinado e notarizado): exige conta Apple Developer (US$ 99/ano) e os certificados nos secrets do repositório.
- **iOS**: instalar no iPhone ou publicar na App Store exige conta Apple Developer e assinatura.

## Identidade visual

- **Logo**: salve como `public/logo.png`. Ela aparece no login, no menu e como ícone.
- **Ícone do app** (APK, IPA e Windows): salve o logo oficial em `public/logo.png` e rode `npm run icones`. Ele gera `build/icon.png` (Windows), `public/icon.png` e os arquivos de `assets/` (o workflow aplica no Android/iOS com `@capacitor/assets`). Sem o logo, usa o ícone provisório `assets/icon.svg`.
- **Cores**: o bloco `TEMA` no topo de `src/styles.css` (`--cor`, `--cor-esc`, `--cor-clara`, `--lateral`).

## Estrutura

```
src/
  auth/AuthProvider.tsx     sessão, conta (estoque_minha_conta), perfil e permissões
  lib/                      supabase, tipos, realtime, fotos, formatação
  components/               layout, modais, badges
  pages/                    telas
supabase/migrations/        SQL (tabelas estoque_*, RLS, funções, views, storage)
supabase/functions/         estoque-assistente
claude/                     definição do agente Claude (ant apply)
electron/main.cjs           app desktop
capacitor.config.ts         app Android/iOS
```
