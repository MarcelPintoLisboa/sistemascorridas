import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Download, Printer, Table2, BarChart3 } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useRealtime } from "../lib/realtime";
import { baixarCsv, imprimirPdf, podeImprimir } from "../lib/csv";
import { fmtData, fmtDataHora, fmtMoeda, fmtNum, NOME_STATUS, NOME_TIPO } from "../lib/format";
import { StatusBadge, TipoBadge } from "../components/Badges";
import { BarrasHorizontais, ColunasMensais } from "../components/Graficos";
import type { MaterialVw, MovimentacaoVw, ProjetoVw } from "../lib/types";

const hojeISO = () => new Date().toISOString().slice(0, 10);
const mesesAtras = (n: number) => {
  const d = new Date();
  d.setMonth(d.getMonth() - n, 1);
  return d.toISOString().slice(0, 10);
};
const fmtMoedaCurta = (n: number) =>
  n >= 1_000_000 ? `R$ ${(n / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi`
    : n >= 10_000 ? `R$ ${(n / 1_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`
      : fmtMoeda(n);

/** modo "indicadores": números e gráficos; modo "relatorios": tabelas com exportação CSV. */
export function Relatorios({ modo = "relatorios" }: { modo?: "relatorios" | "indicadores" }) {
  const [de, setDe] = useState(mesesAtras(5));
  const [ate, setAte] = useState(hojeISO());
  const [materiais, setMateriais] = useState<MaterialVw[]>([]);
  const [movs, setMovs] = useState<MovimentacaoVw[]>([]);
  const [projetos, setProjetos] = useState<ProjetoVw[]>([]);
  const [medida, setMedida] = useState<"valor" | "quantidade">("valor");
  const [tabelaCat, setTabelaCat] = useState(false);
  const [tabelaMes, setTabelaMes] = useState(false);

  const carregar = useCallback(async () => {
    const ini = new Date(de + "T00:00:00").toISOString();
    const fim = new Date(ate + "T23:59:59").toISOString();
    const [m, mv, p] = await Promise.all([
      supabase.from("estoque_vw_materiais").select("*").eq("ativo", true),
      supabase.from("estoque_vw_movimentacoes").select("*").gte("created_at", ini).lte("created_at", fim)
        .order("created_at", { ascending: false }).limit(10000),
      supabase.from("estoque_vw_projetos").select("*")
        .or(`status.in.(planejamento,em_andamento),and(data_evento.gte.${de},data_evento.lte.${ate})`)
        .order("data_evento", { ascending: false }),
    ]);
    setMateriais((m.data as MaterialVw[]) ?? []);
    setMovs((mv.data as MovimentacaoVw[]) ?? []);
    setProjetos((p.data as ProjetoVw[]) ?? []);
  }, [de, ate]);

  useEffect(() => { carregar(); }, [carregar]);
  useRealtime(["estoque_movimentacoes", "estoque_materiais", "estoque_projetos"], carregar);

  // ----- Indicadores -----
  const ind = useMemo(() => {
    const soma = (f: (m: MaterialVw) => number) => materiais.reduce((s, m) => s + f(m), 0);
    const perdas = movs.filter((m) => m.tipo === "perda" || m.tipo === "baixa");
    const saidas = movs.filter((m) => m.tipo === "saida");
    const retornos = movs.filter((m) => m.tipo === "retorno");
    const qtdSaida = saidas.reduce((s, m) => s + m.quantidade, 0);
    const qtdRetorno = retornos.reduce((s, m) => s + m.quantidade, 0);
    return {
      patrimonio: soma((m) => Number(m.valor_total)),
      deposito: soma((m) => Number(m.valor_em_estoque)),
      emUso: soma((m) => Number(m.valor_em_uso)),
      unidades: soma((m) => m.quantidade_total),
      valorPerdas: perdas.reduce((s, m) => s + Number(m.valor_total), 0),
      qtdPerdas: perdas.reduce((s, m) => s + m.quantidade, 0),
      abaixoMinimo: materiais.filter((m) => m.estoque_minimo > 0 && m.quantidade_disponivel <= m.estoque_minimo).length,
      semPreco: materiais.filter((m) => m.valor_unitario == null).length,
      taxaRetorno: qtdSaida ? Math.round((qtdRetorno / qtdSaida) * 100) : null,
      ocupacao: soma((m) => m.quantidade_total) ? Math.round((soma((m) => m.quantidade_em_uso) / soma((m) => m.quantidade_total)) * 100) : 0,
    };
  }, [materiais, movs]);

  // ----- Estoque por categoria -----
  const porCategoria = useMemo(() => {
    const mapa = new Map<string, { valor: number; qtd: number; itens: number }>();
    materiais.forEach((m) => {
      const k = m.categoria_nome ?? "Sem categoria";
      const a = mapa.get(k) ?? { valor: 0, qtd: 0, itens: 0 };
      a.valor += Number(m.valor_total);
      a.qtd += m.quantidade_total;
      a.itens += 1;
      mapa.set(k, a);
    });
    return [...mapa.entries()].map(([rotulo, v]) => ({ rotulo, ...v }))
      .sort((a, b) => (medida === "valor" ? b.valor - a.valor : b.qtd - a.qtd));
  }, [materiais, medida]);

  // ----- Saídas x retornos por mês -----
  const porMes = useMemo(() => {
    const meses: { chave: string; mes: string; saida: number; retorno: number }[] = [];
    const d = new Date(de + "T00:00:00");
    d.setDate(1);
    const fim = new Date(ate + "T00:00:00");
    while (d <= fim && meses.length < 36) {
      meses.push({ chave: d.toISOString().slice(0, 7), mes: d.toLocaleDateString("pt-BR", { month: "short", year: "2-digit" }), saida: 0, retorno: 0 });
      d.setMonth(d.getMonth() + 1);
    }
    const idx = new Map(meses.map((m, i) => [m.chave, i]));
    movs.forEach((m) => {
      if (m.tipo !== "saida" && m.tipo !== "retorno") return;
      const i = idx.get(m.created_at.slice(0, 7));
      if (i == null) return;
      const v = medida === "valor" ? Number(m.valor_total) : m.quantidade;
      meses[i][m.tipo] += v;
    });
    return meses;
  }, [movs, de, ate, medida]);

  // ----- Rankings -----
  const topValor = useMemo(() => [...materiais].sort((a, b) => Number(b.valor_total) - Number(a.valor_total)).slice(0, 10), [materiais]);

  const maisUsados = useMemo(() => {
    const mapa = new Map<string, { nome: string; unidade: string; saidas: number; qtd: number; valor: number; projetos: Set<string> }>();
    movs.filter((m) => m.tipo === "saida").forEach((m) => {
      const a = mapa.get(m.material_id) ?? { nome: m.material_nome, unidade: m.unidade, saidas: 0, qtd: 0, valor: 0, projetos: new Set<string>() };
      a.saidas += 1;
      a.qtd += m.quantidade;
      a.valor += Number(m.valor_total);
      if (m.projeto_id) a.projetos.add(m.projeto_id);
      mapa.set(m.material_id, a);
    });
    return [...mapa.entries()].map(([id, v]) => ({ id, ...v, nProjetos: v.projetos.size })).sort((a, b) => b.qtd - a.qtd).slice(0, 15);
  }, [movs]);

  // ----- Financeiro dos projetos (pela data do evento, sem cancelados) -----
  const fin = useMemo(() => {
    const lista = projetos.filter((p) => p.status !== "cancelado" && p.data_evento && p.data_evento >= de && p.data_evento <= ate);
    const comValor = lista.filter((p) => p.valor_contratado != null);
    const receita = comValor.reduce((s, p) => s + Number(p.valor_contratado), 0);
    const perdasProj = lista.reduce((s, p) => s + Number(p.valor_perdido), 0);
    const resultado = lista.reduce((s, p) => s + Number(p.resultado), 0);
    const meses = new Map<string, { rotulo: string; receita: number; resultado: number; n: number }>();
    lista.forEach((p) => {
      const k = p.data_evento!.slice(0, 7);
      const a = meses.get(k) ?? { rotulo: new Date(k + "-01T00:00:00").toLocaleDateString("pt-BR", { month: "short", year: "2-digit" }), receita: 0, resultado: 0, n: 0 };
      a.receita += Number(p.valor_contratado ?? 0);
      a.resultado += Number(p.resultado);
      a.n += 1;
      meses.set(k, a);
    });
    return {
      lista,
      receita,
      perdas: perdasProj,
      resultado,
      margem: receita ? Math.round((resultado / receita) * 100) : null,
      ticket: comValor.length ? receita / comValor.length : 0,
      semValor: lista.length - comValor.length,
      finalizados: lista.filter((p) => p.status === "finalizado").length,
      porMes: [...meses.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, v]) => v),
      ranking: [...comValor].sort((a, b) => Number(b.valor_contratado) - Number(a.valor_contratado)).slice(0, 10),
    };
  }, [projetos, de, ate]);

  const perdas = useMemo(() => movs.filter((m) => m.tipo === "perda" || m.tipo === "baixa"), [movs]);
  const fmtMedida = medida === "valor" ? fmtMoedaCurta : fmtNum;

  /** Um CSV com tudo o que a tela de indicadores mostra, em blocos */
  function csvIndicadores() {
    const pct = (n: number | null) => (n == null ? "" : `${n}%`);
    baixarCsv("indicadores", [
      ["Indicadores", `Período: ${fmtData(de)} a ${fmtData(ate)}`],
      [],
      ["Indicador", "Valor", "Detalhe"],
      ["Patrimônio em equipamentos (R$)", ind.patrimonio, `${ind.unidades} unidades`],
      ["No depósito (R$)", ind.deposito, ind.patrimonio ? pct(Math.round((ind.deposito / ind.patrimonio) * 100)) + " do patrimônio" : ""],
      ["Em uso nos projetos (R$)", ind.emUso, `${ind.ocupacao}% das unidades fora`],
      ["Perdas e baixas no período (R$)", ind.valorPerdas, `${ind.qtdPerdas} unidades`],
      ["Taxa de retorno no período", pct(ind.taxaRetorno), "retornado ÷ enviado"],
      ["Materiais abaixo do mínimo", ind.abaixoMinimo, ""],
      ["Materiais sem preço", ind.semPreco, ""],
      [],
      ["Projetos no período", "Valor", "Detalhe"],
      ["Receita dos projetos (R$)", fin.receita, `${fin.lista.length} projeto(s)`],
      ["Resultado (R$)", fin.resultado, "receita − perdas"],
      ["Margem", pct(fin.margem), "resultado ÷ receita"],
      ["Valor médio por projeto (R$)", fin.ticket, "projetos com valor informado"],
      ["Perdas nos projetos (R$)", fin.perdas, ""],
      ["Projetos finalizados", fin.finalizados, `de ${fin.lista.length}`],
      ["Projetos sem valor informado", fin.semValor, ""],
      [],
      ["Estoque por categoria", "Materiais", "Unidades", "Valor (R$)"],
      ...porCategoria.map((c) => [c.rotulo, c.itens, c.qtd, c.valor]),
      [],
      [`Saídas × retornos por mês (${medida === "valor" ? "R$" : "unidades"})`, "Saídas", "Retornos"],
      ...porMes.map((m) => [m.mes, m.saida, m.retorno]),
      [],
      ["Receita por mês do evento", "Projetos", "Receita (R$)", "Resultado (R$)"],
      ...fin.porMes.map((m) => [m.rotulo, m.n, m.receita, m.resultado]),
      [],
      ["Projetos de maior valor", "Data", "Valor (R$)", "Perdas (R$)", "Resultado (R$)"],
      ...fin.ranking.map((p) => [p.nome, fmtData(p.data_evento), p.valor_contratado, p.valor_perdido, p.resultado]),
    ]);
  }

  return (
    <div className="relatorios">
      <div className="cabecalho">
        <div>
          <h1>{modo === "indicadores" ? "Indicadores" : "Relatórios"}</h1>
          <p className="ajuda">Valores calculados pelo preço unitário cadastrado em cada material.</p>
        </div>
        <div className="acoes nao-imprimir">
          {modo === "indicadores" && <button className="btn" onClick={csvIndicadores}><Download size={16} /> CSV</button>}
          {podeImprimir() && <button className="btn" onClick={() => imprimirPdf(modo)}><Printer size={16} /> Imprimir / PDF</button>}
        </div>
      </div>

      <div className="filtros nao-imprimir">
        <label className="inline">De <input type="date" value={de} onChange={(e) => setDe(e.target.value)} /></label>
        <label className="inline">Até <input type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></label>
        <div className="segmentado">
          {[["3 meses", 2], ["6 meses", 5], ["12 meses", 11]].map(([r, n]) => (
            <button key={r} className={de === mesesAtras(n as number) && ate === hojeISO() ? "ativo" : ""}
              onClick={() => { setDe(mesesAtras(n as number)); setAte(hojeISO()); }}>{r}</button>
          ))}
        </div>
        {modo === "indicadores" && <div className="segmentado">
          <button className={medida === "valor" ? "ativo" : ""} onClick={() => setMedida("valor")}>R$</button>
          <button className={medida === "quantidade" ? "ativo" : ""} onClick={() => setMedida("quantidade")}>Quantidade</button>
        </div>}
      </div>

      <p className="so-imprimir">Período: {fmtData(de)} a {fmtData(ate)}</p>

      {modo === "indicadores" && (<>
      {/* Indicadores */}
      <div className="cards">
        <div className="card-num destaque"><span>Patrimônio em equipamentos</span><strong>{fmtMoedaCurta(ind.patrimonio)}</strong><small>{fmtNum(ind.unidades)} unidades</small></div>
        <div className="card-num"><span>No depósito</span><strong>{fmtMoedaCurta(ind.deposito)}</strong><small>{ind.patrimonio ? Math.round((ind.deposito / ind.patrimonio) * 100) : 0}% do patrimônio</small></div>
        <div className="card-num"><span>Em uso nos projetos</span><strong>{fmtMoedaCurta(ind.emUso)}</strong><small>{ind.ocupacao}% das unidades fora</small></div>
        <div className="card-num alerta"><span>Perdas e baixas no período</span><strong>{fmtMoedaCurta(ind.valorPerdas)}</strong><small>{fmtNum(ind.qtdPerdas)} unidades</small></div>
        <div className="card-num"><span>Taxa de retorno no período</span><strong>{ind.taxaRetorno == null ? "-" : `${ind.taxaRetorno}%`}</strong><small>retornado ÷ enviado</small></div>
        <div className="card-num"><span>Abaixo do mínimo</span><strong>{ind.abaixoMinimo}</strong><small>materiais</small></div>
      </div>
      {ind.semPreco > 0 && (
        <div className="aviso nao-imprimir">
          {ind.semPreco} material(is) sem preço cadastrado não entram no volume financeiro.{" "}
          <Link to="/materiais">Ver materiais</Link>
        </div>
      )}

      <div className="grade-2">
        <section className="cartao">
          <div className="cabecalho">
            <h2>Estoque por categoria ({medida === "valor" ? "R$" : "unidades"})</h2>
            <button className="btn-icone nao-imprimir" title={tabelaCat ? "Ver gráfico" : "Ver tabela"} onClick={() => setTabelaCat(!tabelaCat)}>
              {tabelaCat ? <BarChart3 size={18} /> : <Table2 size={18} />}
            </button>
          </div>
          {tabelaCat ? (
            <table>
              <thead><tr><th>Categoria</th><th className="num">Materiais</th><th className="num">Unidades</th><th className="num">Valor</th></tr></thead>
              <tbody>{porCategoria.map((c) => <tr key={c.rotulo}><td>{c.rotulo}</td><td className="num">{c.itens}</td><td className="num">{fmtNum(c.qtd)}</td><td className="num">{fmtMoeda(c.valor)}</td></tr>)}</tbody>
            </table>
          ) : (
            <BarrasHorizontais formatar={fmtMedida}
              dados={porCategoria.map((c) => ({ rotulo: c.rotulo, valor: medida === "valor" ? c.valor : c.qtd, detalhe: `${c.itens} materiais · ${fmtNum(c.qtd)} un · ${fmtMoeda(c.valor)}` }))} />
          )}
        </section>

        <section className="cartao">
          <div className="cabecalho">
            <h2>Saídas × retornos por mês ({medida === "valor" ? "R$" : "unidades"})</h2>
            <button className="btn-icone nao-imprimir" title={tabelaMes ? "Ver gráfico" : "Ver tabela"} onClick={() => setTabelaMes(!tabelaMes)}>
              {tabelaMes ? <BarChart3 size={18} /> : <Table2 size={18} />}
            </button>
          </div>
          {tabelaMes ? (
            <table>
              <thead><tr><th>Mês</th><th className="num">Saídas</th><th className="num">Retornos</th></tr></thead>
              <tbody>{porMes.map((m) => <tr key={m.chave}><td>{m.mes}</td><td className="num">{fmtMedida(m.saida)}</td><td className="num">{fmtMedida(m.retorno)}</td></tr>)}</tbody>
            </table>
          ) : <ColunasMensais dados={porMes} formatar={fmtMedida} />}
        </section>
      </div>

      {/* Financeiro dos projetos */}
      <h2>Projetos: receita e resultado</h2>
      <div className="cards">
        <div className="card-num destaque"><span>Receita dos projetos</span><strong>{fmtMoedaCurta(fin.receita)}</strong><small>{fin.lista.length} projeto(s) no período</small></div>
        <div className={`card-num ${fin.resultado < 0 ? "alerta" : ""}`}><span>Resultado</span><strong>{fmtMoedaCurta(fin.resultado)}</strong><small>receita − perdas</small></div>
        <div className="card-num"><span>Margem</span><strong>{fin.margem == null ? "-" : `${fin.margem}%`}</strong><small>resultado ÷ receita</small></div>
        <div className="card-num"><span>Valor médio por projeto</span><strong>{fmtMoedaCurta(fin.ticket)}</strong><small>projetos com valor informado</small></div>
        <div className="card-num alerta"><span>Perdas nos projetos</span><strong>{fmtMoedaCurta(fin.perdas)}</strong><small>material perdido</small></div>
        <div className="card-num"><span>Finalizados</span><strong>{fin.finalizados}</strong><small>de {fin.lista.length}</small></div>
      </div>
      {fin.semValor > 0 && (
        <div className="aviso nao-imprimir">
          {fin.semValor} projeto(s) do período sem valor informado não entram na receita.{" "}
          <Link to="/projetos">Ver projetos</Link>
        </div>
      )}
      <div className="grade-2">
        <section className="cartao">
          <h2>Receita por mês do evento</h2>
          {fin.porMes.length === 0 ? <p className="vazio">Nenhum projeto no período.</p> : (
            <BarrasHorizontais formatar={fmtMoedaCurta}
              dados={fin.porMes.map((m) => ({ rotulo: m.rotulo, valor: m.receita, detalhe: `${m.n} projeto(s) · resultado ${fmtMoeda(m.resultado)}` }))} />
          )}
        </section>
        <section className="cartao">
          <h2>Projetos de maior valor</h2>
          {fin.ranking.length === 0 ? <p className="vazio">Nenhum projeto com valor no período.</p> : (
            <BarrasHorizontais formatar={fmtMoedaCurta}
              dados={fin.ranking.map((p) => ({ rotulo: p.nome, valor: Number(p.valor_contratado), detalhe: `resultado ${fmtMoeda(Number(p.resultado))} · perdas ${fmtMoeda(Number(p.valor_perdido))}` }))} />
          )}
        </section>
      </div>
      </>)}

      {modo === "relatorios" && (<>

      <section className="cartao">
        <div className="cabecalho">
          <h2>Projetos: receita, resultado e materiais</h2>
          <button className="btn nao-imprimir" onClick={() => baixarCsv("relatorio-projetos", [
            ["Projeto", "Data", "Status", "Valor do projeto (R$)", "Perdido (R$)", "Resultado (R$)", "Margem (%)", "Material enviado (R$)", "Pendente de retorno (R$)", "Pendente (un)"],
            ...projetos.map((p) => [p.nome, fmtData(p.data_evento), NOME_STATUS[p.status], p.valor_contratado, p.valor_perdido, p.resultado,
              p.valor_contratado ? Math.round((Number(p.resultado) / Number(p.valor_contratado)) * 100) : null,
              p.valor_enviado, p.valor_pendente_retorno, p.total_pendente_retorno]),
          ])}><Download size={16} /> CSV</button>
        </div>
        <div className="tabela-wrap">
          <table>
            <thead><tr><th>Projeto</th><th>Data</th><th>Status</th><th className="num">Valor do projeto</th><th className="num">Perdido</th><th className="num">Resultado</th><th className="num">Material enviado</th><th className="num">Pendente de retorno</th></tr></thead>
            <tbody>
              {projetos.map((p) => (
                <tr key={p.id}>
                  <td><Link to={`/projetos/${p.id}`}>{p.nome}</Link></td>
                  <td>{fmtData(p.data_evento)}</td>
                  <td><StatusBadge status={p.status} /></td>
                  <td className="num">{fmtMoeda(p.valor_contratado == null ? null : Number(p.valor_contratado))}</td>
                  <td className="num">{fmtMoeda(Number(p.valor_perdido))}</td>
                  <td className={`num ${Number(p.resultado) < 0 ? "txt-alerta" : ""}`}><strong>{fmtMoeda(Number(p.resultado))}</strong></td>
                  <td className="num">{fmtMoeda(Number(p.valor_enviado))}</td>
                  <td className={`num ${p.total_pendente_retorno > 0 ? "txt-alerta" : ""}`}>{fmtMoeda(Number(p.valor_pendente_retorno))} <small>({p.total_pendente_retorno} un)</small></td>
                </tr>
              ))}
              {projetos.length === 0 && <tr><td colSpan={8} className="vazio">Nenhum projeto no período.</td></tr>}
            </tbody>
            {projetos.length > 0 && (
              <tfoot>
                <tr>
                  <th colSpan={3}>Total ({projetos.filter((p) => p.status !== "cancelado").length} projetos, sem cancelados)</th>
                  <th className="num">{fmtMoeda(projetos.filter((p) => p.status !== "cancelado").reduce((s, p) => s + Number(p.valor_contratado ?? 0), 0))}</th>
                  <th className="num">{fmtMoeda(projetos.filter((p) => p.status !== "cancelado").reduce((s, p) => s + Number(p.valor_perdido), 0))}</th>
                  <th className="num">{fmtMoeda(projetos.filter((p) => p.status !== "cancelado").reduce((s, p) => s + Number(p.resultado), 0))}</th>
                  <th className="num">{fmtMoeda(projetos.filter((p) => p.status !== "cancelado").reduce((s, p) => s + Number(p.valor_enviado), 0))}</th>
                  <th className="num">{fmtMoeda(projetos.filter((p) => p.status !== "cancelado").reduce((s, p) => s + Number(p.valor_pendente_retorno), 0))}</th>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>

      <div className="grade-2">
        <section className="cartao">
          <div className="cabecalho">
            <h2>Materiais de maior valor</h2>
            <button className="btn nao-imprimir" onClick={() => baixarCsv("relatorio-valor-materiais", [
              ["Material", "Código", "Categoria", "Preço unitário", "Total (un)", "No estoque (un)", "Em uso (un)", "Valor total", "Valor no depósito", "Valor em uso"],
              ...[...materiais].sort((a, b) => Number(b.valor_total) - Number(a.valor_total)).map((m) => [m.nome, m.codigo, m.categoria_nome, m.valor_unitario, m.quantidade_total, m.quantidade_disponivel, m.quantidade_em_uso, m.valor_total, m.valor_em_estoque, m.valor_em_uso]),
            ])}><Download size={16} /> CSV completo</button>
          </div>
          <div className="tabela-wrap">
            <table>
              <thead><tr><th>Material</th><th className="num">Preço</th><th className="num">Un.</th><th className="num">Valor total</th></tr></thead>
              <tbody>
                {topValor.map((m) => (
                  <tr key={m.id}>
                    <td><Link to={`/materiais/${m.id}`}>{m.nome}</Link></td>
                    <td className="num">{fmtMoeda(m.valor_unitario)}</td>
                    <td className="num">{m.quantidade_total}</td>
                    <td className="num"><strong>{fmtMoeda(Number(m.valor_total))}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="cartao">
          <div className="cabecalho">
            <h2>Mais utilizados no período</h2>
            <button className="btn nao-imprimir" onClick={() => baixarCsv("relatorio-mais-utilizados", [
              ["Material", "Saídas registradas", "Projetos", "Quantidade enviada", "Valor enviado"],
              ...maisUsados.map((m) => [m.nome, m.saidas, m.nProjetos, m.qtd, m.valor]),
            ])}><Download size={16} /> CSV</button>
          </div>
          <div className="tabela-wrap">
            <table>
              <thead><tr><th>Material</th><th className="num">Projetos</th><th className="num">Qtd enviada</th><th className="num">Valor</th></tr></thead>
              <tbody>
                {maisUsados.map((m) => (
                  <tr key={m.id}>
                    <td><Link to={`/materiais/${m.id}`}>{m.nome}</Link></td>
                    <td className="num">{m.nProjetos}</td>
                    <td className="num">{fmtNum(m.qtd)} {m.unidade}</td>
                    <td className="num">{fmtMoeda(m.valor)}</td>
                  </tr>
                ))}
                {maisUsados.length === 0 && <tr><td colSpan={4} className="vazio">Nenhuma saída no período.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <section className="cartao">
        <div className="cabecalho">
          <h2>Perdas e baixas no período</h2>
          <button className="btn nao-imprimir" onClick={() => baixarCsv("relatorio-perdas", [
            ["Data", "Tipo", "Material", "Quantidade", "Preço unitário", "Valor", "Projeto", "Usuário", "Observação"],
            ...perdas.map((m) => [fmtDataHora(m.created_at), NOME_TIPO[m.tipo], m.material_nome, m.quantidade, m.valor_unitario, m.valor_total, m.projeto_nome, m.usuario_nome, m.observacao]),
          ])}><Download size={16} /> CSV</button>
        </div>
        <div className="tabela-wrap">
          <table>
            <thead><tr><th>Data</th><th>Tipo</th><th>Material</th><th className="num">Qtd</th><th className="num">Valor</th><th>Projeto</th><th>Usuário</th></tr></thead>
            <tbody>
              {perdas.map((m) => (
                <tr key={m.id}>
                  <td className="nowrap">{fmtDataHora(m.created_at)}</td>
                  <td><TipoBadge tipo={m.tipo} /></td>
                  <td>{m.material_nome}</td>
                  <td className="num">{m.quantidade}</td>
                  <td className="num">{fmtMoeda(Number(m.valor_total))}</td>
                  <td>{m.projeto_nome ?? "-"}</td>
                  <td>{m.usuario_nome ?? "-"}</td>
                </tr>
              ))}
              {perdas.length === 0 && <tr><td colSpan={7} className="vazio">Nenhuma perda ou baixa no período.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="cartao">
        <h2>Estoque abaixo do mínimo</h2>
        <div className="tabela-wrap">
          <table>
            <thead><tr><th>Material</th><th className="num">No estoque</th><th className="num">Mínimo</th><th className="num">Falta p/ mínimo</th><th className="num">Custo de reposição</th></tr></thead>
            <tbody>
              {materiais.filter((m) => m.estoque_minimo > 0 && m.quantidade_disponivel <= m.estoque_minimo).map((m) => {
                const falta = m.estoque_minimo - m.quantidade_disponivel;
                return (
                  <tr key={m.id}>
                    <td><Link to={`/materiais/${m.id}`}>{m.nome}</Link></td>
                    <td className="num txt-alerta">{m.quantidade_disponivel}</td>
                    <td className="num">{m.estoque_minimo}</td>
                    <td className="num">{falta}</td>
                    <td className="num">{m.valor_unitario == null ? "sem preço" : fmtMoeda(falta * Number(m.valor_unitario))}</td>
                  </tr>
                );
              })}
              {ind.abaixoMinimo === 0 && <tr><td colSpan={5} className="vazio">Nenhum material abaixo do mínimo.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      </>)}
    </div>
  );
}
