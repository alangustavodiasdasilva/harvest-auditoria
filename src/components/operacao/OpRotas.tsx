import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, Car, Download, Printer, UserRound } from 'lucide-react';
import type { Operacao } from '../../hooks/useOperacao';
import type { Dia, Itinerario, Parada, Periodo } from '../../lib/operacao/tipos';
import { DIAS } from '../../lib/operacao/tipos';
import { hhmm } from '../../lib/operacao/config';
import { CORES_ROTA } from '../../lib/operacao/cores';
import { planejarDia } from '../../lib/operacao/rotas';
import { MapaOperacao } from './MapaOperacao';
import { SeletorDistrito } from './SeletorDistrito';
import { situacaoDistrito } from '../../lib/operacao/pendentes';
import type { Aba } from '../Lateral';

const DIAS_IDX = [0, 1, 2, 3, 4, 5, 6] as Dia[];
const PERIODOS: { id: Periodo | 'todos'; rotulo: string }[] = [
  { id: 'todos', rotulo: 'Dia inteiro' }, { id: 'manha', rotulo: 'Manhã' }, { id: 'almoco', rotulo: 'Almoço / troca' }, { id: 'noite', rotulo: 'Noite' },
];
const ROTULO_PERIODO: Record<Periodo, string> = { manha: 'Manhã', almoco: 'Almoço', noite: 'Noite' };
/** Pendências que são falta de cadastro (já resumidas no aviso do topo), não falta de motorista. */
const ehCadastro = (motivo: string) => /sem cidade|sem localização|apagada do cadastro/i.test(motivo);

function textoParada(p: Parada, nome: (id: string) => string) {
  const quem = p.pessoas.map(nome).join(', ');
  switch (p.tipo) {
    case 'saida-casa': return `Sai de ${p.lugar}`;
    case 'chegada-casa': return `Chega em ${p.lugar}`;
    case 'embarque': return `Busca ${quem} em ${p.lugar}`;
    case 'desembarque': return `Deixa ${quem} em ${p.lugar}`;
    case 'chegada-unidade': return `Chega em ${p.lugar}${quem ? ` (deixa ${quem})` : ''}`;
    case 'saida-unidade': return `Sai de ${p.lugar}${quem ? ` (com ${quem})` : ''}`;
  }
}

/** Rotas de carona do dia para o distrito: quem leva quem, com horário, desenhado no mapa. */
export function OpRotas({ op, onIr }: { op: Operacao; onIr: (a: Aba) => void }) {
  const { estado, distrito } = op;
  const hoje = new Date().getDay() as Dia;
  const [dia, setDia] = useState<Dia>(hoje);
  const [periodo, setPeriodo] = useState<Periodo | 'todos'>('todos');
  const [destaque, setDestaque] = useState<string | null>(null);

  const escala = estado.escalas[distrito];
  const plano = useMemo(() => (escala ? planejarDia({
    distrito, dia, auditores: estado.auditores, unidades: estado.unidades, turnos: escala.turnos, viagem: estado.viagem,
  }) : null), [escala, distrito, dia, estado.auditores, estado.unidades, estado.viagem]);

  const nomes = useMemo(() => new Map(estado.auditores.map(a => [a.id, a.nome])), [estado.auditores]);
  const nome = (id: string) => nomes.get(id) ?? id;
  const unidadesDistrito = useMemo(() => estado.unidades.filter(u => u.distrito === distrito), [estado.unidades, distrito]);
  const equipe = useMemo(() => estado.auditores.filter(a => a.distrito === distrito && a.ativo), [estado.auditores, distrito]);
  const turnosDia = escala?.turnos.filter(t => t.dia === dia) ?? [];
  const contagemDia = (d: Dia) => new Set(escala?.turnos.filter(t => t.dia === d).map(t => t.auditorId)).size;

  const itinerarios: Itinerario[] = plano?.itinerarios ?? [];
  const visiveis = destaque ? itinerarios.filter(i => i.motoristaId === destaque) : itinerarios;
  const cor = (motoristaId: string) => CORES_ROTA[Math.max(0, itinerarios.findIndex(i => i.motoristaId === motoristaId)) % CORES_ROTA.length];
  const caronas = (plano?.caronas ?? []).filter(c => periodo === 'todos' || c.periodo === periodo).sort((a, b) => a.hora - b.hora);
  const todasPend = plano?.pendencias ?? [];
  const porCadastro = todasPend.filter(p => ehCadastro(p.motivo)).length;
  const pendencias = todasPend.filter(p => !ehCadastro(p.motivo) && (periodo === 'todos' || p.periodo === periodo));
  const km = itinerarios.reduce((s, i) => s + i.kmTotal, 0);
  const sit = situacaoDistrito(estado, distrito);

  const exportar = async () => {
    if (!plano) return;
    const xlsx = await import('xlsx');
    const linhas = plano.itinerarios.flatMap(it => it.trechos.flatMap(t => t.paradas.map(p => ({
      Dia: DIAS[dia], Motorista: nome(it.motoristaId), Período: ROTULO_PERIODO[t.periodo], Horário: hhmm(p.hora), Ação: textoParada(p, nome), Lugar: p.lugar,
    }))));
    const caronasLinhas = plano.caronas.map(c => ({ Dia: DIAS[dia], Pessoa: nome(c.auditorId), 'Vai com': nome(c.motoristaId), Período: ROTULO_PERIODO[c.periodo], Embarque: hhmm(c.hora), De: c.de, Para: c.para }));
    const pend = plano.pendencias.map(p => ({ Dia: DIAS[dia], Pessoa: nome(p.auditorId), Período: ROTULO_PERIODO[p.periodo], De: p.de, Para: p.para, Motivo: p.motivo }));
    const wb = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(wb, xlsx.utils.json_to_sheet(caronasLinhas), 'Quem leva quem');
    xlsx.utils.book_append_sheet(wb, xlsx.utils.json_to_sheet(linhas), 'Roteiro dos motoristas');
    if (pend.length) xlsx.utils.book_append_sheet(wb, xlsx.utils.json_to_sheet(pend), 'Sem carona');
    xlsx.writeFile(wb, `rotas_${distrito.replace(/\W+/g, '_')}_${DIAS[dia]}.xlsx`);
  };

  return (
    <div className="pagina">
      <header className="pagina-cab">
        <div>
          <h1>Rotas</h1>
          <p>Quem leva quem, com horário: ida de manhã, trocas no almoço e volta para casa. Calculado a partir da escala e da cidade de cada pessoa.</p>
        </div>
        <div className="acoes-cab so-tela">
          <button className="botao secundario" onClick={exportar} disabled={!plano}><Download size={16} /> Exportar</button>
          <button className="botao secundario" onClick={() => window.print()} disabled={!plano}><Printer size={16} /> Imprimir</button>
        </div>
      </header>
      <SeletorDistrito op={op} />

      {!escala ? (
        <section className="cartao estado-vazio">
          <p className="fraco">{distrito ? `O distrito ${distrito} ainda não tem escala.` : 'Crie ou escolha um distrito acima.'} As rotas são calculadas a partir da escala.</p>
          {distrito && <button className="botao primario" onClick={() => onIr('op-escala')}>Montar a escala</button>}
        </section>
      ) : (
        <>
          {(sit.escaladosSemCidade.length > 0 || sit.unidadesEscalaSemLocal.length > 0 || sit.motoristas === 0 || sit.escaladosInativos.length > 0) && (
            <div className="faixa-aviso destaque" role="status">
              <div>
                <b>Faltam cadastros para fechar as rotas:</b>
                <ul className="lista-faltas">
                  {sit.escaladosInativos.length > 0 && <li>{sit.escaladosInativos.length} pessoa(s) inativa(s) com turno na escala ficam fora das rotas ({sit.escaladosInativos.slice(0, 4).join(', ')}{sit.escaladosInativos.length > 4 ? '…' : ''}). <button className="link-acao" onClick={() => onIr('op-equipe')}>Abrir Equipe</button></li>}
                  {porCadastro > 0 && <li>{porCadastro} deslocamento(s) deste dia não foram calculados por causa desses cadastros.</li>}
                  {sit.motoristas === 0 && <li>Nenhum motorista ativo no distrito. <button className="link-acao" onClick={() => onIr('op-equipe')}>Abrir Equipe</button></li>}
                  {sit.escaladosSemCidade.length > 0 && <li>{sit.escaladosSemCidade.length} pessoa(s) escalada(s) sem cidade no mapa ({sit.escaladosSemCidade.slice(0, 4).join(', ')}{sit.escaladosSemCidade.length > 4 ? '…' : ''}). <button className="link-acao" onClick={() => onIr('op-equipe')}>Abrir Equipe</button></li>}
                  {sit.unidadesEscalaSemLocal.length > 0 && <li>{sit.unidadesEscalaSemLocal.length} unidade(s) da escala sem localização ({sit.unidadesEscalaSemLocal.slice(0, 4).join(', ')}{sit.unidadesEscalaSemLocal.length > 4 ? '…' : ''}). <button className="link-acao" onClick={() => onIr('op-unidades')}>Abrir Unidades</button></li>}
                </ul>
              </div>
            </div>
          )}
          <div className="barra-dias" role="tablist" aria-label="Dia da semana">
            {DIAS_IDX.map(d => (
              <button key={d} role="tab" aria-selected={d === dia} onClick={() => { setDia(d); setDestaque(null); }}>
                <span>{DIAS[d].slice(0, 3)}</span><small>{contagemDia(d)} pessoas</small>
              </button>
            ))}
          </div>

          <section className="kpis kpis-4">
            <div className="kpi"><span className="kpi-rot">Pessoas em turno</span><span className="kpi-val num">{new Set(turnosDia.map(t => t.auditorId)).size}</span><span className="kpi-sub">{turnosDia.length} turnos</span></div>
            <div className="kpi"><span className="kpi-rot">Motoristas rodando</span><span className="kpi-val num">{itinerarios.length}</span><span className="kpi-sub">{km.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} km estimados</span></div>
            <div className="kpi ok"><span className="kpi-rot">Caronas organizadas</span><span className="kpi-val num">{plano?.caronas.length ?? 0}</span><span className="kpi-sub">deslocamentos cobertos</span></div>
            <div className={`kpi ${plano?.pendencias.length ? 'alerta' : ''}`}><span className="kpi-rot">Sem carona</span><span className="kpi-val num">{todasPend.length}</span><span className="kpi-sub">{porCadastro ? `${porCadastro} por falta de cadastro` : 'precisam de ajuste'}</span></div>
          </section>

          <div className="alternar periodo" role="group" aria-label="Período">
            {PERIODOS.map(p => <button key={p.id} aria-pressed={periodo === p.id} onClick={() => setPeriodo(p.id)}>{p.rotulo}</button>)}
          </div>

          <div className="op-layout rotas">
            <section className="cartao sem-pad mapa-cartao">
              <MapaOperacao unidades={unidadesDistrito} auditores={equipe} itinerarios={visiveis} periodo={periodo} altura="calc(100vh - 300px)" />
            </section>

            <div className="pilha">
              <section className="cartao">
                <div className="cartao-cab"><h2>Quem leva quem</h2><span className="fraco">{caronas.length} deslocamentos</span></div>
                {caronas.length === 0 ? <p className="vazio">Nenhuma carona neste período.</p> : (
                  <ul className="lista-caronas">
                    {caronas.map((c, i) => (
                      <li key={i}>
                        <span className="lc-hora num">{hhmm(c.hora)}</span>
                        <span className="lc-texto"><UserRound size={13} /> <b>{nome(c.auditorId)}</b> vai com <span className="lc-mot" style={{ ['--cor' as string]: cor(c.motoristaId) }}><Car size={13} /> {nome(c.motoristaId)}</span>
                          <span className="sub">{ROTULO_PERIODO[c.periodo]} · {c.de} → {c.para}</span></span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="cartao">
                <div className="cartao-cab"><h2>Roteiro dos motoristas</h2>{destaque && <button className="link-acao" onClick={() => setDestaque(null)}>Mostrar todos</button>}</div>
                {itinerarios.length === 0 ? <p className="vazio">Nenhum motorista com turno neste dia.</p> : itinerarios.map(it => (
                  <details key={it.motoristaId} className="roteiro" open={destaque === it.motoristaId} style={{ ['--cor' as string]: cor(it.motoristaId) }}>
                    <summary onClick={ev => { ev.preventDefault(); setDestaque(destaque === it.motoristaId ? null : it.motoristaId); }}>
                      <span className="roteiro-cor" /> <b>{nome(it.motoristaId)}</b>
                      <span className="fraco num">{it.kmTotal.toLocaleString('pt-BR')} km · {it.trechos.reduce((s, t) => s + t.paradas.filter(p => p.tipo === 'embarque').length, 0)} embarques</span>
                    </summary>
                    {it.trechos.filter(t => periodo === 'todos' || t.periodo === periodo).map((t, k) => (
                      <div key={k} className="roteiro-trecho">
                        <span className="rt-periodo">{ROTULO_PERIODO[t.periodo]} · {t.km} km</span>
                        <ol className="linha-tempo">
                          {t.paradas.map((p, j) => (
                            <li key={j} className={`lt-${p.tipo}`}><span className="num">{hhmm(p.hora)}</span> {textoParada(p, nome)}</li>
                          ))}
                        </ol>
                      </div>
                    ))}
                  </details>
                ))}
              </section>
              {pendencias.length > 0 && (
                <section className="cartao alerta-bloco">
                  <h2><AlertTriangle size={16} /> Sem motorista disponível ({pendencias.length})</h2>
                  <ul className="lista-pendencias">
                    {pendencias.map((p, i) => (
                      <li key={i}><strong>{nome(p.auditorId)}</strong> · {ROTULO_PERIODO[p.periodo]}: {p.de} <ArrowRight size={12} /> {p.para}<span className="sub">{p.motivo}</span></li>
                    ))}
                  </ul>
                </section>
              )}

            </div>
          </div>
        </>
      )}
    </div>
  );
}
