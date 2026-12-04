import { Component, type ReactNode } from "react";

/** Mostra o erro na tela em vez de deixar o app em branco */
export class ErroGeral extends Component<{ children: ReactNode }, { erro: Error | null }> {
  state = { erro: null as Error | null };

  static getDerivedStateFromError(erro: Error) {
    return { erro };
  }

  render() {
    if (!this.state.erro) return this.props.children;
    return (
      <div className="tela-login">
        <div className="cartao login">
          <h1>Ocorreu um erro</h1>
          <p>O sistema encontrou um problema inesperado.</p>
          <pre className="detalhe-log" style={{ whiteSpace: "pre-wrap" }}>{this.state.erro.message}</pre>
          <button className="btn primario grande" onClick={() => location.reload()}>Tentar novamente</button>
        </div>
      </div>
    );
  }
}

export function ConfiguracaoAusente() {
  return (
    <div className="tela-login">
      <div className="cartao login">
        <h1>Configuração ausente</h1>
        <p>Esta versão do aplicativo foi gerada sem os dados de conexão com o banco (Supabase).</p>
        <p className="ajuda">
          Cadastre os secrets <b>VITE_SUPABASE_URL</b> e <b>VITE_SUPABASE_ANON_KEY</b> no GitHub
          (Settings &gt; Secrets and variables &gt; Actions) e gere o instalador novamente.
          Para rodar localmente, preencha o arquivo <b>.env</b>.
        </p>
      </div>
    </div>
  );
}
