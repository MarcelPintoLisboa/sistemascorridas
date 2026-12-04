import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import type { ReactNode } from "react";
import { AuthProvider, useAuth } from "./auth/AuthProvider";
import type { Permissao } from "./lib/permissoes";
import { Layout } from "./components/Layout";
import { ConfiguracaoAusente, ErroGeral } from "./components/ErroGeral";
import { supabaseConfigurado } from "./lib/supabase";
import { Login, SemAcesso } from "./pages/Login";
import { Dashboard } from "./pages/Dashboard";
import { Materiais } from "./pages/Materiais";
import { MaterialForm } from "./pages/MaterialForm";
import { MaterialDetalhe } from "./pages/MaterialDetalhe";
import { Projetos } from "./pages/Projetos";
import { ProjetoDetalhe } from "./pages/ProjetoDetalhe";
import { Movimentacoes } from "./pages/Movimentacoes";
import { Logs } from "./pages/Logs";
import { ControleAcesso } from "./pages/ControleAcesso";
import { Assistente } from "./pages/Assistente";
import { Relatorios } from "./pages/Relatorios";

function Exige({ permissao, children }: { permissao: Permissao; children: ReactNode }) {
  const { pode } = useAuth();
  return pode(permissao) ? <>{children}</> : <Navigate to="/" replace />;
}

function Rotas() {
  const { session, perfil, carregando, sair } = useAuth();
  if (carregando) return <div className="carregando">Carregando...</div>;
  if (!session) return <Login />;
  if (!perfil) return <SemAcesso sair={sair} />;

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
        <Route path="assistente" element={<Exige permissao="assistente:usar"><Assistente /></Exige>} />
        <Route path="acesso" element={<Exige permissao="acesso:gerenciar"><ControleAcesso /></Exige>} />
        <Route path="logs" element={<Exige permissao="logs:ver"><Logs /></Exige>} />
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
