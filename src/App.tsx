import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import type { ReactNode } from "react";
import { AuthProvider, useAuth, type Permissao } from "./auth/AuthProvider";
import { Layout } from "./components/Layout";
import { Login, SemAcesso } from "./pages/Login";
import { Dashboard } from "./pages/Dashboard";
import { Materiais } from "./pages/Materiais";
import { MaterialForm } from "./pages/MaterialForm";
import { MaterialDetalhe } from "./pages/MaterialDetalhe";
import { Projetos } from "./pages/Projetos";
import { ProjetoDetalhe } from "./pages/ProjetoDetalhe";
import { Movimentacoes } from "./pages/Movimentacoes";
import { Logs } from "./pages/Logs";
import { Usuarios } from "./pages/Usuarios";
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
        <Route path="relatorios" element={<Relatorios />} />
        <Route path="assistente" element={<Assistente />} />
        <Route path="usuarios" element={<Exige permissao="admin"><Usuarios /></Exige>} />
        <Route path="logs" element={<Exige permissao="admin"><Logs /></Exige>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

// HashRouter: funciona em file:// (Electron) e dentro do app Android/iOS (Capacitor)
export default function App() {
  return (
    <AuthProvider>
      <HashRouter>
        <Rotas />
      </HashRouter>
    </AuthProvider>
  );
}
