import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Search, X } from 'lucide-react';
import type { ClasseTeste, Entidade } from '../lib/tipos';
import { massa, nomeFilial, num, ROTULO_CLASSE } from '../lib/formato';
import { TabelaCargas } from './TabelaCargas';
import { Composicao } from './Composicao';
import { Horas } from './Horas';
import { exportarCargas, nomeSeguro } from '../lib/planilha';

interface Props {
  e: Entidade;
  onFechar: () => void;
  onProdutor: (nome: string) => void;
}

const FILTROS: (ClasseTeste | 'todas')[] = ['todas', 'positiva', 'negativa', 'declarada', 'participante', 'outro'];

/** Painel lateral com o extrato de cargas de uma filial ou produtor. */
export function Extrato({ e, onFechar, onProdutor }: Props) {
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<ClasseTeste | 'todas'>('todas');
  const fechar = useRef<HTMLButtonElement>(null);
  const ehFilial = e.tipo === 'filial';

  useEffect(() => {
    fechar.current?.focus();
    const tecla = (ev: KeyboardEvent) => { if (ev.key === 'Escape') onFechar(); };
    document.addEventListener('keydown', tecla);
    document.body.classList.add('travado');
    return () => {
      document.removeEventListener('keydown', tecla);
      document.body.classList.remove('travado');
    };
  }, [onFechar]);

  const contagem = useMemo(() => {
    const c: Record<string, number> = { todas: e.detalhesCargas.length };
    for (const x of e.detalhesCargas) c[x.classe] = (c[x.classe] || 0) + 1;
    return c;
  }, [e]);

  const cargas = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return [...e.detalhesCargas]
      .filter(c => filtro === 'todas' || c.classe === filtro)
      .filter(c => !t || [c.produtor, c.unidade, c.placa, c.documento, c.auditor, c.data].some(v => v.toLowerCase().includes(t)))
      .sort((a, b) => b.timestamp - a.timestamp);
  }, [e, busca, filtro]);

  const vol = massa(e.pesoTotalEntregue);
  const aud = massa(e.pesoAuditadoTotal);

  return (
    <div className="veu" onClick={onFechar}>
      <aside className="vidro gaveta" role="dialog" aria-modal="true" aria-labelledby="extrato-titulo" onClick={ev => ev.stopPropagation()}>
        <header className="gaveta-cab">
          <div className="gaveta-titulo">
            <span className="hud">Extrato · {ehFilial ? 'filial' : 'produtor'}</span>
            <h2 id="extrato-titulo">{ehFilial ? nomeFilial(e.nome) : e.nome}</h2>
            {e.cnpj && <span className="rot num">{ehFilial ? 'CNPJ' : 'CPF/CNPJ'} {e.cnpj}</span>}
          </div>
          <button ref={fechar} className="botao-icone" onClick={onFechar} title="Fechar (Esc)" aria-label="Fechar extrato">
            <X size={18} strokeWidth={1.5} />
          </button>
        </header>

        <dl className="gaveta-numeros">
          <div><dt className="hud">Volume</dt><dd className="valor num">{vol.valor}<span className="un">{vol.un}</span></dd></div>
          <div><dt className="hud">Auditado</dt><dd className="valor num">{aud.valor}<span className="un">{aud.un}</span></dd></div>
          <div><dt className="hud">Cargas</dt><dd className="valor num">{num(e.totalCargas)}</dd></div>
          <div><dt className="hud">Pico</dt><dd className="valor num pico">{e.horarioPico}</dd></div>
        </dl>
        <div className="gaveta-graficos">
          <div>
            <span className="hud">Composição por peso</span>
            <Composicao pos={e.pesoPositivas} neg={e.pesoNegativas} dec={e.pesoDeclaradas} legenda />
          </div>
          <div>
            <span className="hud">Cargas por hora</span>
            <Horas contagem={e.horasCount} />
          </div>
        </div>

        <div className="gaveta-filtros">
          <div className="busca">
            <Search size={16} strokeWidth={1.5} aria-hidden="true" />
            <input value={busca} onChange={ev => setBusca(ev.target.value)} placeholder="Filtrar por placa, romaneio, data…" aria-label="Filtrar cargas" />
          </div>
          <div className="segmentos" role="group" aria-label="Filtrar por resultado">
            {FILTROS.filter(f => f === 'todas' || contagem[f]).map(f => (
              <button key={f} aria-pressed={filtro === f} onClick={() => setFiltro(f)}>
                {f === 'todas' ? 'Todas' : ROTULO_CLASSE[f]} <b className="num">{contagem[f] ?? 0}</b>
              </button>
            ))}
          </div>
          <button className="chave" onClick={() => exportarCargas(cargas, `extrato_${nomeSeguro(ehFilial ? nomeFilial(e.nome) : e.nome)}.xlsx`, 'Extrato')}>
            <Download size={14} strokeWidth={1.5} /> Exportar {cargas.length !== e.detalhesCargas.length ? `(${cargas.length})` : ''}
          </button>
        </div>

        <div className="gaveta-corpo">
          <TabelaCargas cargas={cargas} produtor={ehFilial} filial={!ehFilial} auditor onProdutor={ehFilial ? onProdutor : undefined} />
        </div>
      </aside>
    </div>
  );
}
