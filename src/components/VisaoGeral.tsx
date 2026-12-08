import { useMemo } from 'react';
import { AlertTriangle, ArrowRight, Printer } from 'lucide-react';
import type { Analise, Entidade } from '../lib/tipos';
import { somarTotais } from '../lib/indicadores';
import { porDia } from '../lib/filtros';
import { massa, nomeFilial, num, pct } from '../lib/formato';
import { GraficoDias } from './GraficoDias';
import { Horas } from './Horas';
import { Composicao } from './Composicao';

interface Props {
  analise: Analise;
  onAbrir: (e: Entidade) => void;
  onIr: (aba: 'filial' | 'produtor' | 'auditoria') => void;
  periodo: string;
}

function Kpi({ rotulo, valor, un, sub, tom }: { rotulo: string; valor: string; un?: string; sub?: string; tom?: 'ok' | 'alerta' }) {
  return (
    <div className={`kpi ${tom ?? ''}`}>
      <span className="kpi-rot">{rotulo}</span>
      <span className="kpi-val num">{valor}{un && <small>{un}</small>}</span>
      {sub && <span className="kpi-sub">{sub}</span>}
    </div>
  );
}

const pctNeg = (e: Entidade) => pct(e.pesoNegativas, e.pesoPositivas + e.pesoNegativas + e.pesoDeclaradas);

export function VisaoGeral({ analise, onAbrir, onIr, periodo }: Props) {
  const t = useMemo(() => somarTotais(analise.produtores), [analise]);
  const dias = useMemo(() => porDia(analise.cargas), [analise]);
  const horas = useMemo(() => {
    const h: Record<number, number> = {};
    for (const f of analise.filiais) for (const k in f.horasCount) h[k] = (h[k] || 0) + f.horasCount[k];
    return h;
  }, [analise]);
  const naoAcomp = useMemo(() => analise.cargas.filter(c => c.naoAcompanhada).length, [analise]);

  const rankingFiliais = useMemo(() => [...analise.filiais]
    .filter(f => f.testadasNegativas > 0)
    .sort((a, b) => pctNeg(b) - pctNeg(a) || b.pesoNegativas - a.pesoNegativas)
    .slice(0, 6), [analise]);

  const testado = t.pesoPositivas + t.pesoNegativas + t.pesoDeclaradas;
  const vol = massa(t.peso);

  return (
    <div className="pagina">
      <header className="pagina-cab">
        <div>
          <h1>Visão geral</h1>
          <p>{periodo}</p>
        </div>
        <button className="botao secundario so-tela" onClick={() => window.print()}>
          <Printer size={16} strokeWidth={1.75} /> Imprimir relatório
        </button>
      </header>

      <section className="kpis">
        <Kpi rotulo="Cargas" valor={num(t.cargas)} sub={`${num(analise.filiais.length)} filiais · ${num(analise.produtores.length)} produtores`} />
        <Kpi rotulo="Volume entregue" valor={vol.valor} un={vol.un} sub={`${pct(t.pesoAuditado, t.peso)}% auditado`} />
        <Kpi rotulo="Negativas" valor={`${pct(t.pesoNegativas, testado)}%`} sub={`${num(t.negativas)} cargas · ${massa(t.pesoNegativas).valor} ${massa(t.pesoNegativas).un}`} tom={t.negativas ? 'alerta' : undefined} />
        <Kpi rotulo="Positivas" valor={`${pct(t.pesoPositivas, testado)}%`} sub={`${num(t.positivas)} cargas · ${massa(t.pesoPositivas).valor} ${massa(t.pesoPositivas).un}`} tom="ok" />
        <Kpi rotulo="Não acompanhadas" valor={num(naoAcomp)} sub={`${pct(naoAcomp, t.cargas)}% das cargas`} tom={naoAcomp ? 'alerta' : undefined} />
      </section>

      <div className="grade-2">
        <section className="cartao span-2">
          <div className="cartao-cab"><h2>Volume entregue por dia</h2><span className="fraco">por resultado do teste</span></div>
          <GraficoDias dias={dias} />
        </section>

        <section className="cartao">
          <div className="cartao-cab">
            <h2>Filiais com mais negativas</h2>
            <button className="link-acao" onClick={() => onIr('filial')}>Ver todas <ArrowRight size={14} /></button>
          </div>
          {rankingFiliais.length === 0 ? <p className="vazio">Nenhuma filial com carga negativa no período.</p> : (
            <ol className="ranking">
              {rankingFiliais.map((f, i) => (
                <li key={f.nome}>
                  <button onClick={() => onAbrir(f)}>
                    <span className="ranking-pos num">{i + 1}</span>
                    <span className="ranking-nome">
                      <strong>{nomeFilial(f.nome)}</strong>
                      <Composicao pos={f.pesoPositivas} neg={f.pesoNegativas} dec={f.pesoDeclaradas} />
                    </span>
                    <span className="ranking-val num"><b className="txt-alerta">{pctNeg(f)}%</b><small>{num(f.testadasNegativas)} cargas</small></span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section className="cartao">
          <div className="cartao-cab">
            <h2>Produtores em alerta</h2>
            <button className="link-acao" onClick={() => onIr('auditoria')}>Ver divergências <ArrowRight size={14} /></button>
          </div>
          {analise.alertas.length === 0 ? <p className="vazio">Nenhuma testagem contraditória no período.</p> : (
            <ul className="lista-alertas">
              {analise.alertas.slice(0, 6).map(a => {
                const p = analise.produtores.find(x => x.nome === a.produtor);
                return (
                  <li key={a.produtor}>
                    <button onClick={() => p && onAbrir(p)}>
                      <AlertTriangle size={16} strokeWidth={1.75} className="txt-alerta" />
                      <span className="ranking-nome"><strong>{a.produtor}</strong>
                        <span className="fraco">{p ? `${p.testadasNegativas} neg. · ${p.testadasPositivas} pos. · ${p.declaradas} decl.` : ''}</span>
                      </span>
                      <ArrowRight size={14} className="fraco" />
                    </button>
                  </li>
                );
              })}
              {analise.alertas.length > 6 && <li className="fraco mais-itens">+{analise.alertas.length - 6} produtores</li>}
            </ul>
          )}
        </section>

        <section className="cartao">
          <div className="cartao-cab"><h2>Composição dos testes</h2><span className="fraco">por peso</span></div>
          <Composicao pos={t.pesoPositivas} neg={t.pesoNegativas} dec={t.pesoDeclaradas} legenda />
          <dl className="mini-tabela">
            <div><dt>Declaradas</dt><dd className="num">{num(t.declaradas)}</dd></div>
            <div><dt>Participantes</dt><dd className="num">{num(t.participantes)}</dd></div>
            <div><dt>Sem teste</dt><dd className="num">{num(t.outros)}</dd></div>
          </dl>
        </section>

        <section className="cartao">
          <div className="cartao-cab"><h2>Horário das cargas</h2><span className="fraco">todas as filiais</span></div>
          <Horas contagem={horas} />
        </section>
      </div>
    </div>
  );
}
