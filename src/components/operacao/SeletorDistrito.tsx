import { MapPinned } from 'lucide-react';
import type { Operacao } from '../../hooks/useOperacao';

/** Escolha do distrito: tudo na operação (mapa, equipe, escala, rotas) é filtrado por ele. */
export function SeletorDistrito({ op }: { op: Operacao }) {
  const { distritos, distrito, atualizar } = op;
  if (distritos.length === 0) return null;
  return (
    <div className="seletor-distrito" role="group" aria-label="Distrito">
      <MapPinned size={16} strokeWidth={1.75} />
      <span className="campo-rot">Distrito</span>
      <div className="chips">
        {distritos.map(d => (
          <button key={d} aria-pressed={d === distrito} onClick={() => atualizar(e => ({ ...e, distritoAtual: d }))}>{d}</button>
        ))}
      </div>
    </div>
  );
}
