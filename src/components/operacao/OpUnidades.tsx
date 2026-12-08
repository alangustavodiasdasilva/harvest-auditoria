import { useEffect, useMemo, useState } from 'react';
import { Crosshair, Download, FileSpreadsheet, FileUp, Info, Plus, Search, Trash2 } from 'lucide-react';
import type { Operacao } from '../../hooks/useOperacao';
import type { IndicadorUnidade } from '../../lib/operacao/cores';
import type { Ponto, Unidade } from '../../lib/operacao/tipos';
import { ErroLinkDeRede, lerArquivoMapa } from '../../lib/operacao/kml';
import { acharUnidadeExata, idUnidade, montarUnidades, sufixoCnpj } from '../../lib/operacao/unidades';
import { baixarModelo, lerPlanilhaUnidades, lerPrimeiraAba } from '../../lib/operacao/modelos';
import { centro, localizarCidade, localizarCidades } from '../../lib/operacao/estado';
import { canonDistrito, contarTurnos, limparNomeCamada, removerUnidade } from '../../lib/operacao/pendentes';
import { MapaOperacao } from './MapaOperacao';
import { SeletorDistrito } from './SeletorDistrito';
import { num } from '../../lib/formato';

interface Props {
  op: Operacao;
  filiais: { nome: string; cnpj: string }[];
  indicadores: Record<string, IndicadorUnidade>;
}

/** Unidades no mapa, por distrito, cruzadas com os números da auditoria de cargas. */
export function OpUnidades({ op, filiais, indicadores }: Props) {
  const { estado, atualizar, distrito, distritos } = op;
  const [marcando, setMarcando] = useState<string | null>(null);
  const [foco, setFoco] = useState<string>();
  const [busca, setBusca] = useState('');
  const [aviso, setAviso] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [progresso, setProgresso] = useState('');
  const [nova, setNova] = useState({ nome: '', cidade: '' });
  /** Link do mapa completo, quando o arquivo importado só tinha o link de rede. */
  const [linkMapa, setLinkMapa] = useState<string | null>(null);

  // a mira vale só para a unidade escolhida no distrito atual; Esc cancela
  const marcandoAtual = marcando && estado.unidades.some(u => u.id === marcando && u.distrito === distrito) ? marcando : null;
  useEffect(() => {
    if (!marcando) return;
    const tecla = (ev: KeyboardEvent) => { if (ev.key === 'Escape') setMarcando(null); };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, [marcando]);

  const doDistrito = useMemo(() => estado.unidades.filter(u => u.distrito === distrito), [estado.unidades, distrito]);
  const lista = useMemo(() => {
    const t = busca.trim().toLowerCase();
    const base = t ? estado.unidades.filter(u => [u.nome, u.cidade ?? '', u.distrito, ...u.apelidos].some(v => v.toLowerCase().includes(t))) : doDistrito;
    return [...base].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [busca, estado.unidades, doDistrito]);

  const importar = async (f: File) => {
    setCarregando(true);
    setAviso('');
    setLinkMapa(null);
    try {
      const pontos = await lerArquivoMapa(f);
      if (!pontos.length) throw new Error('Nenhum ponto encontrado no arquivo.');
      const montadas = montarUnidades({ pontos, rotulosEscala: [], filiais, existentes: estado.unidades });
      const semLocal = montadas.semLocal;
      // camadas do mapa que só diferem por maiúsculas de um distrito existente caem nele
      // "Nova Prata (20 unidades )" vira o distrito "Nova Prata"
      const unidades = montadas.unidades.map(u => ({ ...u, distrito: canonDistrito(limparNomeCamada(u.distrito), distritos) }));
      atualizar(e => ({ ...e, unidades, distritoAtual: e.distritoAtual || unidades[0]?.distrito || '' }));
      const ds = new Set(unidades.map(u => u.distrito)).size;
      setAviso(`${pontos.length} pontos importados em ${ds} distrito(s).${semLocal.length ? ` ${semLocal.length} unidade(s) ainda sem localização.` : ''}`);
    } catch (err) {
      if (err instanceof ErroLinkDeRede && err.link) setLinkMapa(err.link);
      else setAviso(err instanceof Error ? err.message : 'Não foi possível ler o arquivo do mapa.');
    } finally {
      setCarregando(false);
    }
  };

  /** Importa a planilha modelo de unidades; sem coordenadas, localiza pela cidade. */
  const importarPlanilha = async (f: File) => {
    if (!distrito) {
      // sem distrito selecionado, todas as linhas precisam trazer o distrito
      const previa = lerPlanilhaUnidades(await lerPrimeiraAba(f), '');
      if (previa.unidades.some(u => !u.distritoInformado)) { setAviso('Crie ou escolha um distrito antes de importar: há unidades sem distrito na planilha.'); return; }
    }
    const lido = lerPlanilhaUnidades(await lerPrimeiraAba(f), distrito);
    const avisos = lido.avisos;
    const lidas = lido.unidades.map(u => ({ ...u, distrito: canonDistrito(u.distrito, distritos) }));
    if (!lidas.length) { setAviso(avisos[0] ?? 'Nenhuma unidade encontrada na planilha. Use o modelo de unidades (coluna “Unidade”).'); return; }
    const lista: Unidade[] = [...estado.unidades];
    let novas = 0;
    for (const l of lidas) {
      // comparação exata: "Unidade 1" e "Unidade 2" são unidades diferentes
      const existente = acharUnidadeExata(l.nome, l.cnpj, lista);
      const local = l.lat !== undefined && l.lng !== undefined ? { lat: l.lat, lng: l.lng } : undefined;
      if (existente) {
        // distrito em branco na planilha não tira a unidade do distrito em que ela já está
        Object.assign(existente, { distrito: l.distritoInformado ? l.distrito : existente.distrito, cidade: l.cidade ?? existente.cidade, local: local ?? existente.local,
          cnpjSufixo: existente.cnpjSufixo ?? (l.cnpj ? sufixoCnpj(l.cnpj) : undefined) });
      } else {
        lista.push({ id: idUnidade(l.nome, new Set(lista.map(u => u.id))), nome: l.nome, distrito: l.distrito, cidade: l.cidade, local,
          cnpjSufixo: l.cnpj ? sufixoCnpj(l.cnpj) : undefined, apelidos: [l.nome] });
        novas++;
      }
    }
    const ds = [...new Set(lidas.map(l => l.distrito))];
    atualizar(e => ({ ...e, unidades: lista, distritoAtual: e.distritoAtual || ds[0], distritosExtras: [...new Set([...e.distritosExtras, ...ds])] }));
    setAviso(`${lidas.length} unidade(s) lidas, ${novas} nova(s).${avisos.length ? ` ${avisos.join(' ')}` : ''}`);
    const semLocal = lista.filter(u => !u.local && u.cidade);
    if (!semLocal.length) return;
    const ref = centro(lista.flatMap(u => (u.local ? [u.local] : [])));
    const achadas = await localizarCidades(semLocal.map(u => u.cidade!), ref, (n, t) => setProgresso(`Localizando pela cidade: ${n} de ${t}…`));
    setProgresso('');
    atualizar(e => ({ ...e, unidades: e.unidades.map(u => (!u.local && u.cidade && achadas.get(u.cidade.trim()) ? { ...u, local: achadas.get(u.cidade.trim())! } : u)) }));
    setAviso(a => `${a} Unidades sem coordenadas foram colocadas no centro da cidade; ajuste com a mira se precisar.`);
  };

  /** Adiciona uma unidade à mão; com cidade, coloca no centro dela (ajustável com a mira). */
  const adicionar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const nome = nova.nome.trim(), cidade = nova.cidade.trim();
    if (!nome || !distrito) return;
    if (acharUnidadeExata(nome, undefined, doDistrito)) { setAviso(`Já existe a unidade “${nome}” neste distrito.`); return; }
    const id = idUnidade(nome, new Set(estado.unidades.map(u => u.id)));
    atualizar(e => ({ ...e, unidades: [...e.unidades, { id, nome, distrito, cidade: cidade || undefined, cnpjSufixo: sufixoCnpj(nome), apelidos: [nome] }] }));
    setNova({ nome: '', cidade: '' });
    if (!cidade) { setAviso(`“${nome}” adicionada sem localização: clique na mira ao lado dela e depois no mapa.`); setMarcando(id); return; }
    const ponto = await localizarCidade(cidade, centro(doDistrito.flatMap(u => (u.local ? [u.local] : []))));
    if (ponto) { atualizar(e => ({ ...e, unidades: e.unidades.map(u => (u.id === id ? { ...u, local: ponto } : u)) })); setAviso(`“${nome}” colocada no centro de ${cidade}. Use a mira para acertar a posição exata.`); }
    else { setAviso(`Não encontrei “${cidade}” no mapa. Clique no mapa para marcar onde fica “${nome}”.`); setMarcando(id); }
  };

  const marcar = (p: Ponto) => {
    if (!marcandoAtual) return;
    atualizar(e => ({ ...e, unidades: e.unidades.map(u => (u.id === marcandoAtual ? { ...u, local: p } : u)) }));
    setMarcando(null);
    setAviso('');
  };

  const alterar = (id: string, campo: 'distrito' | 'cidade' | 'nome', valor: string) =>
    atualizar(e => ({ ...e, unidades: e.unidades.map(u => (u.id === id ? { ...u, [campo]: valor } : u)) }));

  const remover = (id: string, nome: string) => {
    const n = contarTurnos(estado, { unidadeId: id });
    if (!confirm(n ? `Remover a unidade “${nome}”? Ela tem ${n} turno(s) na escala, que também serão removidos.` : `Remover a unidade “${nome}”?`)) return;
    atualizar(e => removerUnidade(e, id));
  };

  return (
    <div className="pagina">
      <header className="pagina-cab">
        <div>
          <h1>Unidades e mapa</h1>
          <p>Unidades por distrito, com os números da auditoria de cargas. Clique em um ponto para ver os detalhes.</p>
        </div>
        <div className="acoes-cab">
          <button className="botao secundario" onClick={() => baixarModelo('unidades', distrito)}><Download size={16} /> Modelo de unidades</button>
          <label className="botao secundario">
            <FileSpreadsheet size={16} /> Importar planilha
            <input type="file" accept=".xlsx,.xls,.csv" className="so-leitor" onChange={e => { const f = e.target.files?.[0]; if (f) importarPlanilha(f); e.target.value = ''; }} />
          </label>
          <label className={`botao primario ${carregando ? 'ocupado' : ''}`}>
            <FileUp size={16} /> {carregando ? 'Lendo mapa…' : 'Importar mapa (KML/KMZ)'}
            <input type="file" accept=".kml,.kmz" className="so-leitor" onChange={e => { const f = e.target.files?.[0]; if (f) importar(f); e.target.value = ''; }} />
          </label>
        </div>
      </header>
      <SeletorDistrito op={op} />
      {progresso && <div className="faixa-aviso" role="status">{progresso}</div>}
      {aviso && <div className="faixa-aviso" role="status"><div>{aviso}</div><button className="botao fantasma" onClick={() => setAviso('')} aria-label="Fechar aviso">×</button></div>}

      {linkMapa && (
        <section className="cartao passo-a-passo destaque-cartao" role="alert">
          <h2><Info size={18} /> Falta um passo: esse arquivo é só um atalho para o mapa</h2>
          <p className="texto-situ">O arquivo que você importou não traz as unidades, só o endereço do mapa no Google. O Google não deixou o sistema buscar os pontos sozinho, então faça assim:</p>
          <ol>
            <li>Clique em <b>Baixar o mapa completo</b>. O Google vai baixar um arquivo <b>.kml</b> com todas as unidades.</li>
            <li>Depois clique em <b>Importar mapa (KML/KMZ)</b> e escolha esse arquivo que acabou de baixar.</li>
          </ol>
          <div className="acoes-cab">
            <a className="botao primario" href={linkMapa} target="_blank" rel="noreferrer"><Download size={16} /> Baixar o mapa completo</a>
            <button className="botao fantasma" onClick={() => setLinkMapa(null)}>Fechar</button>
          </div>
          <p className="fraco">Se o Google pedir login ou disser que você não tem acesso, entre com a conta que enxerga o mapa. Outra opção: no My Maps, exportar de novo com “Mapa inteiro” e desmarcar “Manter os dados atualizados com o link de rede”.</p>
        </section>
      )}
      {estado.unidades.length === 0 && (
        <section className="cartao passo-a-passo">
          <h2><Info size={18} /> Como trazer as unidades (escolha um jeito)</h2>
          <ol>
            <li><b>Pelo My Maps:</b> no Google My Maps, menu <b>⋮</b> ao lado do nome do mapa → <b>Exportar para KML/KMZ</b> (mapa inteiro, com “Manter os dados atualizados com o link de rede” desmarcado) → <b>Importar mapa</b> aqui. Cada camada do mapa vira um distrito.</li>
            <li><b>Pela planilha:</b> <b>Modelo de unidades</b> → preencha unidade, final do CNPJ, distrito e cidade (latitude/longitude são opcionais) → <b>Importar planilha</b>.</li>
            <li><b>À mão:</b> crie o distrito acima e adicione cada unidade pelo nome e cidade; use a mira <Crosshair size={13} /> para acertar a posição no mapa.</li>
          </ol>
          <p className="fraco">O Google não deixa outro site ler o My Maps sozinho; por isso a exportação é feita uma vez (e de novo só quando o mapa mudar).</p>
        </section>
      )}
      {!distrito && estado.unidades.length === 0 ? null : (
        <>
          {marcandoAtual && (
            <div className="faixa-aviso destaque" role="status">
              <Crosshair size={16} /> Clique no mapa onde fica <b>{estado.unidades.find(u => u.id === marcandoAtual)?.nome}</b>.
              <button className="botao fantasma" onClick={() => setMarcando(null)}>Cancelar</button>
            </div>
          )}
          <div className="op-layout">
            <section className="cartao sem-pad mapa-cartao">
              <MapaOperacao unidades={busca ? lista : doDistrito} indicadores={indicadores} aoClicar={marcandoAtual ? marcar : undefined} foco={foco} altura="calc(100vh - 260px)" />
              <div className="legenda-mapa">
                <span><i className="pino-unidade mini" style={{ ['--cor' as string]: '#1d7a4b' }} /> sem negativas</span>
                <span><i className="pino-unidade mini" style={{ ['--cor' as string]: '#a86a0c' }} /> com negativas</span>
                <span><i className="pino-unidade mini" style={{ ['--cor' as string]: '#c9362f' }} /> 20% ou mais negativas</span>
                <span><i className="pino-unidade mini" style={{ ['--cor' as string]: '#7a857e' }} /> sem cargas</span>
              </div>
            </section>

            <section className="cartao sem-pad lista-lateral">
              <div className="lista-lateral-cab">
                <label className="busca">
                  <Search size={15} aria-hidden="true" />
                  <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar em todos os distritos…" aria-label="Buscar unidade" />
                </label>
                <span className="fraco num">{num(lista.length)} unidades</span>
              </div>
              {distrito && !busca && (
                <form className="linha-adicionar compacta" onSubmit={adicionar}>
                  <input value={nova.nome} onChange={e => setNova({ ...nova, nome: e.target.value })} placeholder="Nova unidade (ex.: Bocchi 13-07)" aria-label="Nome da unidade" />
                  <input value={nova.cidade} onChange={e => setNova({ ...nova, cidade: e.target.value })} placeholder="Cidade" aria-label="Cidade da unidade" />
                  <button className="botao primario" type="submit" disabled={!nova.nome.trim()} title="Adicionar unidade"><Plus size={16} /></button>
                </form>
              )}
              {lista.length === 0 && <p className="vazio pad">{busca ? 'Nenhuma unidade encontrada.' : `Nenhuma unidade em ${distrito || 'nenhum distrito'} ainda. Adicione acima ou importe.`}</p>}
              <ul className="lista-unidades">
                {lista.map(u => {
                  const ind = indicadores[u.id];
                  return (
                    <li key={u.id} className={foco === u.id ? 'ativo' : ''}>
                      <button className="lu-principal" onClick={() => setFoco(u.id)}>
                        <span className="lu-nome">{u.nome}</span>
                        <span className="lu-sub">
                          {u.cidade || (u.local ? 'no mapa' : <b className="txt-alerta">sem localização</b>)}
                          {ind?.cargas ? <> · {num(ind.cargas)} cargas · <b className={ind.pctNegativa ? 'txt-alerta' : 'txt-ok'}>{ind.pctNegativa}% neg.</b></> : null}
                        </span>
                      </button>
                      <div className="lu-acoes">
                        <select value={u.distrito} onChange={e => alterar(u.id, 'distrito', e.target.value)} aria-label={`Distrito de ${u.nome}`}>
                          {[...new Set([...distritos, u.distrito])].map(d => <option key={d} value={d}>{d}</option>)}
                        </select>
                        <button className="botao-icone" title="Marcar posição no mapa" onClick={() => setMarcando(u.id)}><Crosshair size={15} /></button>
                        <button className="botao-icone" title="Remover" onClick={() => remover(u.id, u.nome)}><Trash2 size={15} /></button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
