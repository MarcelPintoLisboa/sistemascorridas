/** Permissões que podem ser marcadas em cada perfil (Controle de acesso > Perfis) */
export const PERMISSOES = [
  { chave: "materiais:editar", nome: "Cadastrar materiais", descricao: "Criar e editar materiais, fotos e preços", grupo: "Cadastros" },
  { chave: "projetos:editar", nome: "Gerenciar projetos", descricao: "Criar/editar projetos e a demanda de materiais", grupo: "Cadastros" },
  { chave: "projetos:excluir", nome: "Excluir projetos", descricao: "Excluir projetos sem movimentações", grupo: "Cadastros" },
  { chave: "movimentar", nome: "Saída / retorno / perda", descricao: "Registrar movimentações nos projetos", grupo: "Estoque" },
  { chave: "estoque:ajustar", nome: "Entrada / baixa / ajuste", descricao: "Alterar o estoque fora dos projetos", grupo: "Estoque" },
  { chave: "relatorios:ver", nome: "Relatórios e indicadores", descricao: "Relatórios, indicadores e volume financeiro", grupo: "Gestão" },
  { chave: "assistente:usar", nome: "Assistente IA", descricao: "Fazer perguntas ao assistente", grupo: "Gestão" },
  { chave: "logs:ver", nome: "Logs de auditoria", descricao: "Ver quem alterou o quê no sistema", grupo: "Administração" },
  { chave: "acesso:gerenciar", nome: "Controle de acesso", descricao: "Gerenciar usuários e perfis", grupo: "Administração" },
] as const;

export type Permissao = (typeof PERMISSOES)[number]["chave"];
