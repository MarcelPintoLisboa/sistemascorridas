import { useState } from "react";

// Cores das séries (validadas para daltonismo). Saída = laranja, retorno = azul,
// as mesmas cores dos botões de Saída/Retorno do sistema.
export const COR_SAIDA = "#f47230";
export const COR_RETORNO = "#257de0";

interface Tip { x: number; y: number; html: React.ReactNode }

function Tooltip({ tip }: { tip: Tip | null }) {
  if (!tip) return null;
  return <div className="grafico-tip" style={{ left: tip.x, top: tip.y }}>{tip.html}</div>;
}

/** Barras horizontais de uma série (ex.: valor do estoque por categoria) */
export function BarrasHorizontais({ dados, formatar }: {
  dados: { rotulo: string; valor: number; detalhe?: string }[];
  formatar: (n: number) => string;
}) {
  const [tip, setTip] = useState<Tip | null>(null);
  const max = Math.max(1, ...dados.map((d) => d.valor));
  if (!dados.length) return <p className="vazio">Sem dados.</p>;
  return (
    <div className="barras-h" onMouseLeave={() => setTip(null)}>
      {dados.map((d) => (
        <div key={d.rotulo} className="barra-linha"
          onMouseMove={(e) => {
            const r = e.currentTarget.parentElement!.getBoundingClientRect();
            setTip({ x: e.clientX - r.left + 12, y: e.clientY - r.top + 12, html: <><b>{d.rotulo}</b><br />{formatar(d.valor)}{d.detalhe && <><br /><small>{d.detalhe}</small></>}</> });
          }}>
          <span className="barra-rotulo" title={d.rotulo}>{d.rotulo}</span>
          <div className="barra-trilho">
            <div className="barra" style={{ width: `${(d.valor / max) * 100}%` }} />
          </div>
          <span className="barra-valor">{formatar(d.valor)}</span>
        </div>
      ))}
      <Tooltip tip={tip} />
    </div>
  );
}

/** Colunas agrupadas: saídas x retornos por mês */
export function ColunasMensais({ dados, formatar }: {
  dados: { mes: string; saida: number; retorno: number }[];
  formatar: (n: number) => string;
}) {
  const [tip, setTip] = useState<Tip | null>(null);
  const [ativo, setAtivo] = useState<string | null>(null);
  const max = Math.max(1, ...dados.flatMap((d) => [d.saida, d.retorno]));
  const totS = dados.reduce((s, d) => s + d.saida, 0);
  const totR = dados.reduce((s, d) => s + d.retorno, 0);
  if (!dados.length) return <p className="vazio">Sem movimentações no período.</p>;
  return (
    <div className="colunas-wrap" onMouseLeave={() => { setTip(null); setAtivo(null); }}>
      <div className="legenda">
        <span><i style={{ background: COR_SAIDA }} /> Saídas · {formatar(totS)}</span>
        <span><i style={{ background: COR_RETORNO }} /> Retornos · {formatar(totR)}</span>
      </div>
      <div className="colunas">
        {dados.map((d) => (
          <div key={d.mes} className={`coluna-grupo ${ativo && ativo !== d.mes ? "apagado" : ""}`}
            onMouseMove={(e) => {
              const r = e.currentTarget.parentElement!.getBoundingClientRect();
              setAtivo(d.mes);
              setTip({ x: Math.min(e.clientX - r.left + 12, r.width - 170), y: e.clientY - r.top - 60,
                html: <><b>{d.mes}</b><br /><i className="ponto" style={{ background: COR_SAIDA }} /> Saídas: {formatar(d.saida)}<br /><i className="ponto" style={{ background: COR_RETORNO }} /> Retornos: {formatar(d.retorno)}</> });
            }}>
            <div className="coluna-barras">
              <div className="coluna" style={{ height: `${(d.saida / max) * 100}%`, background: COR_SAIDA }} />
              <div className="coluna" style={{ height: `${(d.retorno / max) * 100}%`, background: COR_RETORNO }} />
            </div>
            <span className="coluna-rotulo">{d.mes}</span>
          </div>
        ))}
        <Tooltip tip={tip} />
      </div>
    </div>
  );
}
