import { Fragment, useEffect, useMemo, useState } from 'react';
import { CalendarRange, FileUp, Plus, Settings2, Trash2, X } from 'lucide-react';
import type { Operacao } from '../../hooks/useOperacao';
import type { Auditor, Dia, Escala, TipoModulo, Turno, Unidade } from '../../lib/operacao/tipos';
import { DIAS } from '../../lib/operacao/tipos';
import { hhmm, normalizarNome } from '../../lib/operacao/config';
import { idAuditor, novoId } from '../../lib/operacao/estado';
import { lerEscalaPlanilha, type EscalaImportada } from '../../lib/operacao/importar';
import { casarUnidade } from '../../lib/operacao/unidades';
import { converterImportada } from '../../lib/operacao/escala';
import { ConfigEscala } from './ConfigEscala';
import type { Aba } from '../Lateral';
import { canonDistrito } from '../../lib/operacao/pendentes';
import { SeletorDistrito } from './SeletorDistrito';

const TIPOS: TipoModulo[] = ['8h', '4h-manha', '4h-noite'];
const ROTULO_CURTO: Record<TipoModulo, string> = { '8h': '8h', '4h-manha': '4h manhã', '4h-noite': '4h noite' };
const tipoDoTurno = (t: Turno): TipoModulo => (t.horas === 8 ? '8h' : t.entrada < 13 * 60 ? '4h-manha' : '4h-noite');
const DIAS_IDX = [0, 1, 2, 3, 4, 5, 6] as Dia[];

interface Importacao { arquivo: string; abas: string[]; aba: string; linhas: Record<string, unknown[][]>; resultado: EscalaImportada }

/** Escala semanal do distrito: importar da planilha, editar na grade ou gerar a partir da demanda. */
export function OpEscala({ op, onIr }: { op: Operacao; onIr: (a: Aba) => void }) {
  const { estado, atualizar, distrito } = op;
  const [modo, setModo] = useState<'grade' | 'config'>('grade');
  const [distritoImp, setDistritoImp] = useState('');
  const [imp, setImp] = useState<Importacao | null>(null);
  const [celula, setCelula] = useState<{ auditorId: string; dia: Dia } | null>(null);
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'erro'; texto: string; lista?: string[] } | null>(null);

  const escala: Escala = estado.escalas[distrito] ?? { distrito, semana: '', turnos: [], folgas: [] };
  const unidades = useMemo(() => estado.unidades.filter(u => u.distrito === distrito).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')), [estado.unidades, distrito]);
  const equipe = useMemo(() => estado.auditores.filter(a => a.distrito === distrito).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')), [estado.auditores, distrito]);
  const nomeUnidade = useMemo(() => new Map(estado.unidades.map(u => [u.id, u.nome])), [estado.unidades]);

  const salvarEscala = (nova: Escala) => atualizar(e => ({ ...e, escalas: { ...e.escalas, [distrito]: nova } }));

  // ---------- importação ----------
  const abrirPlanilha = async (f: File) => {
    const xlsx = await import('xlsx');
    const wb = xlsx.read(await f.arrayBuffer(), { type: 'array' });
    const linhas: Record<string, unknown[][]> = {};
    for (const n of wb.SheetNames) linhas[n] = xlsx.utils.sheet_to_json<unknown[]>(wb.Sheets[n], { header: 1, defval: '' });
    // começa pela última aba com dados (costuma ser a versão mais recente)
    const comDados = wb.SheetNames.filter(n => linhas[n].length > 2);
    const aba = comDados[comDados.length - 1] ?? wb.SheetNames[0];
    setImp({ arquivo: f.name, abas: wb.SheetNames, aba, linhas, resultado: lerEscalaPlanilha(linhas[aba]) });
    setDistritoImp(distrito);
    setAviso(null);
  };

  const trocarAba = (aba: string) => imp && setImp({ ...imp, aba, resultado: lerEscalaPlanilha(imp.linhas[aba]) });

  const aplicarImportacao = () => {
    if (!imp || !distritoImp.trim()) return;
    aplicarEm(canonDistrito(distritoImp, op.distritos));
  };

  const aplicarEm = (distrito: string) => {
    if (!imp) return;
    const r = imp.resultado;
    // pessoas novas entram no distrito; papel vem do nome "(MOTORISTA)/(CARONA)"
    // quem já existe em outro distrito vem para este (a escala importada é deste distrito)
    const auditores: Auditor[] = [...estado.auditores];
    const vindos: string[] = [];
    for (const p of r.auditores) {
      const i = auditores.findIndex(a => normalizarNome(a.nome) === normalizarNome(p.nome));
      if (i >= 0) {
        if (auditores[i].distrito !== distrito) vindos.push(`${auditores[i].nome} (de ${auditores[i].distrito})`);
        auditores[i] = { ...auditores[i], distrito, papel: p.papel ?? auditores[i].papel, lugares: (p.papel ?? auditores[i].papel) === 'motorista' ? (auditores[i].lugares ?? 4) : auditores[i].lugares };
        continue;
      }
      auditores.push({ id: idAuditor(p.nome, auditores.map(a => a.id)), nome: p.nome, papel: p.papel ?? 'carona', distrito, ativo: true, lugares: p.papel === 'motorista' ? 4 : undefined });
    }
    // unidades citadas que não existem no mapa viram unidades sem localização neste distrito
    const unidadesTodas: Unidade[] = [...estado.unidades];
    const criadas: string[] = [];
    for (const rot of r.unidadesCitadas) {
      if (casarUnidade(rot, unidadesTodas.filter(u => u.distrito === distrito)) || casarUnidade(rot, unidadesTodas)) continue;
      unidadesTodas.push({ id: novoId('uni'), nome: rot.trim(), distrito, apelidos: [rot] });
      criadas.push(rot.trim());
    }
    const preferidas = [...unidadesTodas.filter(u => u.distrito === distrito), ...unidadesTodas.filter(u => u.distrito !== distrito)];
    const { escala: nova, avisos } = converterImportada({ importada: r, auditores, unidades: preferidas, distrito, modulos: estado.modulos });
    // os turnos antigos de quem mudou de distrito saem das outras escalas
    const idsEscala = new Set(nova.turnos.map(t => t.auditorId));
    atualizar(e => ({ ...e, auditores, unidades: unidadesTodas, distritoAtual: distrito, distritosExtras: [...new Set([...e.distritosExtras, distrito])],
      escalas: {
        ...Object.fromEntries(Object.entries(e.escalas).map(([d, esc]) => [d, { ...esc, turnos: esc.turnos.filter(t => !idsEscala.has(t.auditorId)), folgas: esc.folgas.filter(f => !idsEscala.has(f.auditorId)) }])),
        [distrito]: { ...nova, semana: imp.arquivo },
      } }));
    setImp(null);
    const pessoasNovas = auditores.length - estado.auditores.length;
    setAviso({
      tipo: 'ok',
      texto: `Escala importada: ${nova.turnos.length} turnos de ${r.auditores.length} pessoas.${pessoasNovas ? ` ${pessoasNovas} pessoa(s) nova(s) na equipe — confira motorista/carona e cidade na tela Equipe.` : ''}${criadas.length ? ` ${criadas.length} unidade(s) não estavam no cadastro e foram criadas sem localização — marque no mapa em Unidades.` : ''}${vindos.length ? ` ${vindos.length} pessoa(s) vieram de outro distrito.` : ''}`,
      lista: [...vindos.map(v => `Mudou para ${distrito}: ${v}`), ...avisos, ...r.avisos],
    });
  };

  // ---------- edição na grade ----------
  const turnosDe = (auditorId: string, dia: Dia) => escala.turnos.filter(t => t.auditorId === auditorId && t.dia === dia).sort((a, b) => a.entrada - b.entrada);
  const folga = (auditorId: string, dia: Dia) => escala.folgas.some(f => f.auditorId === auditorId && f.dia === dia);
  const horasSemana = (auditorId: string) => escala.turnos.filter(t => t.auditorId === auditorId).reduce((s, t) => s + t.horas, 0);

  const [erroTurno, setErroTurno] = useState('');
  const adicionarTurno = (auditorId: string, dia: Dia, unidadeId: string, tipo: TipoModulo) => {
    const m = estado.modulos[tipo];
    const choque = turnosDe(auditorId, dia).find(t => m.entrada < t.saida && t.entrada < m.saida);
    if (choque) { setErroTurno(`Esse módulo (${hhmm(m.entrada)}–${hhmm(m.saida)}) bate com o turno das ${hhmm(choque.entrada)}–${hhmm(choque.saida)} em ${nomeUnidade.get(choque.unidadeId) ?? 'outra unidade'}. Remova um deles antes.`); return; }
    setErroTurno('');
    const t: Turno = { id: novoId('tur'), dia, auditorId, unidadeId, horas: m.horas, entrada: m.entrada, saida: m.saida, almoco: m.almoco };
    salvarEscala({ ...escala, turnos: [...escala.turnos, t], folgas: escala.folgas.filter(f => !(f.auditorId === auditorId && f.dia === dia)) });
  };
  const removerTurno = (id: string) => salvarEscala({ ...escala, turnos: escala.turnos.filter(t => t.id !== id) });
  const marcarFolga = (auditorId: string, dia: Dia) => salvarEscala({
    ...escala, turnos: escala.turnos.filter(t => !(t.auditorId === auditorId && t.dia === dia)),
    folgas: [...escala.folgas.filter(f => !(f.auditorId === auditorId && f.dia === dia)), { auditorId, dia }],
  });

  const sel = celula && equipe.find(a => a.id === celula.auditorId);
  const abrirCelula = (c: { auditorId: string; dia: Dia } | null) => { setCelula(c); setErroTurno(''); };

  // Esc fecha o editor da célula
  useEffect(() => {
    if (!celula) return;
    const tecla = (ev: KeyboardEvent) => { if (ev.key === 'Escape') setCelula(null); };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, [celula]);

  return (
    <div className="pagina">
      <header className="pagina-cab">
        <div>
          <h1>Escala</h1>
          <p>{escala.semana ? `${escala.semana} · ` : ''}{escala.turnos.length} turnos no distrito{distrito ? ` ${distrito}` : ''}. Módulos: {TIPOS.map(t => estado.modulos[t].rotulo).join(' · ')}.</p>
        </div>
        <div className="acoes-cab">
          <label className="botao secundario">
            <FileUp size={16} /> Importar planilha
            <input type="file" accept=".xlsx,.xls" className="so-leitor" onChange={e => { const f = e.target.files?.[0]; if (f) abrirPlanilha(f); e.target.value = ''; }} />
          </label>
          <div className="alternar">
            <button aria-pressed={modo === 'grade'} onClick={() => setModo('grade')}><CalendarRange size={15} /> Semana</button>
            <button aria-pressed={modo === 'config'} onClick={() => setModo('config')}><Settings2 size={15} /> Configurar e gerar</button>
          </div>
        </div>
      </header>
      <SeletorDistrito op={op} />

      {imp && (
        <section className="cartao importacao">
          <div className="cartao-cab">
            <h2>Importar “{imp.arquivo}”</h2>
            <button className="botao-icone" onClick={() => setImp(null)} aria-label="Cancelar"><X size={16} /></button>
          </div>
          <div className="importacao-linha">
            <label className="form-campo"><span>Distrito</span>
              <input list="lista-distritos" value={distritoImp} onChange={e => setDistritoImp(e.target.value)} placeholder="Ex.: Nova Prata" />
              <datalist id="lista-distritos">{op.distritos.map(d => <option key={d} value={d} />)}</datalist>
            </label>
            <label className="form-campo"><span>Aba da planilha</span>
              <select value={imp.aba} onChange={e => trocarAba(e.target.value)}>{imp.abas.map(a => <option key={a}>{a}</option>)}</select>
            </label>
            <div className="mini-tabela inline">
              <div><dt>Pessoas</dt><dd className="num">{imp.resultado.auditores.length}</dd></div>
              <div><dt>Motoristas</dt><dd className="num">{imp.resultado.auditores.filter(a => a.papel === 'motorista').length}</dd></div>
              <div><dt>Turnos</dt><dd className="num">{imp.resultado.turnos.length}</dd></div>
              <div><dt>Unidades citadas</dt><dd className="num">{imp.resultado.unidadesCitadas.length}</dd></div>
            </div>
            <button className="botao primario" onClick={aplicarImportacao} disabled={!distritoImp.trim() || !imp.resultado.turnos.length}>{distritoImp.trim() ? `Importar para ${distritoImp.trim()}` : 'Informe o distrito'}</button>
          </div>
          {imp.resultado.turnos.length === 0 && <p className="aviso-erro" role="alert">Não reconheci uma escala nesta aba. A planilha precisa ter os dias da semana no topo e, para cada dia, as colunas Unidade, Módulo, Entrada e Saída. Tente outra aba ou confira o arquivo.</p>}
          <p className="ajuda">Marque o papel na frente do nome na planilha, por exemplo <b>JOÃO (MOTORISTA)</b> ou <b>MARIA (CARONA)</b>. Quem estiver sem marcação entra como carona e pode ser ajustado na tela Equipe.</p>
          {imp.resultado.avisos.length > 0 && <details className="avisos"><summary>{imp.resultado.avisos.length} aviso(s) na leitura</summary><ul>{imp.resultado.avisos.map((a, i) => <li key={i}>{a}</li>)}</ul></details>}
        </section>
      )}

      {aviso && (
        <div className={`faixa-aviso ${aviso.tipo === 'erro' ? 'erro' : 'sucesso'}`} role="status">
          <div>
            {aviso.texto}
            {aviso.lista && aviso.lista.length > 0 && <details className="avisos"><summary>Detalhes ({aviso.lista.length})</summary><ul>{aviso.lista.map((a, i) => <li key={i}>{a}</li>)}</ul></details>}
          </div>
          <button className="botao fantasma" onClick={() => setAviso(null)} aria-label="Fechar aviso"><X size={14} /></button>
        </div>
      )}

      {modo === 'grade' && (
        <section className="cartao sem-pad">
          {equipe.length === 0 ? <p className="vazio pad">Sem equipe neste distrito. Importe a planilha de escala, ou cadastre a equipe na tela Equipe e use <b>Configurar e gerar</b>.</p> : (
            <div className="tabela-rolo">
              <table className="grade-escala">
                <thead>
                  <tr><th>Pessoa</th>{DIAS_IDX.map(d => <th key={d}>{DIAS[d]}</th>)}<th className="dir">Horas</th></tr>
                </thead>
                <tbody>
                  {equipe.map(a => (
                    <Fragment key={a.id}>
                    <tr className={a.ativo ? '' : 'inativo'}>
                      <td className="ge-pessoa"><strong>{a.nome}</strong><span className={`papel ${a.papel}`}>{a.papel === 'motorista' ? 'Motorista' : 'Carona'}</span>{!a.ativo && <span className="papel inativa" title="Pessoa inativa: fica fora das rotas e da geração">Inativa</span>}</td>
                      {DIAS_IDX.map(d => {
                        const ts = turnosDe(a.id, d);
                        const ativa = celula?.auditorId === a.id && celula.dia === d;
                        return (
                          <td key={d} className={`ge-celula ${ativa ? 'ativa' : ''}`}>
                            <button className="ge-botao" onClick={() => abrirCelula(ativa ? null : { auditorId: a.id, dia: d })} aria-label={`${a.nome}, ${DIAS[d]}`}>
                              {folga(a.id, d) ? <span className="ge-folga">Folga</span>
                                : ts.length === 0 ? <span className="ge-vazio">—</span>
                                : ts.map(t => (
                                  <span key={t.id} className={`ge-turno t-${tipoDoTurno(t)}`}>
                                    <b>{nomeUnidade.get(t.unidadeId) ?? '?'}</b>
                                    <small className="num">{hhmm(t.entrada)}–{hhmm(t.saida)}</small>
                                  </span>
                                ))}
                            </button>
                          </td>
                        );
                      })}
                      <td className="dir num"><b className={horasSemana(a.id) > (estado.cargas[distrito]?.maxHorasSemana || 44) ? 'txt-alerta' : ''}>{horasSemana(a.id)}h</b></td>
                    </tr>
                    {celula && sel && celula.auditorId === a.id && (
                      <tr className="linha-editor"><td colSpan={9}>
            <div className="editor-celula">
              <div className="ec-cab">
                <strong>{sel.nome} · {DIAS[celula.dia]}</strong>
                <button className="botao-icone" onClick={() => setCelula(null)} aria-label="Fechar"><X size={15} /></button>
              </div>
              <ul className="ec-turnos">
                {turnosDe(sel.id, celula.dia).map(t => (
                  <li key={t.id}>
                    <span className={`ge-turno t-${tipoDoTurno(t)}`}><b>{nomeUnidade.get(t.unidadeId)}</b><small>{ROTULO_CURTO[tipoDoTurno(t)]} · {hhmm(t.entrada)}–{hhmm(t.saida)}</small></span>
                    <button className="botao-icone" onClick={() => removerTurno(t.id)} aria-label="Remover turno"><Trash2 size={14} /></button>
                  </li>
                ))}
              </ul>
              {unidades.length === 0
                ? <p className="aviso-erro">Este distrito ainda não tem unidades. <button className="link-acao" onClick={() => onIr('op-unidades')}>Cadastrar unidades</button> para poder criar turnos.</p>
                : <NovoTurno unidades={unidades} onAdicionar={(u, tipo) => adicionarTurno(sel.id, celula.dia, u, tipo)} />}
              {erroTurno && <p className="aviso-erro" role="alert">{erroTurno}</p>}
              <button className="link-acao" onClick={() => marcarFolga(sel.id, celula.dia)}>Marcar folga neste dia</button>
            </div>
                      </td></tr>
                    )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {modo === 'config' && (
        <ConfigEscala op={op} onIr={onIr} escala={escala} onGerada={(nova, av) => { salvarEscala(nova); setModo('grade'); setAviso(av); }} />
      )}
    </div>
  );
}

function NovoTurno({ unidades, onAdicionar }: { unidades: Unidade[]; onAdicionar: (unidadeId: string, tipo: TipoModulo) => void }) {
  const [u, setU] = useState('');
  const [tipo, setTipo] = useState<TipoModulo>('8h');
  return (
    <div className="ec-novo">
      <select value={u} onChange={e => setU(e.target.value)} aria-label="Unidade">
        <option value="">Unidade…</option>
        {unidades.map(x => <option key={x.id} value={x.id}>{x.nome}</option>)}
      </select>
      <select value={tipo} onChange={e => setTipo(e.target.value as TipoModulo)} aria-label="Módulo">
        {TIPOS.map(t => <option key={t} value={t}>{ROTULO_CURTO[t]}</option>)}
      </select>
      <button className="botao primario" disabled={!u} onClick={() => { onAdicionar(u, tipo); setU(''); }}><Plus size={15} /> Turno</button>
    </div>
  );
}
