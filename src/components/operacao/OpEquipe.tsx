import { useMemo, useState } from 'react';
import { Car, Crosshair, Download, FileUp, LocateFixed, Plus, Trash2, UserRound } from 'lucide-react';
import type { Operacao } from '../../hooks/useOperacao';
import type { Auditor, Papel, Ponto } from '../../lib/operacao/tipos';
import { centro, idAuditor, localizarCidade, localizarCidades } from '../../lib/operacao/estado';
import { baixarModelo, lerPlanilhaEquipe, lerPrimeiraAba } from '../../lib/operacao/modelos';
import { normalizarNome } from '../../lib/operacao/config';
import { MapaOperacao } from './MapaOperacao';
import { SeletorDistrito } from './SeletorDistrito';

/** Equipe do distrito: quem é motorista ou carona e de qual cidade sai. */
export function OpEquipe({ op }: { op: Operacao }) {
  const { estado, atualizar, distrito, distritos } = op;
  const [progresso, setProgresso] = useState('');
  const [nome, setNome] = useState('');
  const [papel, setPapel] = useState<Papel>('carona');
  const [marcando, setMarcando] = useState<string | null>(null);
  const [buscando, setBuscando] = useState<string | null>(null);
  const [aviso, setAviso] = useState('');

  const equipe = useMemo(() => estado.auditores.filter(a => a.distrito === distrito).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')), [estado.auditores, distrito]);
  const unidades = useMemo(() => estado.unidades.filter(u => u.distrito === distrito), [estado.unidades, distrito]);
  const referencia = useMemo(() => centro(unidades.flatMap(u => (u.local ? [u.local] : []))), [unidades]);
  const motoristas = equipe.filter(a => a.papel === 'motorista' && a.ativo);
  const lugares = motoristas.reduce((s, a) => s + (a.lugares ?? 4), 0);
  const caronas = equipe.filter(a => a.papel === 'carona' && a.ativo).length;

  const alterar = (id: string, mudanca: Partial<Auditor>) =>
    atualizar(e => ({ ...e, auditores: e.auditores.map(a => (a.id === id ? { ...a, ...mudanca } : a)) }));

  const adicionar = (ev: React.FormEvent) => {
    ev.preventDefault();
    const n = nome.trim().toUpperCase();
    if (!n || !distrito) return;
    atualizar(e => ({ ...e, auditores: [...e.auditores, { id: idAuditor(n, e.auditores.map(a => a.id)), nome: n, papel, distrito, ativo: true, lugares: papel === 'motorista' ? 4 : undefined }] }));
    setNome('');
  };

  const localizar = async (a: Auditor) => {
    if (!a.cidade?.trim()) return;
    setBuscando(a.id);
    const p = await localizarCidade(a.cidade, referencia);
    setBuscando(null);
    if (p) { alterar(a.id, { casa: p }); setAviso(''); }
    else setAviso(`Não encontrei “${a.cidade}”. Use o botão de mira e clique no mapa para marcar a cidade de ${a.nome}.`);
  };

  /** Importa a planilha da equipe: atualiza quem já existe (pelo nome) e cria quem é novo. */
  const importar = async (f: File) => {
    const { pessoas, avisos } = lerPlanilhaEquipe(await lerPrimeiraAba(f), distrito || 'Geral');
    if (!pessoas.length) { setAviso(avisos[0] ?? 'Nenhuma pessoa encontrada na planilha.'); return; }
    const lista: Auditor[] = [...estado.auditores];
    let novos = 0, atualizados = 0;
    for (const p of pessoas) {
      const i = lista.findIndex(a => normalizarNome(a.nome) === normalizarNome(p.nome));
      const dados = { nome: p.nome, papel: p.papel, distrito: p.distrito, ativo: p.ativo, lugares: p.papel === 'motorista' ? (p.lugares ?? 4) : undefined };
      if (i >= 0) {
        const mesmaCidade = (lista[i].cidade ?? '').trim().toLowerCase() === (p.cidade ?? lista[i].cidade ?? '').trim().toLowerCase();
        lista[i] = { ...lista[i], ...dados, cidade: p.cidade ?? lista[i].cidade, casa: mesmaCidade ? lista[i].casa : undefined };
        atualizados++;
      } else {
        lista.push({ id: idAuditor(p.nome, lista.map(a => a.id)), ...dados, cidade: p.cidade });
        novos++;
      }
    }
    const novosDistritos = [...new Set(pessoas.map(p => p.distrito))];
    atualizar(e => ({ ...e, auditores: lista, distritoAtual: e.distritoAtual || novosDistritos[0], distritosExtras: [...new Set([...e.distritosExtras, ...novosDistritos])] }));
    setAviso(`${novos} pessoa(s) nova(s) e ${atualizados} atualizada(s).${avisos.length ? ` ${avisos.join(' ')}` : ''}`);
    // localiza as cidades de quem ainda não está no mapa
    const faltam = lista.filter(a => a.cidade && !a.casa);
    if (!faltam.length) return;
    const achadas = await localizarCidades(faltam.map(a => a.cidade!), referencia, (n, t) => setProgresso(`Localizando cidades no mapa: ${n} de ${t}…`));
    setProgresso('');
    atualizar(e => ({ ...e, auditores: e.auditores.map(a => (a.cidade && !a.casa && achadas.get(a.cidade.trim()) ? { ...a, casa: achadas.get(a.cidade.trim())! } : a)) }));
    const naoAchadas = [...achadas].filter(([, p]) => !p).map(([c]) => c);
    if (naoAchadas.length) setAviso(`Não encontrei no mapa: ${naoAchadas.join(', ')}. Use a mira ao lado da pessoa para marcar.`);
  };

  const marcar = (p: Ponto) => { if (marcando) alterar(marcando, { casa: p }); setMarcando(null); };

  return (
    <div className="pagina">
      <header className="pagina-cab">
        <div>
          <h1>Equipe</h1>
          <p>Quem dirige, quem vai de carona e de qual cidade cada um sai. As rotas usam essas informações.</p>
        </div>
        <div className="acoes-cab">
          <button className="botao secundario" onClick={() => baixarModelo('equipe', distrito)}><Download size={16} /> Baixar planilha modelo</button>
          <label className="botao primario">
            <FileUp size={16} /> Importar planilha da equipe
            <input type="file" accept=".xlsx,.xls,.csv" className="so-leitor" onChange={e => { const f = e.target.files?.[0]; if (f) importar(f); e.target.value = ''; }} />
          </label>
        </div>
      </header>
      <SeletorDistrito op={op} />
      {progresso && <div className="faixa-aviso" role="status">{progresso}</div>}
      {aviso && <div className="faixa-aviso" role="status"><div>{aviso}</div><button className="botao fantasma" onClick={() => setAviso('')} aria-label="Fechar aviso">×</button></div>}
      {!distrito && (
        <section className="cartao passo-a-passo">
          <h2>Comece pela equipe</h2>
          <ol>
            <li>Clique em <b>Baixar planilha modelo</b>, preencha uma linha por pessoa (nome, MOTORISTA ou CARONA, distrito, cidade) e salve.</li>
            <li>Clique em <b>Importar planilha da equipe</b>. Os distritos da planilha são criados sozinhos e as cidades são localizadas no mapa.</li>
          </ol>
          <p className="fraco">Também dá para criar um distrito acima e cadastrar as pessoas uma a uma.</p>
        </section>
      )}

      {distrito && (
        <>
          <section className="kpis kpis-3">
            <div className="kpi"><span className="kpi-rot">Motoristas ativos</span><span className="kpi-val num">{motoristas.length}</span><span className="kpi-sub">{lugares} lugares para carona</span></div>
            <div className="kpi"><span className="kpi-rot">Caronas ativos</span><span className="kpi-val num">{caronas}</span><span className="kpi-sub">{caronas > lugares ? <b className="txt-alerta">faltam {caronas - lugares} lugares</b> : 'lugares suficientes'}</span></div>
            <div className="kpi"><span className="kpi-rot">Sem cidade no mapa</span><span className={`kpi-val num ${equipe.some(a => !a.casa) ? 'txt-alerta' : ''}`}>{equipe.filter(a => !a.casa).length}</span><span className="kpi-sub">precisam de localização para a rota</span></div>
          </section>
          {marcando && <div className="faixa-aviso destaque"><Crosshair size={16} /> Clique no mapa na cidade de <b>{equipe.find(a => a.id === marcando)?.nome}</b>. <button className="botao fantasma" onClick={() => setMarcando(null)}>Cancelar</button></div>}

          <div className="op-layout">
            <section className="cartao sem-pad">
              <form className="linha-adicionar" onSubmit={adicionar}>
                <input value={nome} onChange={e => setNome(e.target.value)} placeholder="Nome da pessoa" aria-label="Nome" />
                <div className="alternar">
                  <button type="button" aria-pressed={papel === 'motorista'} onClick={() => setPapel('motorista')}><Car size={15} /> Motorista</button>
                  <button type="button" aria-pressed={papel === 'carona'} onClick={() => setPapel('carona')}><UserRound size={15} /> Carona</button>
                </div>
                <button className="botao primario" type="submit" disabled={!nome.trim()}><Plus size={16} /> Adicionar</button>
              </form>
              {equipe.length === 0 ? <p className="vazio pad">Ninguém neste distrito ainda. Adicione acima ou importe a escala na tela <b>Escala</b>.</p> : (
                <div className="tabela-rolo">
                  <table className="tabela-equipe">
                    <thead><tr><th>Nome</th><th>Papel</th><th>Cidade de saída</th><th className="dir">Lugares</th><th>Distrito</th><th /></tr></thead>
                    <tbody>
                      {equipe.map(a => (
                        <tr key={a.id} className={a.ativo ? '' : 'inativo'}>
                          <td><strong>{a.nome}</strong>{!a.ativo && <span className="sub">inativo</span>}</td>
                          <td>
                            <div className="alternar mini">
                              <button aria-pressed={a.papel === 'motorista'} onClick={() => alterar(a.id, { papel: 'motorista', lugares: a.lugares ?? 4 })} title="Motorista"><Car size={14} /></button>
                              <button aria-pressed={a.papel === 'carona'} onClick={() => alterar(a.id, { papel: 'carona' })} title="Carona"><UserRound size={14} /></button>
                            </div>
                          </td>
                          <td>
                            <div className="cidade-campo">
                              <input value={a.cidade ?? ''} placeholder="Ex.: Nova Prata" onChange={e => alterar(a.id, { cidade: e.target.value, casa: undefined })}
                                onBlur={() => { if (a.cidade && !a.casa) localizar(a); }} aria-label={`Cidade de ${a.nome}`} />
                              {a.casa ? <span className="ok-pino" title="Localizada no mapa"><LocateFixed size={14} /></span>
                                : <button className="botao-icone" title="Localizar cidade" disabled={!a.cidade || buscando === a.id} onClick={() => localizar(a)}><LocateFixed size={14} /></button>}
                              <button className="botao-icone" title="Marcar no mapa" onClick={() => setMarcando(a.id)}><Crosshair size={14} /></button>
                            </div>
                          </td>
                          <td className="dir">{a.papel === 'motorista' ? (
                            <input className="num-curto" type="number" min={0} max={8} value={a.lugares ?? 4} onChange={e => alterar(a.id, { lugares: Number(e.target.value) })} aria-label="Lugares livres" />
                          ) : <span className="fraco">—</span>}</td>
                          <td>
                            <select value={a.distrito} onChange={e => alterar(a.id, { distrito: e.target.value })} aria-label="Distrito">
                              {distritos.map(d => <option key={d} value={d}>{d}</option>)}
                            </select>
                          </td>
                          <td className="nowrap">
                            <label className="interruptor" title={a.ativo ? 'Ativo' : 'Inativo'}><input type="checkbox" checked={a.ativo} onChange={e => alterar(a.id, { ativo: e.target.checked })} /><span /></label>
                            <button className="botao-icone" title="Remover" onClick={() => { if (confirm(`Remover ${a.nome}?`)) atualizar(e => ({ ...e, auditores: e.auditores.filter(x => x.id !== a.id) })); }}><Trash2 size={14} /></button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
            <section className="cartao sem-pad mapa-cartao">
              <MapaOperacao unidades={unidades} auditores={equipe} aoClicar={marcando ? marcar : undefined} altura={480} />
            </section>
          </div>
        </>
      )}
    </div>
  );
}
