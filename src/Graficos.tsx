/** Gráficos pequenos dos cartões de resumo (SVG puro, sem biblioteca). */

/** Medidor em meia-lua: percentual de 0 a 100. */
export function Medidor({ pct, rotulo }: { pct: number; rotulo: string }) {
  const v = Math.max(0, Math.min(100, pct));
  const r = 52, cx = 64, cy = 62, comp = Math.PI * r;
  return (
    <svg viewBox="0 0 128 76" className="medidor" role="img" aria-label={`${rotulo}: ${v}%`}>
      <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`} className="medidor-trilho" pathLength={comp} />
      <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`} className="medidor-valor" strokeDasharray={`${(v / 100) * comp} ${comp}`} />
      <text x={cx} y={cy - 12} textAnchor="middle" className="medidor-num">{v}%</text>
      <text x={cx} y={cy + 4} textAnchor="middle" className="medidor-rot">{rotulo}</text>
    </svg>
  );
}

/** Barras das 24 horas do dia; a hora de pico fica destacada. */
export function BarrasHora({ contagem }: { contagem: Record<number, number> }) {
  const valores = Array.from({ length: 24 }, (_, h) => contagem[h] ?? 0);
  const max = Math.max(...valores);
  if (max === 0) return <p className="grafico-vazio">Sem horário nas cargas.</p>;
  const pico = valores.indexOf(max);
  // mostra só a faixa do dia que tem cargas, com uma hora de folga de cada lado
  const ini = Math.max(0, valores.findIndex(v => v > 0) - 1);
  const fim = Math.min(23, 24 - [...valores].reverse().findIndex(v => v > 0));
  const faixa = valores.slice(ini, fim + 1);
  return (
    <div className="barras-hora" role="img" aria-label={`Cargas por hora do dia; pico às ${pico}h com ${max} cargas`}>
      <div className="barras">
        {faixa.map((v, i) => {
          const h = ini + i;
          return (
            <div key={h} className={`barra ${h === pico ? 'pico' : ''}`} title={`${String(h).padStart(2, '0')}h · ${v} ${v === 1 ? 'carga' : 'cargas'}`}>
              <i style={{ height: `${v === 0 ? 3 : Math.max(8, (v / max) * 100)}%` }} />
            </div>
          );
        })}
      </div>
      <div className="barras-eixo"><span>{String(ini).padStart(2, '0')}h</span><span>pico {String(pico).padStart(2, '0')}h</span><span>{String(fim).padStart(2, '0')}h</span></div>
    </div>
  );
}
