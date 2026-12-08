import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronDown, Download, Lightbulb, Lock, ShieldAlert, ShieldCheck, Sparkles } from 'lucide-react';
import { Medidor } from './Graficos';
import { ROTULO_SEVERIDADE, type RelatorioAgente, type Severidade } from './lib/agente';
import { nomeSeguro } from './lib/planilha';
import { exportarCargasRel, exportarRelatorioAgente } from './lib/relatorios';
import type { Carga } from './lib/tipos';

const n = (v: number) => new Intl.NumberFormat('pt-BR').format(v);
const LIMITE = 100;
const SEVERIDADES: Severidade[] = ['critica', 'alta', 'media', 'baixa'];

interface Props {
  relatorio: RelatorioAgente;
  tabela: (cargas: Carga[]) => ReactNode;
  arquivo: string;
  /** Achado que deve aparecer aberto e à vista ao entrar. */
  foco?: string | null;
  onAbrirAuditoria: () => void;
}

/** Aba do agente verificador: nota da planilha, conferências feitas e achados. */
export function Agente({ relatorio, tabela, arquivo, foco, onAbrirAuditoria }: Props) {
  const [aberto, setAberto] = useState<string | null>(foco ?? null);
  const alvo = useRef<HTMLElement | null>(null);
  useEffect(() => { if (foco) alvo.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, [foco]);
  const [filtro, setFiltro] = useState<Severidade | 'todas'>('todas');
  const { nota, situacao, achados, verificacoes } = relatorio;
  const tom = nota >= 85 ? 'lima' : nota >= 60 ? 'aviso' : 'perigo';
  const aprovadas = verificacoes.filter(v => v.ok).length;
  const visiveis = filtro === 'todas' ? achados : achados.filter(a => a.severidade === filtro);

  return (
    <div className="agente">
      <section className="bloco agente-topo">
        <div className="agente-nota">
          <Medidor pct={nota} rotulo="nota de 0 a 100" tom={tom} sufixo="" />
          <span className={`etiqueta grande tom-${tom}`}>{situacao}</span>
        </div>
        <div className="agente-texto">
          <span className="etiqueta lima"><Sparkles size={13} /> Agente verificador</span>
          <h2>
            {achados.length === 0
              ? 'Planilha conferida: nenhuma falha encontrada.'
              : `Encontrei ${achados.length} ${achados.length === 1 ? 'ponto' : 'pontos'} para conferir em ${n(relatorio.cargasComProblema)} de ${n(relatorio.cargasAnalisadas)} cargas.`}
          </h2>
          <p>
            Passei as {n(relatorio.cargasAnalisadas)} cargas por {verificacoes.length} conferências: romaneios repetidos, pesos,
            placas, datas, documentos dos produtores e coerência dos testes. {aprovadas} passaram sem nenhum problema.
          </p>
          <div className="agente-filtros">
            <button className={`chip ${filtro === 'todas' ? 'ativo' : ''}`} onClick={() => setFiltro('todas')}>Todos <b>{achados.length}</b></button>
            {SEVERIDADES.map(s => {
              const q = achados.filter(a => a.severidade === s).length;
              return q > 0 && (
                <button key={s} className={`chip sev-${s} ${filtro === s ? 'ativo' : ''}`} onClick={() => setFiltro(s)}>
                  {ROTULO_SEVERIDADE[s]} <b>{q}</b>
                </button>
              );
            })}
          </div>
          <button className="upload-mini botao-relatorio" onClick={() => exportarRelatorioAgente(relatorio, arquivo, `relatorio_agente_${nomeSeguro(arquivo.replace(/\.xlsx?$/i, ''))}.xlsx`)}>
            <Download size={17} /> Baixar relatório completo (.xlsx)
          </button>
          <span className="agente-lgpd"><Lock size={13} /> A conferência roda neste navegador. Nenhum dado da planilha é enviado ou salvo.</span>
        </div>
        <ul className="agente-conferencias" aria-label="Conferências feitas">
          {verificacoes.map(v => (
            <li key={v.id} className={v.ok ? 'ok' : 'falha'}>
              {v.ok ? <Check size={14} /> : <ShieldAlert size={14} />}
              <span>{v.titulo}</span>
              {!v.ok && <b>{n(v.qtd)}</b>}
            </li>
          ))}
        </ul>
      </section>

      {achados.length === 0 ? (
        <div className="alertas-empty">
          <ShieldCheck size={48} className="text-green" />
          <h2>Tudo certo com esta planilha</h2>
          <p>Nenhuma das {verificacoes.length} conferências apontou problema.</p>
        </div>
      ) : (
        <div className="achados">
          {visiveis.map(a => {
            const expandido = aberto === a.id;
            return (
              <article key={a.id} ref={a.id === foco ? alvo : undefined} className={`bloco achado sev-${a.severidade}`}>
                <header onClick={() => a.cargas.length > 0 && setAberto(expandido ? null : a.id)}>
                  <span className={`selo sev-${a.severidade}`}><ShieldAlert size={18} /></span>
                  <div className="achado-titulo">
                    <h3>{a.titulo}</h3>
                    <div className="achado-etiquetas">
                      <span className={`etiqueta sev-${a.severidade}`}>{ROTULO_SEVERIDADE[a.severidade]}</span>
                      {a.cargas.length > 0 && <span className="etiqueta">{n(a.cargas.length)} {a.cargas.length === 1 ? 'carga' : 'cargas'}</span>}
                    </div>
                  </div>
                </header>
                <p>{a.descricao}</p>
                <p className="achado-dica"><Lightbulb size={15} /> <span>{a.recomendacao}</span></p>
                {(a.cargas.length > 0 || a.id === 'testagem-contraditoria') && (
                  <div className="achado-acoes">
                    {a.id === 'testagem-contraditoria' && (
                      <button className="btn-outline" onClick={onAbrirAuditoria}><ShieldAlert size={16} /> Abrir Auditoria de Divergências</button>
                    )}
                    {a.cargas.length > 0 && <button className="btn-outline" aria-expanded={expandido} onClick={() => setAberto(expandido ? null : a.id)}>
                      <ChevronDown size={16} className={expandido ? 'virado' : ''} /> {expandido ? 'Ocultar cargas' : 'Ver cargas'}
                    </button>}
                    {a.cargas.length > 0 && <button className="btn-outline" onClick={() => exportarCargasRel(a.cargas, arquivo, `agente_${nomeSeguro(a.titulo)}.xlsx`, 'Achado')}>
                      <Download size={16} /> Baixar (.xlsx)
                    </button>}
                  </div>
                )}
                {expandido && (
                  <>
                    {tabela(a.cargas.slice(0, LIMITE))}
                    {a.cargas.length > LIMITE && <p className="achado-limite">Mostrando as {LIMITE} primeiras de {n(a.cargas.length)}. Baixe a planilha para ver todas.</p>}
                  </>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
