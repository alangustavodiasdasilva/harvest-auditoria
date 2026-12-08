import { pct } from '../lib/formato';

/** Barra de composição por peso: positiva · negativa · declarada. */
export function Composicao({ pos, neg, dec, legenda }: { pos: number; neg: number; dec: number; legenda?: boolean }) {
  const total = pos + neg + dec;
  const partes = [
    { cls: 'positiva', v: pos, r: 'Positiva' },
    { cls: 'negativa', v: neg, r: 'Negativa' },
    { cls: 'declarada', v: dec, r: 'Declarada' },
  ];
  return (
    <div className="composicao">
      <div className="barra" role="img" aria-label={partes.map(p => `${p.r} ${pct(p.v, total)}%`).join(', ')}>
        {total === 0 ? <i className="vazia" /> : partes.map(p => p.v > 0 && (
          <i key={p.cls} className={p.cls} style={{ flexGrow: p.v }} />
        ))}
      </div>
      {legenda && (
        <div className="legenda rot">
          {partes.map(p => (
            <span key={p.cls}><i className={`forma f-${p.cls}`} aria-hidden="true" /> {p.r} <b className="num">{pct(p.v, total)}%</b></span>
          ))}
          <span className="legenda-nota">por peso testado</span>
        </div>
      )}
    </div>
  );
}
