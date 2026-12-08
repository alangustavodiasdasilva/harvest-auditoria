import { ArrowUpRight, ShieldAlert, ShieldCheck } from 'lucide-react';
import { type RelatorioAgente } from './lib/agente';
import { emToneladas, porDia } from './lib/resumo';
import type { Alerta, Carga, Entidade } from './lib/tipos';

const n = (v: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(v);
const pct = (parte: number, total: number) => (total > 0 ? Math.round((parte / total) * 100) : 0);

interface Props {
  cargas: Carga[];
  filiais: Entidade[];
  produtores: Entidade[];
  alertas: Alerta[];
  relatorio: RelatorioAgente;
  /** Abre uma lista de cargas (todas, ou já filtrada por negativas / não acompanhadas). */
  onAbrirLista: (titulo: string, cargas: Carga[]) => void;
  onAbrirProdutor: (carga: Carga) => void;
  onAbrirAuditoria: () => void;
  onAbrirAgente: (id?: string) => void;
}

/** Topo do painel: quatro respostas, o gráfico por dia e a fila do que conferir primeiro. */
export function Resumo({ cargas, filiais, produtores, alertas, relatorio, onAbrirLista, onAbrirProdutor, onAbrirAuditoria, onAbrirAgente }: Props) {
  const total = cargas.length;
  const de = (classe: Carga['classe']) => cargas.filter(c => c.classe === classe);
  const positivas = de('positiva'), negativas = de('negativa'), declaradas = de('declarada'), participantes = de('participante'), semTeste = de('outro');
  const testadas = positivas.length + negativas.length;
  const naoAcomp = cargas.filter(c => c.naoAcompanhada);
  const pesoTotal = cargas.reduce((s, c) => s + c.peso, 0);
  const pesoNeg = negativas.reduce((s, c) => s + c.peso, 0);

  const dias = porDia(cargas);
  const periodo = dias.length ? (dias.length === 1 ? dias[0].rotulo : `${dias[0].rotulo} a ${dias[dias.length - 1].rotulo}`) : 'sem datas';
  const maxDia = Math.max(...dias.map(d => d.cargas), 1);
  // no máximo uns 7 rótulos de data no eixo, espalhados
  const passo = Math.max(1, Math.ceil(dias.length / 7));

  const composicao = [
    { rotulo: 'Positivas', q: positivas.length, cor: 'var(--lima)' },
    { rotulo: 'Negativas', q: negativas.length, cor: 'var(--perigo)' },
    { rotulo: 'Declaradas', q: declaradas.length, cor: 'rgba(var(--texto-rgb), 0.55)' },
    { rotulo: 'Participantes', q: participantes.length, cor: 'var(--info)' },
    { rotulo: 'Sem teste', q: semTeste.length, cor: 'rgba(var(--texto-rgb), 0.22)' },
  ].filter(f => f.q > 0);

  // fila: primeiro os produtores com indício forte, depois os indícios do agente
  const fortes = alertas.filter(a => a.forca === 'forte').slice(0, 3);
  const indicios = relatorio.achados.filter(a => a.grupo === 'indicio' && a.id !== 'testagem-contraditoria').slice(0, 6 - fortes.length);
  const restam = alertas.length - fortes.length;

  return (
    <section className="resumo" aria-label="Resumo da planilha">
      <div className="indicadores">
        <button className="indicador" onClick={() => onAbrirLista('Todas as cargas', cargas)} title="Ver todas as cargas">
          <small>Cargas na planilha</small>
          <strong>{n(total)}</strong>
          <span>{emToneladas(pesoTotal)} t · {periodo} · {filiais.length} {filiais.length === 1 ? 'filial' : 'filiais'}</span>
        </button>
        <button className="indicador" onClick={() => onAbrirLista('Cargas testadas', [...positivas, ...negativas])} title="Ver as cargas que tiveram teste">
          <small>Foram testadas</small>
          <strong>{pct(testadas, total)}<i>%</i></strong>
          <span>{n(testadas)} de {n(total)} · {n(declaradas.length)} declaradas</span>
        </button>
        <button className={`indicador ${negativas.length ? 'alerta' : ''}`} onClick={() => onAbrirLista('Cargas negativas', negativas)} title="Ver as cargas negativas" disabled={!negativas.length}>
          <small>Negativas</small>
          <strong>{n(negativas.length)}</strong>
          <span>{testadas ? `${pct(negativas.length, testadas)}% das testadas · ` : ''}{emToneladas(pesoNeg)} t</span>
        </button>
        <button className={`indicador ${alertas.length ? 'alerta' : ''}`} onClick={onAbrirAuditoria} title="Abrir a Auditoria de Divergências">
          <small>Produtores com divergência</small>
          <strong>{n(alertas.length)}<i>de {n(produtores.length)}</i></strong>
          <span>negativa junto com positiva ou declarada</span>
        </button>
        <button className={`indicador ${pct(naoAcomp.length, total) >= 20 ? 'atencao' : ''}`} onClick={() => onAbrirLista('Cargas não acompanhadas', naoAcomp)} title="Ver as cargas não acompanhadas" disabled={!naoAcomp.length}>
          <small>Não acompanhadas</small>
          <strong>{n(naoAcomp.length)}</strong>
          <span>{pct(naoAcomp.length, total)}% das cargas</span>
        </button>
      </div>

      <div className="bloco composto">
        <div className="bloco-topo"><h2>Resultado das cargas</h2><span className="etiqueta">% de todas as cargas</span></div>
        <div className="composicao grande" role="img" aria-label={composicao.map(f => `${f.rotulo} ${f.q}`).join(', ')}>
          {composicao.map(f => <i key={f.rotulo} style={{ flexGrow: f.q, background: f.cor }} title={`${f.rotulo}: ${n(f.q)}`} />)}
        </div>
        <ul className="chaves">
          {composicao.map(f => (
            <li key={f.rotulo}><i style={{ background: f.cor }} /><span>{f.rotulo}</span><b>{n(f.q)}</b><small>{pct(f.q, total)}%</small></li>
          ))}
        </ul>
      </div>

      <div className="bloco por-dia">
        <div className="bloco-topo"><h2>Cargas por dia</h2><span className="etiqueta">por resultado</span></div>
        {dias.length === 0 ? <p className="grafico-vazio">As cargas não têm data legível.</p> : (
          <>
            <div className="colunas-dia" role="img" aria-label={`Cargas por dia de ${periodo}`}>
              {dias.map(d => (
                <div key={d.ts} title={`${d.rotulo} · ${d.cargas} cargas · ${d.negativas} negativas · ${d.positivas} positivas`}>
                  <i className="neg" style={{ height: `${(d.negativas / maxDia) * 100}%` }} />
                  <i className="pos" style={{ height: `${(d.positivas / maxDia) * 100}%` }} />
                  <i className="res" style={{ height: `${((d.cargas - d.negativas - d.positivas) / maxDia) * 100}%` }} />
                </div>
              ))}
            </div>
            <div className="eixo-dia">
              {dias.map((d, i) => <span key={d.ts}>{i % passo === 0 || i === dias.length - 1 ? d.rotulo : ''}</span>)}
            </div>
            <ul className="chaves linha">
              <li><i style={{ background: 'rgba(var(--texto-rgb), 0.45)' }} /><span>Declaradas e outras</span></li>
              <li><i style={{ background: 'var(--lima)' }} /><span>Positivas</span></li>
              <li><i style={{ background: 'var(--perigo)' }} /><span>Negativas</span></li>
              <li className="max"><span>maior dia: {n(maxDia)} cargas</span></li>
            </ul>
          </>
        )}
      </div>

      <div className="bloco atencao">
        <div className="bloco-topo">
          <h2>O que conferir primeiro</h2>
          <button className="botao-seta" onClick={() => onAbrirAgente()} title="Abrir o agente verificador" aria-label="Abrir o agente verificador"><ArrowUpRight size={18} /></button>
        </div>
        {fortes.length + indicios.length === 0 ? (
          <div className="atencao-vazio"><ShieldCheck size={28} /><p>{alertas.length ? 'Nenhum indício forte. Veja os demais na Auditoria.' : 'Nenhum indício encontrado nesta planilha.'}</p></div>
        ) : (
          <ul className="atencao-lista">
            {fortes.map((a, i) => (
              <li key={`a${i}`}>
                <button onClick={() => a.cargasEnvolvidas[0] && onAbrirProdutor(a.cargasEnvolvidas[0])} title={`Abrir o extrato de ${a.produtor}`}>
                  <span className="selo sev-critica"><ShieldAlert size={15} /></span>
                  <span className="atencao-texto"><b>{a.produtor}</b><small>{a.motivo}</small></span>
                </button>
              </li>
            ))}
            {indicios.map(a => (
              <li key={a.id}>
                <button onClick={() => onAbrirAgente(a.id)}>
                  <span className={`selo sev-${a.severidade}`}><ShieldAlert size={15} /></span>
                  <span className="atencao-texto"><b>{a.titulo}</b><small>{n(a.cargas.length)} {a.cargas.length === 1 ? 'carga' : 'cargas'}</small></span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {restam > 0 && <button className="ver-tudo" onClick={onAbrirAuditoria}>Ver os outros {restam} produtores com divergência</button>}
      </div>
    </section>
  );
}
