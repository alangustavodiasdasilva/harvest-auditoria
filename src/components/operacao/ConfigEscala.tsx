import { useMemo, useState } from 'react';
import { Sparkles } from 'lucide-react';
import type { Operacao } from '../../hooks/useOperacao';
import type { ConfigModulo, Demanda, Dia, Escala, TipoModulo } from '../../lib/operacao/tipos';
import { DIAS } from '../../lib/operacao/tipos';
import { hhmm, paraMinutos } from '../../lib/operacao/config';
import { CARGA_PADRAO, TIPOS_MODULO, demandasDaCarga, modulosDeHoras, totaisCarga, type CargaSemanal } from '../../lib/operacao/carga';
import { gerarEscala } from '../../lib/operacao/escala';
import { num } from '../../lib/formato';
import type { Aba } from '../Lateral';

const DIAS_IDX = [0, 1, 2, 3, 4, 5, 6] as Dia[];
const NOME_TIPO: Record<TipoModulo, string> = { '8h': 'Módulo de 8h', '4h-manha': 'Módulo de 4h (manhã)', '4h-noite': 'Módulo de 4h (noite)' };
const CURTO: Record<TipoModulo, string> = { '8h': '8h', '4h-manha': 'M', '4h-noite': 'N' };

interface Props {
  op: Operacao;
  onIr: (a: Aba) => void;
  escala: Escala;
  onGerada: (escala: Escala, aviso: { tipo: 'ok' | 'erro'; texto: string; lista: string[] }) => void;
}

/** Configuração da escala: horários dos módulos, carga semanal em horas, dias e limite por pessoa. */
export function ConfigEscala({ op, escala, onGerada, onIr }: Props) {
  const { estado, atualizar, distrito } = op;
  const carga: CargaSemanal = { ...CARGA_PADRAO, ...(estado.cargas[distrito] ?? {}) };
  const unidades = useMemo(() => estado.unidades.filter(u => u.distrito === distrito).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')), [estado.unidades, distrito]);
  const equipe = estado.auditores.filter(a => a.distrito === distrito && a.ativo);
  const demandas = estado.demandas[distrito] ?? [];
  const totais = totaisCarga(carga, unidades, estado.modulos);
  const maxHoras = carga.maxHorasSemana >= 4 ? carga.maxHorasSemana : 44;
  const capacidade = equipe.length * maxHoras;

  const salvarCarga = (c: Partial<CargaSemanal>) => atualizar(e => ({ ...e, cargas: { ...e.cargas, [distrito]: { ...carga, ...c } } }));
  const [erroHora, setErroHora] = useState('');
  const salvarModulo = (t: TipoModulo, m: Partial<ConfigModulo>) => {
    const novo = { ...estado.modulos[t], ...m };
    // horários precisam fazer sentido: saída depois da entrada, com tempo para as horas do módulo, e almoço dentro do turno
    const erro = novo.saida <= novo.entrada ? 'A saída precisa ser depois da entrada (turnos que viram a noite não são aceitos).'
      : novo.saida - novo.entrada < novo.horas * 60 ? `Entre a entrada e a saída precisa caber o módulo de ${novo.horas}h.`
      : novo.almoco && (novo.almoco.fim <= novo.almoco.inicio || novo.almoco.inicio < novo.entrada || novo.almoco.fim > novo.saida) ? 'O almoço precisa ficar dentro do turno, com o fim depois do início.' : '';
    setErroHora(erro ? `${NOME_TIPO[t]}: ${erro}` : '');
    if (erro) return;
    const nomes: Record<TipoModulo, string> = { '8h': '8h', '4h-manha': '4h manhã', '4h-noite': '4h noite' };
    novo.rotulo = `${nomes[t]} (${hhmm(novo.entrada)}–${hhmm(novo.saida)}${novo.almoco ? ', com almoço' : ''})`;
    atualizar(e => ({ ...e, modulos: { ...e.modulos, [t]: novo } }));
  };
  const horaCampo = (valor: number, aoMudar: (min: number) => void, rotulo: string) => (
    <input type="time" value={hhmm(valor)} aria-label={rotulo} onChange={e => { const m = paraMinutos(e.target.value); if (m !== null) aoMudar(m); }} />
  );

  const executar = (lista: Demanda[], avisosExtras: string[]) => {
    if (escala.turnos.length && !confirm('Gerar uma nova escala substitui a escala atual deste distrito. Continuar?')) return;
    const r = gerarEscala({ distrito, auditores: estado.auditores, unidades: estado.unidades, demandas: lista, modulos: estado.modulos, folgas: escala.folgas, maxHorasSemana: maxHoras, semana: 'Gerada pelo sistema' });
    const faltam = r.naoAtendidas.reduce((s, d) => s + d.quantidade, 0);
    const nomeU = new Map(estado.unidades.map(u => [u.id, u.nome]));
    onGerada(r.escala, {
      tipo: faltam ? 'erro' : 'ok',
      texto: `Escala gerada: ${r.escala.turnos.length} turnos para ${new Set(r.escala.turnos.map(t => t.auditorId)).size} pessoas.${faltam ? ` ${faltam} módulo(s) ficaram sem gente (equipe ou horas insuficientes).` : ' Toda a carga foi distribuída.'}`,
      lista: [...avisosExtras, ...r.naoAtendidas.map(d => `${DIAS[d.dia]}: ${nomeU.get(d.unidadeId) ?? d.unidadeId} — faltou ${d.quantidade} × ${NOME_TIPO[d.tipo].toLowerCase()}`), ...r.avisos],
    });
  };

  // o que impede gerar, com o atalho para resolver
  const falta: { titulo: string; texto: string; acao?: { rotulo: string; aba: Aba } } | null =
    unidades.length === 0 ? { titulo: `O distrito ${distrito} ainda não tem unidades`, texto: 'A escala coloca cada pessoa em uma unidade. Cadastre as unidades (mapa KML, planilha ou à mão) e volte para gerar.', acao: { rotulo: 'Cadastrar unidades', aba: 'op-unidades' } }
    : equipe.length === 0 ? { titulo: `O distrito ${distrito} ainda não tem equipe ativa`, texto: 'Cadastre as pessoas (planilha modelo ou à mão) e volte para gerar.', acao: { rotulo: 'Cadastrar equipe', aba: 'op-equipe' } }
    : carga.dias.length === 0 ? { titulo: 'Nenhum dia com turno', texto: 'Marque pelo menos um dia em “Dias com turno”, acima.' } : null;

  const gerarDaCarga = () => {
    const { demandas: novas, avisos } = demandasDaCarga(carga, unidades, estado.modulos);
    if (!novas.length) { onGerada(escala, { tipo: 'erro', texto: 'Nada foi gerado: as horas informadas não fecham nenhum módulo.', lista: avisos }); return; }
    atualizar(e => ({ ...e, demandas: { ...e.demandas, [distrito]: novas } }));
    executar(novas, avisos);
  };

  // ajuste fino por dia
  const qtd = (unidadeId: string, dia: Dia, tipo: TipoModulo) => demandas.find(d => d.unidadeId === unidadeId && d.dia === dia && d.tipo === tipo)?.quantidade ?? 0;
  const definirQtd = (unidadeId: string, dia: Dia, tipo: TipoModulo, quantidade: number) => {
    const resto = demandas.filter(d => !(d.unidadeId === unidadeId && d.dia === dia && d.tipo === tipo));
    atualizar(e => ({ ...e, demandas: { ...e.demandas, [distrito]: quantidade > 0 ? [...resto, { unidadeId, dia, tipo, quantidade }] : resto } }));
  };

  if (!distrito) return <section className="cartao estado-vazio"><p className="fraco">Crie ou escolha um distrito acima.</p></section>;

  return (
    <div className="pilha">
      <div className="config-grade">
        <section className="cartao">
          <div className="cartao-cab"><h2>1. Horários dos módulos</h2><span className="fraco">valem para todos os distritos</span></div>
          <table className="tabela-config">
            <thead><tr><th>Módulo</th><th>Entrada</th><th>Saída</th><th>Almoço (motorista livre)</th></tr></thead>
            <tbody>
              {TIPOS_MODULO.map(t => {
                const m = estado.modulos[t];
                return (
                  <tr key={t}>
                    <td><strong>{NOME_TIPO[t]}</strong></td>
                    <td>{horaCampo(m.entrada, v => salvarModulo(t, { entrada: v }), `Entrada ${NOME_TIPO[t]}`)}</td>
                    <td>{horaCampo(m.saida, v => salvarModulo(t, { saida: v }), `Saída ${NOME_TIPO[t]}`)}</td>
                    <td>{m.almoco ? (
                      <span className="faixa-horas">
                        {horaCampo(m.almoco.inicio, v => salvarModulo(t, { almoco: { ...m.almoco!, inicio: v } }), 'Início do almoço')}
                        <span>às</span>
                        {horaCampo(m.almoco.fim, v => salvarModulo(t, { almoco: { ...m.almoco!, fim: v } }), 'Fim do almoço')}
                      </span>
                    ) : <span className="fraco">—</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {erroHora && <p className="aviso-erro" role="alert">{erroHora} O horário anterior foi mantido.</p>}
        </section>

        <section className="cartao">
          <div className="cartao-cab"><h2>2. Dias e limite por pessoa</h2></div>
          <div className="campo-bloco">
            <span className="campo-rot">Dias com turno</span>
            <div className="chips">
              {DIAS_IDX.map(d => (
                <button key={d} aria-pressed={carga.dias.includes(d)} onClick={() => salvarCarga({ dias: carga.dias.includes(d) ? carga.dias.filter(x => x !== d) : [...carga.dias, d] })}>{DIAS[d].slice(0, 3)}</button>
              ))}
            </div>
          </div>
          <label className="campo-bloco">
            <span className="campo-rot">Máximo de horas por pessoa na semana</span>
            <span className="entrada-unidade"><input type="number" min={4} max={80} value={carga.maxHorasSemana || ''} placeholder="44"
              onChange={e => salvarCarga({ maxHorasSemana: Math.min(80, Math.max(0, Math.round(Number(e.target.value) || 0))) })}
              onBlur={() => { if (carga.maxHorasSemana < 4) salvarCarga({ maxHorasSemana: 44 }); }} /> h</span>
          </label>
          <p className="ajuda">Cada pessoa recebe pelo menos uma folga por semana. No mesmo dia, ou faz um módulo de 8h, ou até dois de 4h (manhã e noite).</p>
        </section>
      </div>

      <section className="cartao">
        <div className="cartao-cab">
          <h2>3. Carga da semana em horas</h2>
          <div className="alternar">
            <button aria-pressed={carga.modo === 'distrito'} onClick={() => salvarCarga({ modo: 'distrito' })}>Total do distrito</button>
            <button aria-pressed={carga.modo === 'unidade'} onClick={() => salvarCarga({ modo: 'unidade' })}>Por unidade</button>
          </div>
        </div>

        {carga.modo === 'distrito' ? (
          <div className="carga-distrito">
            {TIPOS_MODULO.map(t => {
              const { modulos, sobra } = modulosDeHoras(carga.distrito[t] ?? 0, estado.modulos[t]);
              return (
                <label key={t} className="carga-campo">
                  <span className="campo-rot">{NOME_TIPO[t]}</span>
                  <span className="entrada-unidade grande"><input type="number" min={0} step={estado.modulos[t].horas} value={carga.distrito[t] || ''} placeholder="0"
                    onChange={e => salvarCarga({ distrito: { ...carga.distrito, [t]: Math.min(5000, Math.max(0, Math.round(Number(e.target.value) || 0))) } })} /> horas</span>
                  <span className={`carga-modulos ${sobra ? 'txt-alerta' : ''}`}>= {num(modulos)} módulo(s){sobra ? ` · sobram ${sobra}h` : ''}</span>
                </label>
              );
            })}
            <p className="ajuda">Os módulos são distribuídos em rodízio entre as {unidades.length} unidade(s) do distrito e os dias marcados: todas recebem antes de alguma repetir. Para definir quanto vai para cada unidade, use <b>Por unidade</b>.</p>
          </div>
        ) : unidades.length === 0 ? <p className="vazio">Sem unidades neste distrito. Cadastre em <b>Unidades e mapa</b>.</p> : (
          <div className="tabela-rolo">
            <table className="tabela-config">
              <thead><tr><th>Unidade</th>{TIPOS_MODULO.map(t => <th key={t} className="dir">{NOME_TIPO[t]} (h)</th>)}</tr></thead>
              <tbody>
                {unidades.map(u => (
                  <tr key={u.id}>
                    <td><strong>{u.nome}</strong></td>
                    {TIPOS_MODULO.map(t => {
                      const h = carga.unidades[u.id]?.[t] ?? 0;
                      const { modulos, sobra } = modulosDeHoras(h, estado.modulos[t]);
                      return (
                        <td key={t} className="dir">
                          <input className="num-curto largo" type="number" min={0} step={estado.modulos[t].horas} value={h || ''} placeholder="0"
                            onChange={e => salvarCarga({ unidades: { ...carga.unidades, [u.id]: { ...(carga.unidades[u.id] ?? { '8h': 0, '4h-manha': 0, '4h-noite': 0 }), [t]: Math.min(5000, Math.max(0, Math.round(Number(e.target.value) || 0))) } } })} />
                          <span className={`sub ${sobra ? 'txt-alerta' : ''}`}>{modulos} mód.{sobra ? ` +${sobra}h` : ''}</span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="resumo-carga">
          <div><span className="campo-rot">Total</span><b className="num">{num(totais.horasTotal)} h</b><span className="fraco">{TIPOS_MODULO.map(t => `${totais.modulos[t]} × ${CURTO[t]}`).join(' · ')}</span></div>
          <div><span className="campo-rot">Equipe ativa</span><b className="num">{equipe.length} pessoas</b><span className="fraco">até {num(capacidade)} h na semana</span></div>
          <div className={totais.horasTotal > capacidade ? 'txt-alerta' : ''}>
            <span className="campo-rot">Situação</span>
            <b>{totais.horasTotal === 0 ? 'Informe as horas' : totais.horasTotal > capacidade ? `Faltam ${num(totais.horasTotal - capacidade)} h de equipe` : 'Equipe suficiente'}</b>
            <span className="fraco">{totais.horasTotal > 0 && capacidade > 0 ? `${Math.round((totais.horasTotal / capacidade) * 100)}% da capacidade` : ''}</span>
          </div>
          <button className="botao primario grande" onClick={gerarDaCarga} disabled={totais.horasTotal === 0 || Boolean(falta)}><Sparkles size={16} /> Gerar escala</button>
        </div>
        {falta && (
          <div className="bloqueio-gerar" role="alert">
            <div><strong>{falta.titulo}</strong><span>{falta.texto}</span></div>
            {falta.acao && <button className="botao primario" onClick={() => onIr(falta.acao!.aba)}>{falta.acao.rotulo}</button>}
          </div>
        )}
      </section>

      <details className="cartao ajuste-fino">
        <summary><b>Ajuste fino por dia</b> <span className="fraco">— módulos por unidade e dia (preenchido ao gerar; edite e gere de novo)</span></summary>
        {unidades.length === 0 ? <p className="vazio">Sem unidades neste distrito.</p> : (
          <>
            <div className="tabela-rolo">
              <table className="grade-demanda">
                <thead><tr><th>Unidade</th>{DIAS_IDX.map(d => <th key={d}>{DIAS[d].slice(0, 3)}</th>)}</tr></thead>
                <tbody>
                  {unidades.map(u => (
                    <tr key={u.id}>
                      <td><strong>{u.nome}</strong></td>
                      {DIAS_IDX.map(d => (
                        <td key={d}>
                          <div className="gd-trio">
                            {TIPOS_MODULO.map(t => (
                              <label key={t} title={estado.modulos[t].rotulo}>
                                <span>{CURTO[t]}</span>
                                <input type="number" min={0} max={9} value={qtd(u.id, d, t) || ''} placeholder="0" onChange={e => definirQtd(u.id, d, t, Math.max(0, Number(e.target.value) || 0))} />
                              </label>
                            ))}
                          </div>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="ajuste-pe">
              <span className="fraco">{demandas.reduce((s, d) => s + d.quantidade, 0)} módulos no ajuste fino</span>
              <button className="botao secundario" onClick={() => executar(demandas, [])} disabled={!demandas.length || Boolean(falta)}><Sparkles size={15} /> Gerar com o ajuste fino</button>
            </div>
          </>
        )}
      </details>
    </div>
  );
}
