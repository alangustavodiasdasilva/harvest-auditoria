import { useMemo, useState } from 'react';
import { Crosshair, FileUp, Info, Search, Trash2 } from 'lucide-react';
import type { Operacao } from '../../hooks/useOperacao';
import type { IndicadorUnidade } from '../../lib/operacao/cores';
import type { Ponto } from '../../lib/operacao/tipos';
import { lerArquivoMapa } from '../../lib/operacao/kml';
import { montarUnidades } from '../../lib/operacao/unidades';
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

  const doDistrito = useMemo(() => estado.unidades.filter(u => u.distrito === distrito), [estado.unidades, distrito]);
  const lista = useMemo(() => {
    const t = busca.trim().toLowerCase();
    const base = t ? estado.unidades.filter(u => [u.nome, u.cidade ?? '', u.distrito, ...u.apelidos].some(v => v.toLowerCase().includes(t))) : doDistrito;
    return [...base].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [busca, estado.unidades, doDistrito]);

  const importar = async (f: File) => {
    setCarregando(true);
    setAviso('');
    try {
      const pontos = await lerArquivoMapa(f);
      if (!pontos.length) throw new Error('Nenhum ponto encontrado no arquivo.');
      const { unidades, semLocal } = montarUnidades({ pontos, rotulosEscala: [], filiais, existentes: estado.unidades });
      atualizar(e => ({ ...e, unidades }));
      const ds = new Set(unidades.map(u => u.distrito)).size;
      setAviso(`${pontos.length} pontos importados em ${ds} distrito(s).${semLocal.length ? ` ${semLocal.length} unidade(s) ainda sem localização.` : ''}`);
    } catch (err) {
      setAviso(err instanceof Error ? err.message : 'Não foi possível ler o arquivo do mapa.');
    } finally {
      setCarregando(false);
    }
  };

  const marcar = (p: Ponto) => {
    if (!marcando) return;
    atualizar(e => ({ ...e, unidades: e.unidades.map(u => (u.id === marcando ? { ...u, local: p } : u)) }));
    setMarcando(null);
  };

  const alterar = (id: string, campo: 'distrito' | 'cidade' | 'nome', valor: string) =>
    atualizar(e => ({ ...e, unidades: e.unidades.map(u => (u.id === id ? { ...u, [campo]: valor } : u)) }));

  const remover = (id: string, nome: string) => {
    if (!confirm(`Remover a unidade “${nome}”?`)) return;
    atualizar(e => ({ ...e, unidades: e.unidades.filter(u => u.id !== id) }));
  };

  return (
    <div className="pagina">
      <header className="pagina-cab">
        <div>
          <h1>Unidades e mapa</h1>
          <p>Unidades por distrito, com os números da auditoria de cargas. Clique em um ponto para ver os detalhes.</p>
        </div>
        <label className={`botao primario ${carregando ? 'ocupado' : ''}`}>
          <FileUp size={16} /> {carregando ? 'Lendo mapa…' : 'Importar mapa (KML/KMZ)'}
          <input type="file" accept=".kml,.kmz" className="so-leitor" onChange={e => { const f = e.target.files?.[0]; if (f) importar(f); e.target.value = ''; }} />
        </label>
      </header>

      {estado.unidades.length === 0 ? (
        <section className="cartao passo-a-passo">
          <h2><Info size={18} /> Traga as unidades do seu My Maps</h2>
          <ol>
            <li>Abra o mapa no Google My Maps (o mesmo cadastrado em <b>Mapas</b>).</li>
            <li>No menu <b>⋮</b> ao lado do nome do mapa, escolha <b>Exportar para KML/KMZ</b>, marque “Mapa inteiro” e baixe.</li>
            <li>Clique em <b>Importar mapa</b> aqui e escolha o arquivo. Cada camada do mapa vira um <b>distrito</b>.</li>
          </ol>
          <p className="fraco">O Google não deixa outro site ler os pontos sozinho; por isso esse passo é feito uma vez (e de novo só quando o mapa mudar).</p>
        </section>
      ) : (
        <>
          <SeletorDistrito op={op} />
          {aviso && <div className="faixa-aviso" role="status">{aviso}</div>}
          {marcando && (
            <div className="faixa-aviso destaque" role="status">
              <Crosshair size={16} /> Clique no mapa onde fica <b>{estado.unidades.find(u => u.id === marcando)?.nome}</b>.
              <button className="botao fantasma" onClick={() => setMarcando(null)}>Cancelar</button>
            </div>
          )}
          <div className="op-layout">
            <section className="cartao sem-pad mapa-cartao">
              <MapaOperacao unidades={busca ? lista : doDistrito} indicadores={indicadores} aoClicar={marcando ? marcar : undefined} foco={foco} altura="calc(100vh - 260px)" />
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
              <div className="lista-lateral-pe">
                <button className="link-acao" onClick={() => {
                  const nome = prompt('Nome do novo distrito:')?.trim();
                  if (nome) atualizar(e => ({ ...e, distritoAtual: nome, distritosExtras: [...new Set([...e.distritosExtras, nome])] }));
                  if (nome) setAviso(`Distrito “${nome}” criado: mova unidades para ele pelo seletor ao lado de cada uma.`);
                }}>+ Novo distrito</button>
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
