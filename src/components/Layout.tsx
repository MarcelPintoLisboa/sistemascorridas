import { useState, type ComponentType } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import {
  BarChart3, Boxes, ChevronDown, ClipboardList, FileText, FolderOpen, History, LayoutDashboard, LogOut, MapPin, Menu,
  MessageSquare, ScrollText, Settings, ShieldCheck, Tags, X,
} from "lucide-react";
import { useAuth } from "../auth/AuthProvider";
import { Logo } from "./Logo";

interface Item { para: string; rotulo: string; icone: ComponentType<{ size?: number }>; fim?: boolean; ok: boolean }
interface Grupo { id: string; rotulo: string; icone: ComponentType<{ size?: number }>; itens: Item[] }
type Entrada = Item | Grupo;
const ehGrupo = (e: Entrada): e is Grupo => "itens" in e;

export function Layout() {
  const { usuario, perfil, isAdminGeral, pode, sair } = useAuth();
  const [aberto, setAberto] = useState(false);
  const { pathname } = useLocation();

  const menu: Entrada[] = [
    { para: "/", rotulo: "Painel", icone: LayoutDashboard, fim: true, ok: true },
    { para: "/projetos", rotulo: "Projetos", icone: ClipboardList, ok: true },
    { para: "/movimentacoes", rotulo: "Movimentações", icone: History, ok: true },
    { para: "/assistente", rotulo: "Assistente IA", icone: MessageSquare, ok: pode("assistente:usar") },
    {
      id: "cadastros", rotulo: "Cadastros", icone: FolderOpen, itens: [
        { para: "/materiais", rotulo: "Materiais", icone: Boxes, ok: true },
        { para: "/categorias", rotulo: "Categorias", icone: Tags, ok: true },
        { para: "/enderecos", rotulo: "Endereços", icone: MapPin, ok: true },
      ],
    },
    {
      // só o administrador: as permissões abaixo ficam apenas no perfil Administrador (e no admin geral)
      id: "admin", rotulo: "Administração", icone: ShieldCheck, itens: [
        { para: "/indicadores", rotulo: "Indicadores", icone: BarChart3, ok: pode("relatorios:ver") },
        { para: "/relatorios", rotulo: "Relatórios", icone: FileText, ok: pode("relatorios:ver") },
        { para: "/acesso", rotulo: "Controle de acesso", icone: ShieldCheck, ok: pode("acesso:gerenciar") },
        { para: "/logs", rotulo: "Logs", icone: ScrollText, ok: pode("logs:ver") },
      ],
    },
    { para: "/configuracoes", rotulo: "Configurações", icone: Settings, ok: true },
  ];

  // grupo aberto: o que contém a tela atual começa aberto; o usuário abre/fecha clicando
  const grupoAtual = menu.find((e) => ehGrupo(e) && e.itens.some((i) => pathname.startsWith(i.para))) as Grupo | undefined;
  const [abertos, setAbertos] = useState<Record<string, boolean>>(() => (grupoAtual ? { [grupoAtual.id]: true } : {}));
  const alternar = (id: string) => setAbertos((a) => ({ ...a, [id]: !a[id] }));

  const link = ({ para, rotulo, icone: Icone, fim }: Item, sub = false) => (
    <NavLink key={para} to={para} end={fim} className={sub ? "sub" : undefined} onClick={() => setAberto(false)}>
      <Icone size={18} /> {rotulo}
    </NavLink>
  );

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
          {menu.map((e) => {
            if (!ehGrupo(e)) return e.ok ? link(e) : null;
            const visiveis = e.itens.filter((i) => i.ok);
            if (visiveis.length === 0) return null;
            const Icone = e.icone;
            const ativo = visiveis.some((i) => pathname.startsWith(i.para));
            const exp = abertos[e.id] ?? false;
            return (
              <div key={e.id} className="menu-grupo">
                <button type="button" className={`menu-grupo-titulo ${ativo ? "contem-ativo" : ""}`} aria-expanded={exp} onClick={() => alternar(e.id)}>
                  <Icone size={18} /> {e.rotulo}
                  <ChevronDown size={16} className={`seta ${exp ? "girada" : ""}`} />
                </button>
                {exp && visiveis.map((i) => link(i, true))}
              </div>
            );
          })}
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
