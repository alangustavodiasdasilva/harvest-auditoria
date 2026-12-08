import { CalendarDays, MapPin, X } from 'lucide-react';
import type { Entidade } from '../lib/tipos';
import { type Filtros, FILTROS_VAZIOS, temFiltro } from '../lib/filtros';
import { nomeFilial, num } from '../lib/formato';

interface Props {
  filtros: Filtros;
  onFiltros: (f: Filtros) => void;
  filiais: Entidade[];
  limites: { min: string; max: string };
  total: number;
  filtradas: number;
}

/** Filtros globais: valem para todas as telas de análise. */
export function BarraFiltros({ filtros, onFiltros, filiais, limites, total, filtradas }: Props) {
  const ativo = temFiltro(filtros);
  return (
    <div className="barra-filtros">
      <label className="campo">
        <CalendarDays size={16} strokeWidth={1.75} />
        <span className="campo-rot">De</span>
        <input type="date" value={filtros.de} min={limites.min} max={filtros.ate || limites.max}
          onChange={e => onFiltros({ ...filtros, de: e.target.value })} />
      </label>
      <label className="campo">
        <span className="campo-rot">Até</span>
        <input type="date" value={filtros.ate} min={filtros.de || limites.min} max={limites.max}
          onChange={e => onFiltros({ ...filtros, ate: e.target.value })} />
      </label>
      <label className="campo campo-filial">
        <MapPin size={16} strokeWidth={1.75} />
        <select value={filtros.filial} onChange={e => onFiltros({ ...filtros, filial: e.target.value })} aria-label="Filial">
          <option value="">Todas as filiais</option>
          {filiais.map(f => <option key={f.nome} value={f.nome}>{nomeFilial(f.nome)}{f.cnpj ? ` · ${f.cnpj.slice(-7)}` : ''}</option>)}
        </select>
      </label>
      {ativo && (
        <button className="botao fantasma" onClick={() => onFiltros(FILTROS_VAZIOS)}>
          <X size={14} /> Limpar filtros
        </button>
      )}
      <span className="filtro-resumo">
        {ativo ? <><b>{num(filtradas)}</b> de {num(total)} cargas</> : <><b>{num(total)}</b> cargas</>}
      </span>
    </div>
  );
}
