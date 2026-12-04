import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import type { ReactNode } from "react";
import { AuthProvider, useAuth } from "./auth/AuthProvider";
import type { Permissao } from "./lib/permissoes";
import { Layout } from "./components/Layout";
import { ConfiguracaoAusente, ErroGeral } from "./components/ErroGeral";
import { supabaseConfigurado } from "./lib/supabase";
import { Login } from "./pages/Login";
import { RecuperarSenha } from "./pages/RecuperarSenha";
import { ForcePasswordChange } from "./components/ForcePasswordChange";
import { Dashboard } from "./pages/Dashboard";
import { Materiais } from "./pages/Materiais";
import { MaterialForm } from "./pages/MaterialForm";
import { MaterialDetalhe } from "./pages/MaterialDetalhe";
import { Projetos } from "./pages/Projetos";
import { ProjetoDetalhe } from "./pages/ProjetoDetalhe";
import { Movimentacoes } from "./pages/Movimentacoes";
import { Logs } from "./pages/Logs";
import { Configuracoes } from "./pages/Configuracoes";
import { Enderecos } from "./pages/Enderecos";
import { ControleAcesso } from "./pages/ControleAcesso";
import { Assistente } from "./pages/Assistente";
import { Relatorios } from "./pages/Relatorios";
import { Categorias } from "./pages/Categorias";

function Exige({ permissao, children }: { permissao: Permissao; children: ReactNode }) {
  const { pode } = useAuth();
  return pode(permissao) ? <>{children}</> : <Navigate to="/" replace />;
}

function Rotas() {
  const { session, usuario, carregando, recuperacao, novaSenhaPorLink } = useAuth();
  if (carregando) return <div className="carregando">Carregando...</div>;
  // "Esqueci minha senha": fica na tela do código até a senha nova ser salva
  if (novaSenhaPorLink) return <RecuperarSenha porLink />;
  if (recuperacao !== null) return <RecuperarSenha />;
  // sem sessão, ou conta ainda carregando/recusada (o aviso aparece no login)
  if (!session || !usuario) return session ? <div className="carregando">Carregando...</div> : <Login />;
  // 1º acesso com senha provisória
  if (usuario.trocar_senha) return <ForcePasswordChange />;

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="materiais" element={<Materiais />} />
        <Route path="materiais/novo" element={<Exige permissao="materiais:editar"><MaterialForm /></Exige>} />
        <Route path="materiais/:id" element={<MaterialDetalhe />} />
        <Route path="materiais/:id/editar" element={<Exige permissao="materiais:editar"><MaterialForm /></Exige>} />
        <Route path="projetos" element={<Projetos />} />
        <Route path="projetos/:id" element={<ProjetoDetalhe />} />
        <Route path="movimentacoes" element={<Movimentacoes />} />
        <Route path="relatorios" element={<Exige permissao="relatorios:ver"><Relatorios /></Exige>} />
        <Route path="indicadores" element={<Exige permissao="relatorios:ver"><Relatorios modo="indicadores" /></Exige>} />
        <Route path="categorias" element={<Categorias />} />
        <Route path="assistente" element={<Exige permissao="assistente:usar"><Assistente /></Exige>} />
        <Route path="acesso" element={<Exige permissao="acesso:gerenciar"><ControleAcesso /></Exige>} />
        <Route path="logs" element={<Exige permissao="logs:ver"><Logs /></Exige>} />
        <Route path="configuracoes" element={<Configuracoes />} />
        <Route path="enderecos" element={<Enderecos />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

// HashRouter: funciona em file:// (Electron) e dentro do app Android/iOS (Capacitor)
export default function App() {
  if (!supabaseConfigurado) return <ConfiguracaoAusente />;
  return (
    <ErroGeral>
      <AuthProvider>
        <HashRouter>
          <Rotas />
        </HashRouter>
      </AuthProvider>
    </ErroGeral>
  );
}
