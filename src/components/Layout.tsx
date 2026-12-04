import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { BarChart3, Boxes, ClipboardList, History, LayoutDashboard, LogOut, Menu, MessageSquare, ScrollText, Users, X } from "lucide-react";
import { useAuth } from "../auth/AuthProvider";
import { NOME_PAPEL } from "../lib/format";
import { Logo } from "./Logo";

export function Layout() {
  const { perfil, pode, sair } = useAuth();
  const [aberto, setAberto] = useState(false);

  const itens = [
    { para: "/", rotulo: "Painel", icone: LayoutDashboard, fim: true },
    { para: "/projetos", rotulo: "Projetos", icone: ClipboardList },
    { para: "/materiais", rotulo: "Materiais", icone: Boxes },
    { para: "/movimentacoes", rotulo: "Movimentações", icone: History },
    { para: "/relatorios", rotulo: "Relatórios", icone: BarChart3 },
    { para: "/assistente", rotulo: "Assistente IA", icone: MessageSquare },
    ...(pode("admin")
      ? [
          { para: "/usuarios", rotulo: "Usuários", icone: Users },
          { para: "/logs", rotulo: "Logs", icone: ScrollText },
        ]
      : []),
  ];

  return (
    <div className="app">
      <header className="topo-mobile">
        <button className="btn-icone" onClick={() => setAberto(true)} aria-label="Menu"><Menu /></button>
        <Logo className="logo-mobile" />
      </header>
      <aside className={`lateral ${aberto ? "aberta" : ""}`}>
        <div className="marca">
          <Logo className="logo" />
          <button className="btn-icone so-mobile" onClick={() => setAberto(false)} aria-label="Fechar"><X /></button>
        </div>
        <nav>
          {itens.map(({ para, rotulo, icone: Icone, fim }) => (
            <NavLink key={para} to={para} end={fim} onClick={() => setAberto(false)}>
              <Icone size={18} /> {rotulo}
            </NavLink>
          ))}
        </nav>
        <div className="usuario">
          <div>
            <strong>{perfil?.nome}</strong>
            <small>{perfil ? NOME_PAPEL[perfil.papel] : ""}</small>
          </div>
          <button className="btn-icone" onClick={sair} title="Sair"><LogOut size={18} /></button>
        </div>
      </aside>
      {aberto && <div className="lateral-fundo" onClick={() => setAberto(false)} />}
      <main className="conteudo">
        <Outlet />
      </main>
    </div>
  );
}
