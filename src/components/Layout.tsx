import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { BarChart3, Boxes, ClipboardList, History, LayoutDashboard, LogOut, MapPin, Menu, MessageSquare, ScrollText, Settings, ShieldCheck, X } from "lucide-react";
import { useAuth } from "../auth/AuthProvider";
import { Logo } from "./Logo";

export function Layout() {
  const { usuario, perfil, isAdminGeral, pode, sair } = useAuth();
  const [aberto, setAberto] = useState(false);

  const itens = [
    { para: "/", rotulo: "Painel", icone: LayoutDashboard, fim: true, ok: true },
    { para: "/projetos", rotulo: "Projetos", icone: ClipboardList, ok: true },
    { para: "/materiais", rotulo: "Materiais", icone: Boxes, ok: true },
    { para: "/movimentacoes", rotulo: "Movimentações", icone: History, ok: true },
    { para: "/enderecos", rotulo: "Endereços", icone: MapPin, ok: true },
    { para: "/relatorios", rotulo: "Relatórios", icone: BarChart3, ok: pode("relatorios:ver") },
    { para: "/assistente", rotulo: "Assistente IA", icone: MessageSquare, ok: pode("assistente:usar") },
    { para: "/acesso", rotulo: "Controle de acesso", icone: ShieldCheck, ok: pode("acesso:gerenciar") },
    { para: "/logs", rotulo: "Logs", icone: ScrollText, ok: pode("logs:ver") },
    { para: "/configuracoes", rotulo: "Configurações", icone: Settings, ok: true },
  ].filter((i) => i.ok);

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
            <strong>{usuario?.full_name || usuario?.email}</strong>
            <small>{isAdminGeral ? "Administrador geral" : perfil?.nome ?? ""}</small>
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
