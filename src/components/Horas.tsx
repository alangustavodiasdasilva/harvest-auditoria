/** Distribuição das cargas pelas 24 horas do dia; a hora de pico fica destacada. */
export function Horas({ contagem }: { contagem: Record<number, number> }) {
  const valores = Array.from({ length: 24 }, (_, h) => contagem[h] ?? 0);
  const max = Math.max(...valores);
  if (max === 0) return null;
  const pico = valores.indexOf(max);
  return (
    <figure className="horas" aria-label={`Cargas por hora do dia; pico às ${pico}h com ${max} cargas`}>
      <div className="horas-barras">
        {valores.map((v, h) => (
          <div key={h} className={`horas-col ${h === pico ? 'pico' : ''}`} title={`${String(h).padStart(2, '0')}h · ${v} ${v === 1 ? 'carga' : 'cargas'}`}>
            <i style={{ height: `${v === 0 ? 0 : Math.max(6, (v / max) * 100)}%` }} />
          </div>
        ))}
      </div>
      <figcaption className="horas-eixo hud">
        <span>00h</span><span>06h</span><span>12h</span><span>18h</span><span>23h</span>
      </figcaption>
    </figure>
  );
}
