import { ArrowUpRight, Building2, CalendarDays, ShieldAlert, ShieldCheck, Sparkles, Truck, Users } from 'lucide-react';
import { AreaMini, BarrasHora, Gomos, LinhaPontos, Medidor, Pirulitos, Rosca } from './Graficos';
import { ROTULO_SEVERIDADE, type RelatorioAgente } from './lib/agente';
import { emToneladas, porDia } from './lib/resumo';
import type { Carga, Entidade } from './lib/tipos';

const n = (v: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(v);
const pct = (parte: number, total: number) => (total > 0 ? Math.round((parte / total) * 100) : 0);

interface Props {
  cargas: Carga[];
  filiais: Entidade[];
  produtores: Entidade[];
  relatorio: RelatorioAgente;
  /** Abre a seção do agente; com id, já no achado indicado. */
  onAbrirAgente: (id?: string) => void;
}

/** Painel de resumo no topo das visões de filiais e produtores. */
export function Resumo({ cargas, filiais, produtores, relatorio, onAbrirAgente }: Props) {
  const dias = porDia(cargas);
  const pesoTotal = cargas.reduce((s, c) => s + c.peso, 0);
  const cont = { positiva: 0, negativa: 0, declarada: 0, participante: 0, outro: 0 };
  const horas: Record<number, number> = {};
  let acompanhadas = 0;
  for (const c of cargas) {
    cont[c.classe]++;
    if (!c.naoAcompanhada) acompanhadas++;
    if (c.horario.includes(':')) { const h = parseInt(c.horario, 10); if (h >= 0 && h < 24) horas[h] = (horas[h] || 0) + 1; }
  }
  // mesma base da rosca ao lado (número de cargas); só entram as que tiveram teste: Positiva ou Negativa
  const testadas = cont.positiva + cont.negativa;
  const pctPositiva = pct(cont.positiva, testadas);
  const pctAcomp = pct(acompanhadas, cargas.length);

  const acumulado = dias.reduce<number[]>((l, d) => [...l, (l[l.length - 1] ?? 0) + d.peso], []);
  const ultimos = dias.slice(-7);
  const ultimo = dias[dias.length - 1], anterior = dias[dias.length - 2];
  const media = dias.length ? Math.round(cargas.filter(c => c.timestamp).length / dias.length) : 0;
  const tendencia = ultimo && anterior ? (ultimo.cargas > anterior.cargas ? 'Subindo' : ultimo.cargas < anterior.cargas ? 'Caindo' : 'Estável') : null;
  const periodo = dias.length ? (dias.length === 1 ? dias[0].rotulo : `${dias[0].rotulo} a ${ultimo.rotulo}`) : 'sem datas';

  const fatias = [
    { rotulo: 'Positivas', valor: cont.positiva, cor: 'var(--lima)' },
    { rotulo: 'Declaradas', valor: cont.declarada, cor: 'rgba(var(--texto-rgb), 0.82)' },
    { rotulo: 'Negativas', valor: cont.negativa, cor: 'var(--perigo)' },
    { rotulo: 'Participantes', valor: cont.participante, cor: 'var(--info)' },
    { rotulo: 'Sem teste', valor: cont.outro, cor: 'rgba(var(--texto-rgb), 0.3)' },
  ].filter(f => f.valor > 0 || f.rotulo === 'Positivas' || f.rotulo === 'Negativas' || f.rotulo === 'Declaradas');

  const destaque = relatorio.achados.slice(0, 4);

  return (
    <section className="resumo" aria-label="Resumo da planilha">
      <div className="bloco heroi">
        <div className="heroi-topo">
          <span className="etiqueta lima"><i className="ponto" /> Planilha em análise</span>
          <span className="etiqueta"><CalendarDays size={13} /> {periodo}</span>
        </div>
        <div className="heroi-numero">
          <span className="rot">Volume entregue</span>
          <strong>{emToneladas(pesoTotal)}<small>t</small></strong>
          <span className="sub">{n(pesoTotal)} kg em {n(cargas.length)} cargas</span>
        </div>
        <div className="heroi-fatos">
          <div><Truck size={16} /><b>{n(cargas.length)}</b><span>cargas</span></div>
          <div><Building2 size={16} /><b>{n(filiais.length)}</b><span>{filiais.length === 1 ? 'filial' : 'filiais'}</span></div>
          <div><Users size={16} /><b>{n(produtores.length)}</b><span>{produtores.length === 1 ? 'produtor' : 'produtores'}</span></div>
        </div>
        <div className="heroi-acomp">
          <div className="linha-rot"><span>Cargas acompanhadas</span><b>{pctAcomp}%</b></div>
          <Gomos pct={pctAcomp} />
        </div>
      </div>

      <div className="bloco visao">
        <div className="bloco-topo">
          <h2>Visão geral</h2>
          <span className="etiqueta">{dias.length} {dias.length === 1 ? 'dia' : 'dias'} com carga</span>
        </div>
        <div className="minis">
          <div className="mini">
            <div className="mini-topo"><span>Volume acumulado</span></div>
            <div className="mini-valor"><strong>{emToneladas(pesoTotal)}<small>t</small></strong></div>
            <AreaMini valores={acumulado} descricao="Volume acumulado dia a dia" />
          </div>
          <div className="mini">
            <div className="mini-topo"><span>Cargas por dia</span></div>
            <div className="mini-valor"><strong>{n(media)}<small>em média</small></strong></div>
            <Pirulitos itens={ultimos.map(d => ({ rotulo: d.rotulo, valor: d.cargas }))} />
          </div>
          <div className="mini">
            <div className="mini-topo"><span>Último dia{ultimo ? ` · ${ultimo.rotulo}` : ''}</span></div>
            <div className="mini-valor">
              <strong>{n(ultimo?.cargas ?? 0)}<small>cargas</small></strong>
              {tendencia && <span className={`etiqueta ${tendencia === 'Caindo' ? '' : 'lima'}`}>{tendencia}</span>}
            </div>
            <LinhaPontos valores={dias.map(d => d.cargas)} descricao="Cargas por dia no período" />
          </div>
          <div className="mini">
            <div className="mini-topo"><span>Positivas entre as testadas</span></div>
            <Medidor pct={pctPositiva} rotulo={`${n(cont.positiva)} de ${n(testadas)} testadas`} />
          </div>
        </div>
      </div>

      <div className="bloco mix">
        <div className="bloco-topo"><h2>Resultado dos testes</h2><span className="etiqueta">% de todas as cargas</span></div>
        <div className="mix-corpo">
          <Rosca fatias={fatias} centro={n(cargas.length)} legenda="cargas" />
          <ul className="legenda">
            {fatias.map(f => (
              <li key={f.rotulo}>
                <i style={{ background: f.cor }} />
                <span>{f.rotulo}</span>
                <b>{pct(f.valor, cargas.length)}%</b>
                <small>{n(f.valor)}</small>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="bloco horas">
        <div className="bloco-topo">
          <h2>Cargas por hora</h2>
          <span className="etiqueta">hora do dia</span>
        </div>
        <BarrasHora contagem={horas} />
      </div>

      <div className="bloco atencao">
        <div className="bloco-topo">
          <h2><Sparkles size={16} /> Agente verificador</h2>
          <button className="botao-seta" onClick={() => onAbrirAgente()} title="Abrir o relatório do agente" aria-label="Abrir o relatório do agente"><ArrowUpRight size={18} /></button>
        </div>
        {destaque.length === 0 ? (
          <div className="atencao-vazio"><ShieldCheck size={28} /><p>Nenhuma falha encontrada nas {relatorio.verificacoes.length} conferências.</p></div>
        ) : (
          <ul className="atencao-lista">
            {destaque.map(a => (
              <li key={a.id}>
                <button onClick={() => onAbrirAgente(a.id)}>
                  <span className={`selo sev-${a.severidade}`}><ShieldAlert size={15} /></span>
                  <span className="atencao-texto">
                    <b>{a.titulo}</b>
                    <small>{ROTULO_SEVERIDADE[a.severidade]}{a.cargas.length ? ` · ${n(a.cargas.length)} ${a.cargas.length === 1 ? 'carga' : 'cargas'}` : ''}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {relatorio.achados.length > destaque.length && (
          <button className="ver-tudo" onClick={() => onAbrirAgente()}>Ver os {relatorio.achados.length} achados</button>
        )}
      </div>
    </section>
  );
}
