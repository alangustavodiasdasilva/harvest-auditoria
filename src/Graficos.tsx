/** Gráficos pequenos dos cartões de resumo (SVG e CSS puros, sem biblioteca). */

/** Medidor em meia-lua: percentual de 0 a 100. */
export function Medidor({ pct, rotulo, tom = 'lima', sufixo = '%' }: { pct: number; rotulo: string; tom?: 'lima' | 'aviso' | 'perigo'; sufixo?: string }) {
  const v = Math.max(0, Math.min(100, pct));
  const r = 52, cx = 64, cy = 64, comp = Math.PI * r;
  const arco = `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`;
  return (
    <svg viewBox="0 0 128 80" className={`medidor tom-${tom}`} role="img" aria-label={`${rotulo}: ${v}${sufixo}`}>
      <path d={arco} className="medidor-trilho" />
      <path d={arco} className="medidor-marcas" />
      <path d={arco} className="medidor-valor" strokeDasharray={`${(v / 100) * comp} ${comp}`} style={{ ['--comp' as string]: comp }} />
      <text x={cx} y={cy - 12} textAnchor="middle" className="medidor-num">{v}<tspan className="medidor-pct">{sufixo}</tspan></text>
      <text x={cx} y={cy + 5} textAnchor="middle" className="medidor-rot">{rotulo}</text>
    </svg>
  );
}

/** Barras das horas do dia; a hora de pico fica destacada. */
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
              {h === pico && <b>{v}</b>}
              <i style={{ height: `${v === 0 ? 3 : Math.max(8, (v / max) * 100)}%`, animationDelay: `${i * 25}ms` }} />
              <span>{String(h).padStart(2, '0')}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const pontos = (valores: number[], w: number, h: number, folga = 4) => {
  const max = Math.max(...valores, 1), min = Math.min(...valores, 0);
  const passo = valores.length > 1 ? w / (valores.length - 1) : 0;
  return valores.map((v, i) => [valores.length > 1 ? i * passo : w / 2, h - folga - ((v - min) / (max - min || 1)) * (h - folga * 2)] as const);
};

/** Curva suave passando pelos pontos. */
const curva = (p: (readonly [number, number])[]) =>
  p.reduce((d, [x, y], i) => {
    if (i === 0) return `M ${x.toFixed(1)} ${y.toFixed(1)}`;
    const [px, py] = p[i - 1], mx = (px + x) / 2;
    return `${d} C ${mx.toFixed(1)} ${py.toFixed(1)}, ${mx.toFixed(1)} ${y.toFixed(1)}, ${x.toFixed(1)} ${y.toFixed(1)}`;
  }, '');

/** Área preenchida (ex.: volume acumulado). */
export function AreaMini({ valores, descricao }: { valores: number[]; descricao: string }) {
  if (valores.length < 2) return <p className="grafico-vazio">Um dia só na planilha.</p>;
  const p = pontos(valores, 200, 64);
  const linha = curva(p);
  return (
    <svg viewBox="0 0 200 64" preserveAspectRatio="none" className="area-mini" role="img" aria-label={descricao}>
      <defs>
        <linearGradient id="area-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--lima)" stopOpacity="0.55" />
          <stop offset="1" stopColor="var(--lima)" stopOpacity="0.03" />
        </linearGradient>
      </defs>
      <path d={`${linha} L 200 64 L 0 64 Z`} fill="url(#area-grad)" />
      <path d={linha} className="area-linha" />
    </svg>
  );
}

/** Linha sobre grade pontilhada, com o ponto mais alto marcado. */
export function LinhaPontos({ valores, descricao }: { valores: number[]; descricao: string }) {
  if (valores.length < 2) return <p className="grafico-vazio">Um dia só na planilha.</p>;
  const p = pontos(valores, 200, 60, 8);
  const iMax = valores.indexOf(Math.max(...valores));
  return (
    <div className="linha-pontos" role="img" aria-label={descricao}>
      <svg viewBox="0 0 200 60" preserveAspectRatio="none"><path d={curva(p)} className="area-linha" /></svg>
      <i style={{ left: `${(p[iMax][0] / 200) * 100}%`, top: `${(p[iMax][1] / 60) * 100}%` }} />
    </div>
  );
}

/** Hastes com bolinha (uma por dia); a maior fica destacada com a linha de máximo. */
export function Pirulitos({ itens }: { itens: { rotulo: string; valor: number }[] }) {
  const max = Math.max(...itens.map(i => i.valor), 0);
  if (max === 0) return <p className="grafico-vazio">Sem datas nas cargas.</p>;
  const iMax = itens.findIndex(i => i.valor === max);
  return (
    <div className="pirulitos" role="img" aria-label={`Cargas por dia; máximo de ${max} em ${itens[iMax].rotulo}`}>
      <span className="pirulitos-max">Máx {max}</span>
      <div className="pirulitos-hastes">
        {itens.map((it, i) => (
          <div key={i} className={`haste ${i === iMax ? 'pico' : ''}`} title={`${it.rotulo} · ${it.valor} ${it.valor === 1 ? 'carga' : 'cargas'}`}>
            <i style={{ height: `${Math.max(10, (it.valor / max) * 100)}%`, animationDelay: `${i * 40}ms` }} />
          </div>
        ))}
      </div>
    </div>
  );
}

export interface Fatia { rotulo: string; valor: number; cor: string }

/** Rosca com o total no centro. */
export function Rosca({ fatias, centro, legenda }: { fatias: Fatia[]; centro: string; legenda: string }) {
  const total = fatias.reduce((s, f) => s + f.valor, 0);
  const r = 46, comp = 2 * Math.PI * r;
  const visiveis = fatias.filter(f => f.valor > 0);
  const folga = visiveis.length > 1 ? 3 : 0;
  const arcos = visiveis.reduce<{ f: Fatia; ini: number; tam: number }[]>((l, f) => {
    const ini = l.length ? l[l.length - 1].ini + l[l.length - 1].tam + folga : 0;
    return [...l, { f, ini, tam: Math.max(0.5, (f.valor / total) * comp - folga) }];
  }, []);
  return (
    <svg viewBox="0 0 120 120" className="rosca" role="img" aria-label={`${legenda}: ${fatias.map(f => `${f.rotulo} ${f.valor}`).join(', ')}`}>
      <circle cx="60" cy="60" r={r} className="rosca-trilho" />
      <g transform="rotate(-90 60 60)">
        {arcos.map(a => (
          <circle key={a.f.rotulo} cx="60" cy="60" r={r} className="rosca-fatia" stroke={a.f.cor} strokeDasharray={`${a.tam} ${comp}`} strokeDashoffset={-a.ini} />
        ))}
      </g>
      <text x="60" y="60" textAnchor="middle" className="rosca-num">{centro}</text>
      <text x="60" y="74" textAnchor="middle" className="rosca-rot">{legenda}</text>
    </svg>
  );
}

/** Barra em gomos: quantos estão acesos mostra o percentual. */
export function Gomos({ pct, gomos = 12 }: { pct: number; gomos?: number }) {
  const acesos = Math.round((Math.max(0, Math.min(100, pct)) / 100) * gomos);
  return (
    <div className="gomos" role="img" aria-label={`${Math.round(pct)}%`}>
      {Array.from({ length: gomos }, (_, i) => <i key={i} className={i < acesos ? 'aceso' : ''} style={{ animationDelay: `${i * 30}ms` }} />)}
    </div>
  );
}

/** Barra empilhada fina (composição de um total). */
export function Composicao({ fatias }: { fatias: Fatia[] }) {
  const total = fatias.reduce((s, f) => s + f.valor, 0);
  if (total <= 0) return null;
  return (
    <div className="composicao" role="img" aria-label={fatias.map(f => `${f.rotulo} ${Math.round((f.valor / total) * 100)}%`).join(', ')}>
      {fatias.filter(f => f.valor > 0).map(f => (
        <i key={f.rotulo} style={{ flexGrow: f.valor, background: f.cor }} title={`${f.rotulo}: ${Math.round((f.valor / total) * 100)}%`} />
      ))}
    </div>
  );
}
