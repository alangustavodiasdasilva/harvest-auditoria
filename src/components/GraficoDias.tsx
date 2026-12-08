import { useState } from 'react';
import type { Dia } from '../lib/filtros';
import { massa, num } from '../lib/formato';

const SERIES = [
  { k: 'positiva', r: 'Positiva' },
  { k: 'negativa', r: 'Negativa' },
  { k: 'declarada', r: 'Declarada' },
  { k: 'participante', r: 'Participante' },
  { k: 'outro', r: 'Sem teste' },
] as const;

/** Barras empilhadas de peso entregue por dia, separado por resultado do teste. */
export function GraficoDias({ dias }: { dias: Dia[] }) {
  const [foco, setFoco] = useState<number | null>(null);
  if (dias.length === 0) return <p className="vazio">Sem cargas com data no período.</p>;

  const max = Math.max(...dias.map(d => d.total)) || 1;
  const L = 1000, A = 240, esq = 52, base = A - 24;
  const passo = (L - esq) / dias.length;
  const larg = Math.max(2, Math.min(28, passo * 0.68));
  const escala = (v: number) => (v / max) * (base - 8);
  const marcas = [0, 0.5, 1].map(f => max * f);
  const rotulosX = dias.length <= 12 ? dias.map((_, i) => i) : [0, Math.floor(dias.length / 2), dias.length - 1];
  const d = foco !== null ? dias[foco] : null;

  return (
    <div className="grafico-dias">
      <div className="grafico-cab">
        <div className="legenda">
          {SERIES.map(s => <span key={s.k}><i className={`ponto-leg s-${s.k}`} />{s.r}</span>)}
        </div>
        <div className="grafico-foco num" aria-live="polite">
          {d ? <><b>{d.data}</b> · {num(d.cargas)} cargas · {massa(d.total).valor} {massa(d.total).un}</> : <span className="fraco">Passe o mouse sobre um dia</span>}
        </div>
      </div>
      <svg viewBox={`0 0 ${L} ${A}`} className="grafico-svg" role="img" aria-label="Peso entregue por dia" onMouseLeave={() => setFoco(null)}>
        {marcas.map((m, i) => (
          <g key={i}>
            <line x1={esq} x2={L} y1={base - escala(m)} y2={base - escala(m)} className="grade-linha" />
            <text x={esq - 8} y={base - escala(m) + 4} className="eixo" textAnchor="end">{massa(m).valor}{i === 2 ? ` ${massa(m).un}` : ''}</text>
          </g>
        ))}
        {dias.map((dia, i) => {
          let y = base;
          const x = esq + i * passo + (passo - larg) / 2;
          return (
            <g key={dia.data} onMouseEnter={() => setFoco(i)} className={foco === i ? 'em-foco' : ''}>
              <rect x={esq + i * passo} y={0} width={passo} height={base} className="alvo" />
              {SERIES.map(s => {
                const h = escala(dia.peso[s.k]);
                if (h <= 0) return null;
                y -= h;
                return <rect key={s.k} x={x} y={y} width={larg} height={h} className={`s-${s.k}`} rx={1.5} />;
              })}
            </g>
          );
        })}
        {rotulosX.map(i => (
          <text key={i} x={esq + i * passo + passo / 2} y={A - 4} className="eixo"
            textAnchor={dias.length > 12 && i === 0 ? 'start' : dias.length > 12 && i === dias.length - 1 ? 'end' : 'middle'}>{dias[i].data.slice(0, 5)}</text>
        ))}
      </svg>
    </div>
  );
}
