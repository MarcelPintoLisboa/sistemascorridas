export type StatusProjeto = "planejamento" | "em_andamento" | "finalizado" | "cancelado";
export type TipoMov = "entrada" | "saida" | "retorno" | "perda" | "baixa" | "ajuste";

/** Perfil de acesso (Administrador, Gestor...) e suas permissões */
export interface Perfil {
  id: string;
  nome: string;
  descricao: string | null;
  permissoes: string[];
}

/** Usuário com acesso ao sistema (tabela estoque_usuarios) */
export interface Usuario {
  id: string;
  user_id: string | null;
  email: string;
  full_name: string;
  perfil_id: string;
  ativo: boolean;
  phone: string | null;
  avatar_url: string | null;
  birth_date: string | null;
  gender: string | null;
  city: string | null;
  instagram: string | null;
  criado_por: string | null;
  criado_em: string;
  updated_at: string;
  trocar_senha: boolean;
  aceita_whatsapp: boolean;
  perfil?: Perfil | null;
}

export type TipoEndereco = "deposito" | "evento" | "outro";

/** Endereço cadastrado (depósitos e locais de evento) */
export interface Endereco {
  id: string;
  nome: string;
  tipo: TipoEndereco;
  cep: string | null;
  logradouro: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  cidade: string | null;
  uf: string | null;
  referencia: string | null;
  ativo: boolean;
  /** aparece no cadastro de materiais (depósito) */
  usar_materiais: boolean;
  /** aparece no cadastro de projetos (local do evento) */
  usar_projetos: boolean;
}

export interface Categoria {
  id: string;
  nome: string;
}

export interface Material {
  id: string;
  codigo: string | null;
  nome: string;
  descricao: string | null;
  categoria_id: string | null;
  unidade: string;
  quantidade_total: number;
  quantidade_disponivel: number;
  estoque_minimo: number;
  localizacao: string | null;
  endereco_id: string | null;
  valor_unitario: number | null;
  ativo: boolean;
  created_at: string;
  updated_at: string;
}

export interface MaterialVw extends Material {
  categoria_nome: string | null;
  quantidade_em_uso: number;
  quantidade_reservada: number;
  quantidade_livre: number;
  foto_principal: string | null;
  valor_total: number;
  valor_em_estoque: number;
  valor_em_uso: number;
  endereco_nome: string | null;
  endereco_texto: string | null;
}

export interface Foto {
  id: string;
  material_id: string;
  caminho: string;
  principal: boolean;
  ordem: number;
}

export interface Projeto {
  id: string;
  codigo: string | null;
  nome: string;
  descricao: string | null;
  local: string | null;
  endereco_id: string | null;
  data_evento: string | null;
  data_saida: string | null;
  data_retorno_prevista: string | null;
  responsavel_id: string | null;
  status: StatusProjeto;
  valor_contratado: number | null;
  created_at: string;
}

export interface ProjetoVw extends Projeto {
  responsavel_nome: string | null;
  endereco_nome: string | null;
  endereco_texto: string | null;
  endereco_cidade: string | null;
  endereco_uf: string | null;
  total_itens: number;
  total_solicitado: number;
  total_enviado: number;
  total_devolvido: number;
  total_perdido: number;
  total_pendente_retorno: number;
  total_a_enviar: number;
  valor_solicitado: number;
  valor_enviado: number;
  valor_pendente_retorno: number;
  valor_perdido: number;
  /** valor_contratado - valor_perdido */
  resultado: number;
}

export interface ProjetoItem {
  id: string;
  projeto_id: string;
  material_id: string;
  quantidade_solicitada: number;
  quantidade_enviada: number;
  quantidade_devolvida: number;
  quantidade_perdida: number;
  observacao: string | null;
}

export interface Movimentacao {
  id: string;
  tipo: TipoMov;
  material_id: string;
  projeto_id: string | null;
  quantidade: number;
  saldo_disponivel_apos: number | null;
  saldo_total_apos: number | null;
  observacao: string | null;
  usuario_id: string;
  usuario_nome: string | null;
  created_at: string;
  material?: { nome: string; unidade: string; codigo: string | null } | null;
  projeto?: { nome: string; codigo: string | null } | null;
}

export interface LogAuditoria {
  id: number;
  tabela: string;
  operacao: string;
  registro_id: string | null;
  dados_antigos: Record<string, unknown> | null;
  dados_novos: Record<string, unknown> | null;
  usuario_id: string | null;
  usuario_email: string | null;
  created_at: string;
}

export interface MovimentacaoVw {
  id: string;
  tipo: TipoMov;
  material_id: string;
  projeto_id: string | null;
  quantidade: number;
  valor_unitario: number | null;
  valor_total: number;
  usuario_nome: string | null;
  observacao: string | null;
  created_at: string;
  material_nome: string;
  material_codigo: string | null;
  unidade: string;
  categoria_nome: string | null;
  projeto_nome: string | null;
}
