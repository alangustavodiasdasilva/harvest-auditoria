import { useState, type ReactNode } from 'react';
import { Building2, CalendarClock, ClipboardList, Download, Layers, ShieldAlert, Truck, Users } from 'lucide-react';
import { DIAS_SEMANA, concentracao, emVariasFiliais, maisNegativas, porDiaEHora, porFilial, porPlaca, porSemana, porVisita } from './lib/levantamentos';
import { exportarLevantamentos, semCnpj } from './lib/relatorios';
import { emToneladas } from './lib/resumo';
import type { Carga, Entidade } from './lib/tipos';

const n = (v: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(v);
const p1 = (v: number) => `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(v)}%`;
const CURTO = 8;

interface Props {
  cargas: Carga[];
  filiais: Entidade[];
  produtores: Entidade[];
  arquivo: string;
  onAbrirEntidade: (e: Entidade) => void;
  onAbrirLista: (titulo: string, cargas: Carga[]) => void;
}

/** Bloco de um levantamento: título, a conclusão em uma frase e a tabela, com "ver todos". */
function Bloco({ icone, titulo, conclusao, total, largo, children }: { icone: ReactNode; titulo: string; conclusao: ReactNode; total?: number; largo?: boolean; children: (limite: number) => ReactNode }) {
  const [tudo, setTudo] = useState(false);
  return (
    <section className={`bloco levantamento ${largo ? 'largo' : ''}`}>
      <div className="bloco-topo"><h2>{icone} {titulo}</h2></div>
      <p className="lev-conclusao">{conclusao}</p>
      {children(tudo ? Infinity : CURTO)}
      {total !== undefined && total > CURTO && (
        <button className="ver-tudo" onClick={() => setTudo(!tudo)}>{tudo ? 'Mostrar só os primeiros' : `Ver todos os ${n(total)}`}</button>
      )}
    </section>
  );
}

/** Barra fina proporcional, para comparar linhas de relance. */
const Barra = ({ valor, max, tom = '' }: { valor: number; max: number; tom?: string }) => (
  <span className={`lev-barra ${tom}`}><i style={{ width: `${max > 0 ? Math.max(2, (valor / max) * 100) : 0}%` }} /></span>
);

export function Levantamentos({ cargas, filiais, produtores, arquivo, onAbrirEntidade, onAbrirLista }: Props) {
  const fil = porFilial(filiais);
  const conc = concentracao(produtores);
  const negs = maisNegativas(produtores);
  const placas = porPlaca(cargas);
  const visitas = porVisita(cargas);
  const mapa = porDiaEHora(cargas);
  const semanas = porSemana(cargas);
  const varias = emVariasFiliais(produtores);

  const semTeste = fil.filter(f => f.testadas === 0).length;
  const piorFilial = [...fil].filter(f => f.testadas >= 5).sort((a, b) => b.pctNegativas - a.pctNegativas)[0];
  const totalNeg = negs.reduce((s, l) => s + l.negativas, 0);
  const cincoNeg = negs.slice(0, 5).reduce((s, l) => s + l.negativas, 0);
  const placasVarios = placas.filter(p => p.produtores > 1);
  const placasOpostas = placas.filter(p => p.resultadosOpostos);
  const pico = mapa.celulas.flatMap((l, d) => l.map((c, i) => ({ d, h: mapa.horas[i], q: c.cargas.length }))).sort((a, b) => b.q - a.q)[0];
  const maxSemana = Math.max(0, ...semanas.map(s => s.cargas.length));
  const maxFilial = Math.max(0, ...fil.map(f => f.cargas));

  return (
    <div className="levantamentos">
      <div className="dashboard-header glass-panel">
        <div className="auditoria-header">
          <h2>Levantamentos</h2>
          <p>Cruzamentos prontos sobre as cargas que estão na tela (respeitam o período e a filial escolhidos acima). Clique em qualquer linha para ver as cargas.</p>
          <button className="btn-outline botao-baixar" onClick={() => exportarLevantamentos(cargas, filiais, produtores, arquivo, 'levantamentos.xlsx')}>
            <Download size={16} /> Baixar todos os levantamentos (.xlsx)
          </button>
        </div>
      </div>

      <div className="lev-grade">
        <Bloco icone={<Building2 size={17} />} titulo="Teste e acompanhamento por filial" total={fil.length} largo
          conclusao={<>
            {semTeste > 0 ? <><b>{semTeste} de {fil.length}</b> {semTeste === 1 ? 'filial não teve' : 'filiais não tiveram'} nenhuma carga testada. </> : <>Todas as {fil.length} filiais tiveram carga testada. </>}
            {piorFilial && piorFilial.negativas > 0 && <>Maior taxa de negativas: <b>{piorFilial.nome}</b>, com {p1(piorFilial.pctNegativas)} das testadas.</>}
          </>}>
          {lim => (
            <div className="table-wrapper lev-tabela">
              <table className="loads-table">
                <thead><tr><th>Filial</th><th className="align-right">Cargas</th><th className="align-right">Testadas</th><th className="align-right">Negativas</th><th className="align-right">Não acomp.</th><th className="align-right">Produtores</th></tr></thead>
                <tbody>
                  {fil.slice(0, lim).map((f, i) => (
                    <tr key={i} className="linha-clicavel" onClick={() => onAbrirEntidade(f.entidade)}>
                      <td><button className="link-celula" title={`Abrir o extrato de ${f.nome}`}><span>{f.nome}</span></button><Barra valor={f.cargas} max={maxFilial} /></td>
                      <td className="align-right">{n(f.cargas)}<small>{emToneladas(f.peso)} t</small></td>
                      <td className={`align-right ${f.testadas === 0 ? 'text-orange' : ''}`}>{p1(f.pctTestadas)}<small>{n(f.testadas)} cargas</small></td>
                      <td className={`align-right ${f.negativas ? 'text-red' : ''}`}>{n(f.negativas)}<small>{f.testadas ? `${p1(f.pctNegativas)} das testadas` : 'sem teste'}</small></td>
                      <td className={`align-right ${f.pctNaoAcompanhadas >= 20 ? 'text-orange' : ''}`}>{p1(f.pctNaoAcompanhadas)}<small>{n(f.naoAcompanhadas)} cargas</small></td>
                      <td className="align-right">{n(f.produtores)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Bloco>

        <Bloco icone={<Layers size={17} />} titulo="Concentração do volume" total={conc.linhas.length}
          conclusao={conc.linhas.length ? <>Os {Math.min(10, conc.linhas.length)} maiores produtores entregaram <b>{p1(conc.pctDosDezMaiores)}</b> do volume. <b>{n(conc.metade)}</b> {conc.metade === 1 ? 'produtor soma' : 'produtores somam'} metade de tudo.</> : 'Sem produtores.'}>
          {lim => (
            <ul className="lev-lista">
              {conc.linhas.slice(0, lim).map((l, i) => (
                <li key={i}><button onClick={() => onAbrirEntidade(l.entidade)} title={`Abrir o extrato de ${l.nome}`}>
                  <span className="lev-pos">{i + 1}</span>
                  <span className="lev-nome"><b>{l.nome}</b><Barra valor={l.peso} max={conc.linhas[0].peso} /></span>
                  <span className="lev-num">{emToneladas(l.peso)} t<small>{p1(l.pct)} · acumulado {p1(l.pctAcumulado)}</small></span>
                </button></li>
              ))}
            </ul>
          )}
        </Bloco>

        <Bloco icone={<ShieldAlert size={17} />} titulo="Produtores com mais negativas" total={negs.length}
          conclusao={negs.length ? <><b>{n(negs.length)}</b> {negs.length === 1 ? 'produtor teve' : 'produtores tiveram'} carga negativa. Os {Math.min(5, negs.length)} primeiros somam <b>{n(cincoNeg)} de {n(totalNeg)}</b> negativas.</> : 'Nenhum produtor teve carga negativa.'}>
          {lim => (
            <ul className="lev-lista">
              {negs.slice(0, lim).map((l, i) => (
                <li key={i}><button onClick={() => onAbrirEntidade(l.entidade)} title={`Abrir o extrato de ${l.nome}`}>
                  <span className="lev-pos">{i + 1}</span>
                  <span className="lev-nome"><b>{l.nome}</b><Barra valor={l.negativas} max={negs[0].negativas} tom="perigo" /></span>
                  <span className="lev-num text-red">{n(l.negativas)} neg.<small>{n(l.positivas)} pos. · {n(l.declaradas)} decl. · {l.filiais} {l.filiais === 1 ? 'filial' : 'filiais'}</small></span>
                </button></li>
              ))}
            </ul>
          )}
        </Bloco>

        <Bloco icone={<Truck size={17} />} titulo="Caminhões" total={placas.length}
          conclusao={placas.length ? <><b>{n(placas.length)}</b> caminhões na planilha. <b>{n(placasVarios.length)}</b> {placasVarios.length === 1 ? 'levou' : 'levaram'} carga de mais de um produtor e <b className={placasOpostas.length ? 'text-red' : ''}>{n(placasOpostas.length)}</b> {placasOpostas.length === 1 ? 'teve' : 'tiveram'} Negativa e também Positiva ou Declarada.</> : 'A planilha não tem placas.'}>
          {lim => (
            <ul className="lev-lista">
              {[...placasOpostas, ...placas.filter(p => !p.resultadosOpostos)].slice(0, lim).map((p, i) => (
                <li key={i}><button onClick={() => onAbrirLista(`Cargas do caminhão ${p.placa}`, p.cargas)} title={`Ver as cargas do caminhão ${p.placa}`}>
                  <span className="plate-num">{p.placa}</span>
                  <span className="lev-nome">{p.resultadosOpostos && <span className="etiqueta sev-critica">resultados opostos</span>}{p.produtores > 1 && <span className="etiqueta">{p.produtores} produtores</span>}{p.filiais > 1 && <span className="etiqueta">{p.filiais} filiais</span>}</span>
                  <span className="lev-num">{n(p.cargas.length)} {p.cargas.length === 1 ? 'carga' : 'cargas'}<small>{emToneladas(p.peso)} t{p.negativas ? ` · ${p.negativas} neg.` : ''}</small></span>
                </button></li>
              ))}
            </ul>
          )}
        </Bloco>

        <Bloco icone={<ClipboardList size={17} />} titulo="Visitas de auditoria" total={visitas.length}
          conclusao={visitas.length ? <><b>{n(visitas.length)}</b> {visitas.length === 1 ? 'visita' : 'visitas'}, em média <b>{n(Math.round(cargas.length / visitas.length))}</b> cargas cada.{visitas.some(v => v.pctNaoAcompanhadas >= 20) && <> <b className="text-orange">{visitas.filter(v => v.pctNaoAcompanhadas >= 20).length}</b> com 20% ou mais de cargas não acompanhadas.</>}</> : 'A planilha não traz código de visita nem auditor.'}>
          {lim => (
            <ul className="lev-lista">
              {visitas.slice(0, lim).map((v, i) => (
                <li key={i}><button onClick={() => onAbrirLista(`Cargas da visita ${v.visita}`, v.cargas)} title={`Ver as cargas da visita ${v.visita}`}>
                  <span className="plate-num">{v.visita}</span>
                  <span className="lev-nome"><small>{v.dias} {v.dias === 1 ? 'dia' : 'dias'} · {v.filiais} {v.filiais === 1 ? 'filial' : 'filiais'} · {n(v.testadas)} testadas{v.negativas ? ` · ${v.negativas} neg.` : ''}</small></span>
                  <span className={`lev-num ${v.pctNaoAcompanhadas >= 20 ? 'text-orange' : ''}`}>{n(v.cargas.length)} cargas<small>{p1(v.pctNaoAcompanhadas)} não acomp.</small></span>
                </button></li>
              ))}
            </ul>
          )}
        </Bloco>

        <Bloco icone={<Users size={17} />} titulo="Produtores em mais de uma filial" total={varias.length}
          conclusao={varias.length ? <><b>{n(varias.length)}</b> de {n(produtores.length)} produtores entregaram em mais de uma filial.</> : 'Nenhum produtor entregou em mais de uma filial.'}>
          {lim => (
            <ul className="lev-lista">
              {varias.slice(0, lim).map((p, i) => (
                <li key={i}><button onClick={() => onAbrirEntidade(p)} title={`Abrir o extrato de ${p.nome}`}>
                  <span className="lev-pos">{p.ligados.length}</span>
                  <span className="lev-nome"><b>{p.nome}</b><small>{p.subitems.map(semCnpj).join(' · ')}</small></span>
                  <span className="lev-num">{n(p.totalCargas)} cargas<small>{p.testadasNegativas ? `${p.testadasNegativas} neg.` : 'sem negativas'}</small></span>
                </button></li>
              ))}
            </ul>
          )}
        </Bloco>

        <Bloco icone={<CalendarClock size={17} />} titulo="Semana a semana" total={semanas.length}
          conclusao={semanas.length ? <>{n(semanas.length)} {semanas.length === 1 ? 'semana' : 'semanas'} com carga. A barra mostra o volume; ao lado, quanto foi testado e a taxa de negativas.</> : 'As cargas não têm data legível.'}>
          {lim => (
            <ul className="lev-lista">
              {semanas.slice(0, lim).map((s, i) => (
                <li key={i}><button onClick={() => onAbrirLista(`Cargas de ${s.rotulo}`, s.cargas)} title={`Ver as cargas de ${s.rotulo}`}>
                  <span className="lev-nome"><b>{s.rotulo}</b><Barra valor={s.cargas.length} max={maxSemana} /></span>
                  <span className="lev-num">{n(s.cargas.length)} cargas<small>{p1(s.pctTestadas)} testadas{s.testadas ? ` · ${p1(s.pctNegativas)} negativas` : ''}</small></span>
                </button></li>
              ))}
            </ul>
          )}
        </Bloco>

        <Bloco icone={<CalendarClock size={17} />} titulo="Quando as cargas chegam" largo
          conclusao={pico && pico.q > 0 ? <>Maior movimento: <b>{DIAS_SEMANA[pico.d]} às {String(pico.h).padStart(2, '0')}h</b>, com {n(pico.q)} cargas. Quanto mais forte a cor, mais cargas; o ponto vermelho marca hora com negativa.{mapa.semHora > 0 && ` ${n(mapa.semHora)} cargas sem data ou hora ficaram de fora.`}</> : 'As cargas não têm data e hora para montar o mapa.'}>
          {() => mapa.horas.length > 0 && (
            <div className="lev-mapa" style={{ gridTemplateColumns: `2.6rem repeat(${mapa.horas.length}, minmax(0, 1fr))` }}>
              <span />
              {mapa.horas.map(h => <span key={h} className="lev-mapa-hora">{String(h).padStart(2, '0')}</span>)}
              {mapa.celulas.map((linha, d) => linha.every(c => c.cargas.length === 0) ? null : [
                <span key={`d${d}`} className="lev-mapa-dia">{DIAS_SEMANA[d]}</span>,
                ...linha.map((c, i) => (
                  <button key={`${d}-${i}`} className="lev-celula" disabled={!c.cargas.length}
                    style={{ background: c.cargas.length ? `rgba(var(--lima-rgb), ${0.12 + 0.78 * (c.cargas.length / mapa.max)})` : undefined }}
                    title={c.cargas.length ? `${DIAS_SEMANA[d]} ${String(mapa.horas[i]).padStart(2, '0')}h · ${c.cargas.length} cargas${c.negativas ? ` · ${c.negativas} negativas` : ''}` : undefined}
                    aria-label={`${DIAS_SEMANA[d]} ${mapa.horas[i]}h: ${c.cargas.length} cargas`}
                    onClick={() => onAbrirLista(`Cargas de ${DIAS_SEMANA[d]} às ${String(mapa.horas[i]).padStart(2, '0')}h`, c.cargas)}>
                    {c.cargas.length > 0 && <b>{c.cargas.length}</b>}{c.negativas > 0 && <i />}
                  </button>
                )),
              ])}
            </div>
          )}
        </Bloco>
      </div>
    </div>
  );
}
