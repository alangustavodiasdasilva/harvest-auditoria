import { ArrowLeftRight, Building2, CalendarRange, FileSpreadsheet, LayoutDashboard, ListChecks, Map, MapPinned, Route, ShieldAlert, Upload, User, Users } from 'lucide-react';
import { Fragment } from 'react';
import { IconeMarca } from './Marca';
import { num } from '../lib/formato';

export type Aba = 'geral' | 'filial' | 'produtor' | 'auditoria' | 'comparativo' | 'op-inicio' | 'op-unidades' | 'op-equipe' | 'op-escala' | 'op-rotas' | 'mapas';

interface Props {
  aba: Aba;
  onAba: (a: Aba) => void;
  carregado: boolean;
  contagens: { filiais: number; produtores: number; alertas: number };
  arquivo?: { nome: string; cargas: number; importadoEm: number };
  onNova: () => void;
}

const ITENS = [
  { id: 'geral', rotulo: 'Visão geral', Icone: LayoutDashboard, dados: true, secao: 'Auditoria de cargas' },
  { id: 'filial', rotulo: 'Filiais', Icone: Building2, dados: true },
  { id: 'produtor', rotulo: 'Produtores', Icone: User, dados: true },
  { id: 'auditoria', rotulo: 'Divergências', Icone: ShieldAlert, dados: true },
  { id: 'comparativo', rotulo: 'Comparativo', Icone: ArrowLeftRight, dados: true },
  { id: 'op-inicio', rotulo: 'Início', Icone: ListChecks, dados: false, secao: 'Operação' },
  { id: 'op-unidades', rotulo: 'Unidades e mapa', Icone: MapPinned, dados: false },
  { id: 'op-equipe', rotulo: 'Equipe', Icone: Users, dados: false },
  { id: 'op-escala', rotulo: 'Escala', Icone: CalendarRange, dados: false },
  { id: 'op-rotas', rotulo: 'Rotas', Icone: Route, dados: false },
  { id: 'mapas', rotulo: 'My Maps', Icone: Map, dados: false },
] as const;

export function Lateral({ aba, onAba, carregado, contagens, arquivo, onNova }: Props) {
  const n: Partial<Record<Aba, number>> = { filial: contagens.filiais, produtor: contagens.produtores, auditoria: contagens.alertas };
  return (
    <aside className="lateral">
      <div className="lateral-marca">
        <span className="logo"><IconeMarca tamanho={20} /></span>
        <div>
          <strong>Harvest</strong>
          <span>Auditoria de cargas</span>
        </div>
      </div>

      <nav className="lateral-nav" aria-label="Seções">
        {ITENS.map(item => {
          const { id, rotulo, Icone, dados } = item;
          const bloqueado = dados && !carregado;
          return (
            <Fragment key={id}>
            {'secao' in item && <span className="nav-secao">{item.secao}</span>}
            <button
              className="nav-item"
              aria-current={aba === id ? 'page' : undefined}
              disabled={bloqueado}
              title={bloqueado ? 'Importe uma planilha primeiro' : undefined}
              onClick={() => onAba(id)}
            >
              <Icone size={18} strokeWidth={1.75} />
              <span>{rotulo}</span>
              {carregado && n[id] !== undefined && (
                <b className={`nav-n ${id === 'auditoria' && n[id]! > 0 ? 'alerta' : ''}`}>{num(n[id]!)}</b>
              )}
            </button>
            </Fragment>
          );
        })}
      </nav>

      <div className="lateral-pe">
        {arquivo ? (
          <div className="arquivo-cartao">
            <FileSpreadsheet size={18} strokeWidth={1.75} />
            <div>
              <strong title={arquivo.nome}>{arquivo.nome}</strong>
              <span>{num(arquivo.cargas)} cargas · {new Date(arquivo.importadoEm).toLocaleDateString('pt-BR')}</span>
            </div>
          </div>
        ) : null}
        <button className="botao secundario largo" onClick={onNova}>
          <Upload size={16} strokeWidth={1.75} /> {arquivo ? 'Nova planilha de cargas' : 'Importar planilha de cargas'}
        </button>
      </div>
    </aside>
  );
}
