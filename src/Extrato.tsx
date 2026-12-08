import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Calendar, ClipboardType, Clock, Download, Eye, EyeOff, MapPin, Scale, Search, ShieldAlert, Truck, User, X } from 'lucide-react';
import { casa } from './lib/busca';
import { nomeSeguro } from './lib/planilha';
import { exportarCargasRel, exportarExtrato, semCnpj } from './lib/relatorios';
import type { Carga, ClasseTeste, Entidade } from './lib/tipos';

const n = (v: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(v);
type Filtro = 'todas' | ClasseTeste | 'nao-acompanhada';
const ROTULOS: [Filtro, string][] = [
  ['todas', 'Todas'], ['positiva', 'Positivas'], ['negativa', 'Negativas'], ['declarada', 'Declaradas'],
  ['participante', 'Participantes'], ['outro', 'Sem teste'], ['nao-acompanhada', 'Não acompanhadas'],
];
const classeBadge = (c: Carga) => (c.classe === 'positiva' ? 'bg-green' : c.classe === 'negativa' ? 'bg-red' : c.classe === 'declarada' ? 'bg-gray' : 'bg-blue');

interface Props {
  entidade: Entidade;
  arquivo: string;
  /** Só o extrato de cima responde ao teclado e aparece; os de baixo ficam guardados como estavam. */
  ativo: boolean;
  /** Nome do extrato que está por baixo, para o botão de voltar. */
  anterior: string | null;
  onFechar: () => void;
  onVoltar: () => void;
  /** Abre o extrato do outro lado da carga: o produtor (numa filial) ou a filial (num produtor). */
  onAbrirOutro: (carga: Carga) => void;
}

/** Janela com o extrato de cargas de uma filial ou de um produtor. */
export function Extrato({ entidade, arquivo, ativo, anterior, onFechar, onVoltar, onAbrirOutro }: Props) {
  const [filtro, setFiltro] = useState<Filtro>('todas');
  const [busca, setBusca] = useState('');
  const ehFilial = entidade.tipo === 'filial';
  const nome = ehFilial ? semCnpj(entidade.nome) : entidade.nome;

  const janela = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // quem estava em foco antes recebe o foco de volta ao fechar
    const anterior = document.activeElement as HTMLElement | null;
    if (!ativo) return;
    const tecla = (e: KeyboardEvent) => {
      // Esc volta um passo: fecha o produtor e mostra de novo a filial que estava aberta
      if (e.key === 'Escape') { if (anterior) onVoltar(); else onFechar(); return; }
      if (e.key !== 'Tab' || !janela.current) return;
      // Tab fica circulando dentro da janela
      const focaveis = [...janela.current.querySelectorAll<HTMLElement>('button, input, select, a[href], [tabindex]:not([tabindex="-1"])')].filter(el => !el.hasAttribute('disabled'));
      if (!focaveis.length) return;
      const primeiro = focaveis[0], ultimo = focaveis[focaveis.length - 1];
      if (!janela.current.contains(document.activeElement)) { e.preventDefault(); primeiro.focus(); }
      else if (e.shiftKey && document.activeElement === primeiro) { e.preventDefault(); ultimo.focus(); }
      else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primeiro.focus(); }
    };
    document.addEventListener('keydown', tecla);
    const rolagem = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', tecla);
      document.body.style.overflow = rolagem;
      if (anterior?.isConnected) anterior.focus();
    };
  }, [ativo, anterior, onFechar, onVoltar]);

  // peso auditado só é comparado nas cargas que têm esse dado (as outras não são "diferença")
  const auditadas = entidade.detalhesCargas.filter(c => c.pesoAuditado > 0);
  const difAuditado = auditadas.reduce((s, c) => s + c.peso - c.pesoAuditado, 0);
  const ordenadas = useMemo(() => [...entidade.detalhesCargas].sort((a, b) => b.timestamp - a.timestamp), [entidade]);
  const quantos = (f: Filtro) => (f === 'todas' ? ordenadas.length : ordenadas.filter(c => (f === 'nao-acompanhada' ? c.naoAcompanhada : c.classe === f)).length);
  const termo = busca.trim();
  const visiveis = ordenadas.filter(c =>
    (filtro === 'todas' || (filtro === 'nao-acompanhada' ? c.naoAcompanhada : c.classe === filtro)) &&
    casa(termo, [c.produtor, c.unidade, c.placa, c.documento, c.data, c.auditor, c.resultadoTeste], [c.cnpj]));
  const pesoVisivel = visiveis.reduce((s, c) => s + c.peso, 0);
  const filtrando = filtro !== 'todas' || termo !== '';
  const base = `extrato_${nomeSeguro(nome) || 'sem_nome'}`;

  return (
    <div className={`modal-overlay ${ativo ? '' : 'por-baixo'}`} aria-hidden={!ativo} onClick={onFechar}>
      <div ref={janela} className="modal-content glass-panel" role="dialog" aria-modal="true" aria-label={`Extrato de ${nome}`} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title">
            {anterior && (
              <button className="btn-outline botao-voltar" onClick={onVoltar} title="Volta para o extrato anterior, no ponto em que você estava (Esc)">
                <ArrowLeft size={16} /> <span>Voltar para {anterior}</span>
              </button>
            )}
            <h2 className="h2-modal-title">
              {nome}
              {entidade.cnpj && <span className="cnpj-modal-badge">{ehFilial ? 'CNPJ' : 'CPF/CNPJ'}: {entidade.cnpj}</span>}
            </h2>
            <span>{entidade.ligados.length === 0 && ehFilial ? 'Lista de cargas' : `Extrato de cargas ${ehFilial ? 'da filial' : 'do produtor'}`}</span>
          </div>
          <div className="modal-acoes">
            <button className="btn-outline botao-baixar" title={filtrando ? 'Baixa só as cargas que estão aparecendo' : 'Baixa o resumo e todas as cargas'}
              onClick={() => (filtrando ? exportarCargasRel(visiveis, arquivo, `${base}_filtrado.xlsx`) : exportarExtrato(entidade, arquivo, `${base}.xlsx`))}>
              <Download size={16} /> <span>{filtrando ? 'Baixar filtradas' : 'Baixar extrato'}</span>
            </button>
            <button className="close-btn" title={anterior ? 'Fechar tudo' : 'Fechar extrato (Esc)'} aria-label="Fechar extrato" onClick={onFechar} autoFocus>
              <X size={24} />
            </button>
          </div>
        </div>

        <div className="modal-body">
          <div className="modal-stats glass-panel">
            <div className="m-stat"><Scale size={18} /> <strong>Volume:</strong> {n(entidade.pesoTotalEntregue)} kg</div>
            {auditadas.length > 0 && (
              <div className="m-stat" title="Só entram as cargas que têm peso auditado"><ShieldAlert size={18} /> <strong>Auditado:</strong> {n(entidade.pesoAuditadoTotal)} kg em {auditadas.length} de {entidade.totalCargas} cargas
                {Math.abs(difAuditado) > 1 && <span className={difAuditado > 0 ? 'text-red' : ''}> · diferença {n(difAuditado)} kg</span>}
              </div>
            )}
            <div className="m-stat"><Truck size={18} /> <strong>Cargas:</strong> {entidade.totalCargas}</div>
            {entidade.horarioPico !== 'N/D' && <div className="m-stat"><Clock size={18} /> <strong>Horário com mais cargas:</strong> {entidade.horarioPico}</div>}
          </div>

          <div className="extrato-filtros">
            <div className="agente-filtros">
              {ROTULOS.map(([f, rot]) => {
                const q = quantos(f);
                return (f === 'todas' || q > 0) && (
                  <button key={f} className={`chip ${f === 'negativa' || f === 'nao-acompanhada' ? 'sev-critica' : ''} ${filtro === f ? 'ativo' : ''}`} onClick={() => setFiltro(f)}>
                    {rot} <b>{q}</b>
                  </button>
                );
              })}
            </div>
            <div className="search-bar extrato-busca">
              <Search size={16} className="search-icon" />
              <input type="text" placeholder={`Buscar ${ehFilial ? 'produtor' : 'filial'}, placa, romaneio ou data...`} value={busca} onChange={e => setBusca(e.target.value)} />
            </div>
          </div>

          <div className="table-wrapper">
            <table className="loads-table tabela-extrato">
              <thead>
                <tr>
                  <th>Data / Hora</th>
                  <th>{ehFilial ? 'Responsável (Produtor)' : 'Onde Entregou (Filial)'}</th>
                  <th>Resultado</th>
                  <th title="Carga acompanhada pela auditoria">Acomp.</th>
                  <th>Auditor</th>
                  <th>Romaneio / Placa</th>
                  <th className="align-right">Peso (kg)</th>
                </tr>
              </thead>
              <tbody>
                {visiveis.map((carga, i) => (
                  <tr key={i}>
                    <td>
                      <div className="datetime-cell">
                        <span className="d-date"><Calendar size={12} /> {carga.data}</span>
                        <span className="d-time"><Clock size={12} /> {carga.horario}</span>
                      </div>
                    </td>
                    <td>
                      <button className="link-celula" onClick={() => onAbrirOutro(carga)}
                        title={ehFilial ? `Abrir o extrato do produtor ${carga.produtor}` : `Abrir o extrato da filial ${semCnpj(carga.unidade)}`}>
                        {ehFilial ? <User size={14} /> : <MapPin size={14} />}
                        <span>{ehFilial ? carga.produtor : semCnpj(carga.unidade)}</span>
                      </button>
                    </td>
                    <td className="c-resultado"><span className={`status-badge ${classeBadge(carga)}`}>{carga.resultadoTeste}</span></td>
                    <td>
                      {carga.naoAcompanhada
                        ? <span className="acomp-red" title="Carga marcada como NÃO ACOMPANHADA"><EyeOff size={14} /> Não</span>
                        : <span className="acomp-green" title="Carga acompanhada"><Eye size={14} /> Sim</span>}
                    </td>
                    <td className="c-auditor"><span className="auditor-cell"><ClipboardType size={14} /> {carga.auditor}</span></td>
                    <td>
                      <div className="plate-cell plate-cell-col">
                        <div className="doc-num doc-bold">{carga.documento}</div>
                        <div className="plate-num plate-small">{carga.placa}</div>
                      </div>
                    </td>
                    <td className="align-right peso-cell">{n(carga.peso)}<small>kg</small></td>
                  </tr>
                ))}
                {visiveis.length === 0 && <tr><td colSpan={7} className="tabela-vazia">Nenhuma carga com esse filtro.</td></tr>}
              </tbody>
              {visiveis.length > 0 && (
                <tfoot>
                  <tr>
                    <td colSpan={6}>{filtrando ? `${n(visiveis.length)} de ${n(ordenadas.length)} cargas` : `${n(visiveis.length)} ${visiveis.length === 1 ? 'carga' : 'cargas'}`}</td>
                    <td className="align-right peso-cell">{n(pesoVisivel)}<small>kg</small></td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
