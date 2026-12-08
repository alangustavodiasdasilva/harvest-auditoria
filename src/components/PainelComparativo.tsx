import { useMemo, useState } from 'react';
import { ArrowRight, Download, FileSpreadsheet, Search } from 'lucide-react';
import type { Carga, Entidade, ResultadoComparativo } from '../lib/tipos';
import { compararAcumulado, exportarComparativo, lerLinhas } from '../lib/planilha';
import { num } from '../lib/formato';
import { Envio } from './Envio';
import { EtiquetaStatus } from './Etiqueta';

type Filtro = 'TUDO' | 'OK' | 'DIVERGENTE' | 'RATEIO' | 'INCONSISTENTE';

const passa = (r: ResultadoComparativo, f: Filtro) =>
  f === 'TUDO' ||
  (f === 'OK' && r.status === 'OK') ||
  (f === 'DIVERGENTE' && r.status === 'DIVERGENTE') ||
  (f === 'RATEIO' && r.status === 'POSSÍVEL RATEIO') ||
  (f === 'INCONSISTENTE' && r.status === 'NÃO ENCONTRADO NA AUDITORIA');

/** Célula que mostra o valor auditado e, se divergir, o valor do acumulado logo abaixo. */
function Par({ a, b, div }: { a: string; b: string; div: boolean }) {
  return (
    <td className={div ? 'par-div' : ''}>
      <div className="truncar" title={a}>{a}</div>
      {div && <div className="par-b truncar" title={b}><ArrowRight size={12} strokeWidth={1.5} /> {b}</div>}
    </td>
  );
}

export function PainelComparativo({ filiais, cargas }: { filiais: Entidade[]; cargas: Carga[] }) {
  const [filial, setFilial] = useState('');
  const [buscaFilial, setBuscaFilial] = useState('');
  const [resultado, setResultado] = useState<ResultadoComparativo[]>([]);
  const [arquivo, setArquivo] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('TUDO');
  const [busca, setBusca] = useState('');

  const enviar = async (f: File) => {
    if (!filial) return;
    setCarregando(true);
    setErro('');
    try {
      const base = filial === 'TODAS' ? cargas : cargas.filter(c => c.unidade === filial);
      if (base.length === 0) throw new Error('Nenhuma carga encontrada para a filial selecionada.');
      const linhas = await lerLinhas(f);
      const r = compararAcumulado(linhas, base);
      if (!r.length) throw new Error('Não reconheci nenhum romaneio nesta planilha. O acumulado precisa ter uma coluna de romaneio/número do documento (veja o modelo).');
      setResultado(r);
      setArquivo(f.name);
      setFiltro('TUDO');
    } catch (err) {
      console.error(err);
      setErro(err instanceof Error && err.message ? err.message : 'Erro ao processar o comparativo.');
    } finally {
      setCarregando(false);
    }
  };

  const contagem = useMemo(() => ({
    TUDO: resultado.length,
    OK: resultado.filter(r => passa(r, 'OK')).length,
    DIVERGENTE: resultado.filter(r => passa(r, 'DIVERGENTE')).length,
    RATEIO: resultado.filter(r => passa(r, 'RATEIO')).length,
    INCONSISTENTE: resultado.filter(r => passa(r, 'INCONSISTENTE')).length,
  }), [resultado]);

  const visiveis = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return resultado.filter(r => passa(r, filtro)).filter(r => !t || [
      String(r.romaneio), r.original?.produtor, r.acumulado.produtor, r.original?.placa, r.acumulado.placa, r.original?.cnpj,
    ].some(v => (v ?? '').toLowerCase().includes(t)));
  }, [resultado, filtro, busca]);

  const opcoes = filiais.filter(f => f.nome.toLowerCase().includes(buscaFilial.toLowerCase()));
  const modelo = `${import.meta.env.BASE_URL}modelo_audit_final.xlsx`;

  const BLOCOS: { f: Filtro; rotulo: string; cls: string }[] = [
    { f: 'TUDO', rotulo: 'Analisados', cls: '' },
    { f: 'OK', rotulo: 'Conformes', cls: 'ok' },
    { f: 'DIVERGENTE', rotulo: 'Divergentes', cls: 'alerta' },
    { f: 'RATEIO', rotulo: 'Possíveis rateios', cls: 'achado' },
    { f: 'INCONSISTENTE', rotulo: 'Não encontrados', cls: 'duvida' },
  ];

  return (
    <div className="pilha">
      <section className="vidro cartao">
        <div className="cab-secao">
          <div>
            <h2 className="titulo-secao">Como funciona</h2>
            <p className="rot">Escolha a unidade e carregue a planilha do acumulado. Cada romaneio é casado com a auditoria pelo número e pela placa.</p>
          </div>
          <a className="chave" href={modelo} download="modelo_audit_final.xlsx">
            <FileSpreadsheet size={14} strokeWidth={1.5} /> Baixar modelo (.xlsx)
          </a>
        </div>

        <div className="passos">
          <div className="passo">
            <span className="hud">1 · Unidade de referência</span>
            <div className="campo-combo">
              <div className="busca">
                <Search size={14} strokeWidth={1.5} aria-hidden="true" />
                <input value={buscaFilial} onChange={e => setBuscaFilial(e.target.value)} placeholder="Pesquisar unidade…" aria-label="Pesquisar unidade" />
              </div>
              <select value={filial} onChange={e => setFilial(e.target.value)} aria-label="Unidade para comparação">
                <option value="">{buscaFilial ? `${opcoes.length} unidade(s) encontrada(s)` : 'Selecione a unidade…'}</option>
                <option value="TODAS">Todas as unidades (auditoria global)</option>
                {opcoes.map(f => <option key={f.nome} value={f.nome}>{f.nome}</option>)}
              </select>
            </div>
          </div>
          <div className="passo">
            <span className="hud">2 · Planilha do acumulado</span>
            <Envio
              compacto
              titulo={filial ? (arquivo ? `Trocar planilha (${arquivo})` : 'Carregar planilha do acumulado') : 'Escolha a unidade primeiro'}
              subtitulo=""
              desabilitado={!filial}
              carregando={carregando}
              onArquivo={enviar}
            />
          </div>
        </div>
        {erro && <p className="aviso-erro" role="alert">{erro}</p>}
      </section>

      {resultado.length > 0 ? (
        <>
          <div className="filtro-blocos" role="group" aria-label="Filtrar por status">
            {BLOCOS.map(b => (
              <button key={b.f} className={`vidro bloco-botao ${b.cls}`} aria-pressed={filtro === b.f} onClick={() => setFiltro(b.f)}>
                <span className="hud">{b.rotulo}</span>
                <span className="valor num">{num(contagem[b.f])}</span>
              </button>
            ))}
          </div>

          <section className="vidro lista">
            <div className="lista-cab">
              <span className="hud">{num(visiveis.length)} de {num(resultado.length)} romaneios</span>
              <div className="lista-acoes">
                <div className="busca">
                  <Search size={14} strokeWidth={1.5} aria-hidden="true" />
                  <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Produtor, CPF, placa ou romaneio…" aria-label="Filtrar resultados" />
                </div>
                <button className="chave" onClick={() => exportarComparativo(visiveis, `comparativo_${new Date().toISOString().slice(0, 10)}.xlsx`)}>
                  <Download size={14} strokeWidth={1.5} /> Exportar
                </button>
                <button className="chave" onClick={() => { setResultado([]); setArquivo(''); }}>Recomeçar</button>
              </div>
            </div>
            <p className="rot nota-tabela">Cada célula mostra o valor auditado; quando o acumulado diverge, o valor dele aparece embaixo, com seta.</p>
            {visiveis.length === 0 ? <p className="vazio">Nenhum romaneio com este filtro.</p> : (
              <div className="tabela-rolo">
                <table className="tabela-comp">
                  <thead>
                    <tr>
                      <th className="hud">Romaneio</th>
                      <th className="hud">Status</th>
                      <th className="hud">Produtor</th>
                      <th className="hud">Placa</th>
                      <th className="hud dir">Peso (kg)</th>
                      <th className="hud">Teste</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visiveis.map((r, i) => {
                      const o = r.original;
                      const d = r.divergencias;
                      return (
                        <tr key={`${r.romaneio}-${i}`} className={r.status === 'OK' ? '' : `linha-${r.status === 'DIVERGENTE' ? 'alerta' : r.status === 'POSSÍVEL RATEIO' ? 'achado' : 'duvida'}`}>
                          <td className="num nowrap">#{r.romaneio}</td>
                          <td><EtiquetaStatus status={r.status} /></td>
                          {o ? (
                            <>
                              <Par a={o.produtor} b={r.acumulado.produtor} div={d.produtor} />
                              <Par a={o.placa} b={r.acumulado.placa} div={d.placa} />
                              <td className={`num dir nowrap ${d.peso ? 'par-div' : ''}`}>
                                {num(o.peso)}
                                {d.peso && <div className="par-b">{num(r.acumulado.peso)} <span className="sub">({o.peso - r.acumulado.peso > 0 ? '+' : ''}{num(o.peso - r.acumulado.peso)})</span></div>}
                              </td>
                              <Par a={o.teste} b={r.acumulado.teste || 'Não informado'} div={d.teste} />
                            </>
                          ) : (
                            <>
                              <td className="truncar" title={r.acumulado.produtor}>{r.acumulado.produtor}<div className="sub">só no acumulado</div></td>
                              <td className="num">{r.acumulado.placa}</td>
                              <td className="num dir">{num(r.acumulado.peso)}</td>
                              <td>{r.acumulado.teste || '—'}</td>
                            </>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : !carregando && (
        <section className="vidro cartao estado-vazio">
          <p className="rot">Escolha a unidade e carregue a planilha do acumulado para cruzar os romaneios.</p>
        </section>
      )}
    </div>
  );
}
