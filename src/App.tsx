import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LayoutGrid, Rows3, Search, X } from 'lucide-react';
import type { Carga, Entidade } from './lib/tipos';
import { agregar, lerLinhas, linhasParaCargas, validarPlanilhaCargas } from './lib/planilha';
import { apagarDadosAntigos } from './lib/armazenamento';
import { FILTROS_VAZIOS, filtrarCargas, intervaloDatas, type Filtros } from './lib/filtros';
import { nomeFilial, num } from './lib/formato';
import { Lateral, type Aba } from './components/Lateral';
import { BarraFiltros } from './components/BarraFiltros';
import { Envio } from './components/Envio';
import { VisaoGeral } from './components/VisaoGeral';
import { TabelaEntidades } from './components/TabelaEntidades';
import { CartaoEntidade } from './components/CartaoEntidade';
import { PainelAlertas } from './components/PainelAlertas';
import { PainelComparativo } from './components/PainelComparativo';
import { Extrato } from './components/Extrato';
import { Mapas } from './components/Mapas';
import { OpInicio } from './components/operacao/OpInicio';
import { OpUnidades } from './components/operacao/OpUnidades';
import { OpEquipe } from './components/operacao/OpEquipe';
import { OpEscala } from './components/operacao/OpEscala';
import { OpRotas } from './components/operacao/OpRotas';
import { useOperacao } from './hooks/useOperacao';
import { casarUnidade } from './lib/operacao/unidades';
import type { IndicadorUnidade } from './lib/operacao/cores';

interface Sessao { arquivo: string; importadoEm: number; cargas: Carga[] }

const PAGINA_CARTOES = 48;
const ABAS: Aba[] = ['geral', 'filial', 'produtor', 'auditoria', 'comparativo', 'op-inicio', 'op-unidades', 'op-equipe', 'op-escala', 'op-rotas', 'mapas'];
const dataBR = (iso: string) => iso.split('-').reverse().join('/');

function filtrarEntidades(lista: Entidade[], termo: string) {
  const t = termo.trim().toLowerCase();
  if (!t) return lista;
  const digitos = t.replace(/\D/g, '');
  return lista.filter(d =>
    d.nome.toLowerCase().includes(t) ||
    (digitos !== '' && d.cnpj.replace(/\D/g, '').includes(digitos)) ||
    d.subitems.some(s => s.toLowerCase().includes(t)) ||
    d.detalhesCargas.some(c => c.placa.toLowerCase().includes(t) || c.documento.toLowerCase().includes(t)),
  );
}

export default function App() {
  const [sessao, setSessao] = useState<Sessao | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');

  // a tela aberta é lembrada ao recarregar (só o nome da tela; nenhum dado de produtor)
  const [aba, setAba] = useState<Aba>(() => {
    try { const a = localStorage.getItem('harvest.tela'); return a && ABAS.includes(a as Aba) ? (a as Aba) : 'geral'; } catch { return 'geral'; }
  });
  const [filtros, setFiltros] = useState<Filtros>(FILTROS_VAZIOS);
  const [busca, setBusca] = useState('');
  const [modo, setModo] = useState<'tabela' | 'cartoes'>('tabela');
  const [limite, setLimite] = useState(PAGINA_CARTOES);
  const [aberta, setAberta] = useState<Entidade | null>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const op = useOperacao();

  // LGPD: a planilha de cargas (dados de produtores) fica só na memória da aba e some ao fechar ou recarregar.
  // Versões antigas gravavam uma cópia no navegador; ela é apagada aqui.
  useEffect(() => { apagarDadosAntigos(); }, []);

  const enviar = async (f: File) => {
    setCarregando(true);
    setErro('');
    try {
      const linhas = await lerLinhas(f);
      const invalida = validarPlanilhaCargas(linhas);
      if (invalida) throw new Error(invalida);
      const cargas = linhasParaCargas(linhas);
      if (cargas.length === 0) throw new Error('Nenhuma carga encontrada na planilha.');
      const nova = { arquivo: f.name, importadoEm: Date.now(), cargas };
      setSessao(nova);
      setFiltros(FILTROS_VAZIOS);
      setAberta(null);
      irPara('geral');
    } catch (err) {
      console.error(err);
      setErro(err instanceof Error && err.message ? err.message : 'Não foi possível ler o arquivo. Verifique se é a planilha correta.');
    } finally {
      setCarregando(false);
    }
  };

  const descartar = () => {
    if (!confirm('Fechar a planilha atual? Os dados saem da tela e nada fica guardado.')) return;
    setSessao(null);
    setAberta(null);
    setFiltros(FILTROS_VAZIOS);
  };

  function irPara(nova: Aba) {
    setAba(nova);
    try { localStorage.setItem('harvest.tela', nova); } catch { /* sem armazenamento */ }
    setBusca('');
    setLimite(PAGINA_CARTOES);
  }

  // análise completa (para listas de filtro) e análise filtrada (para as telas)
  const completa = useMemo(() => (sessao ? agregar(sessao.cargas, sessao.arquivo) : null), [sessao]);
  const cargasFiltradas = useMemo(() => (sessao ? filtrarCargas(sessao.cargas, filtros) : []), [sessao, filtros]);
  const analise = useMemo(() => (sessao ? agregar(cargasFiltradas, sessao.arquivo) : null), [sessao, cargasFiltradas]);
  const limites = useMemo(() => intervaloDatas(sessao?.cargas ?? []), [sessao]);

  const abrirProdutor = useCallback((nome: string) => {
    const p = analise?.produtores.find(x => x.nome === nome);
    if (p) setAberta(p);
  }, [analise]);
  const fecharExtrato = useCallback(() => setAberta(null), []);

  const lista = useMemo(() => {
    if (!analise || (aba !== 'filial' && aba !== 'produtor')) return [];
    return filtrarEntidades(aba === 'produtor' ? analise.produtores : analise.filiais, busca);
  }, [analise, aba, busca]);

  const periodo = useMemo(() => {
    const de = filtros.de || limites.min, ate = filtros.ate || limites.max;
    const datas = de && ate ? (de === ate ? dataBR(de) : `${dataBR(de)} a ${dataBR(ate)}`) : 'Sem datas na planilha';
    return `${datas} · ${filtros.filial ? nomeFilial(filtros.filial) : 'todas as filiais'}`;
  }, [filtros, limites]);

  // números da auditoria de cargas de cada unidade do mapa (cruzando filial ↔ unidade pelo CNPJ/nome)
  const filiaisCargas = useMemo(() => (completa?.filiais ?? []).map(f => ({ nome: nomeFilial(f.nome), cnpj: f.cnpj })), [completa]);
  const indicadores = useMemo(() => {
    const r: Record<string, IndicadorUnidade> = {};
    if (!completa || !op.estado.unidades.length) return r;
    const emAlerta = new Set(completa.alertas.map(a => a.produtor));
    const peso = new Map<string, { neg: number; testado: number }>();
    for (const f of completa.filiais) {
      const u = casarUnidade(f.nome, op.estado.unidades);
      if (!u) continue;
      const i = r[u.id] ?? { cargas: 0, pctNegativa: 0, alertas: 0, volumeT: 0 };
      const p = peso.get(u.id) ?? { neg: 0, testado: 0 };
      i.cargas += f.totalCargas;
      i.volumeT += f.pesoTotalEntregue / 1000;
      i.alertas += f.subitems.filter(n => emAlerta.has(n)).length;
      p.neg += f.pesoNegativas;
      p.testado += f.pesoNegativas + f.pesoPositivas + f.pesoDeclaradas;
      i.pctNegativa = p.testado ? Math.round((p.neg / p.testado) * 100) : 0;
      r[u.id] = i;
      peso.set(u.id, p);
    }
    return r;
  }, [completa, op.estado.unidades]);

  const precisaDados = !aba.startsWith('op-') && aba !== 'mapas';
  const mostrarFiltros = analise && completa && ['geral', 'filial', 'produtor', 'auditoria'].includes(aba);

  return (
    <div className="app">
      <Lateral
        aba={aba}
        onAba={irPara}
        carregado={Boolean(analise)}
        contagens={{ filiais: analise?.filiais.length ?? 0, produtores: analise?.produtores.length ?? 0, alertas: analise?.alertas.length ?? 0 }}
        arquivo={sessao ? { nome: sessao.arquivo, cargas: sessao.cargas.length, importadoEm: sessao.importadoEm } : undefined}
        onNova={() => entrada.current?.click()}
      />
      <input ref={entrada} type="file" accept=".xlsx,.xls,.csv" className="so-leitor" tabIndex={-1}
        onChange={e => { const f = e.target.files?.[0]; if (f) enviar(f); e.target.value = ''; }} />

      <main className="principal">
        {mostrarFiltros && (
          <BarraFiltros filtros={filtros} onFiltros={setFiltros} filiais={completa.filiais} limites={limites}
            total={sessao!.cargas.length} filtradas={cargasFiltradas.length} />
        )}
        {carregando && sessao && <div className="faixa-aviso" role="status">Processando a nova planilha…</div>}
        {erro && sessao && <div className="faixa-aviso erro" role="alert">{erro} <button className="botao fantasma" onClick={() => setErro('')}><X size={14} /></button></div>}

        {precisaDados && !analise ? (
          (
            <section className="inicio">
              <span className="selo">Painel de segurança e qualidade</span>
              <h1>Análise integrada de cargas</h1>
              <p className="inicio-texto">
                Importe o relatório de acompanhamento de cargas para ver o desempenho de cada filial e produtor,
                encontrar testagens contraditórias e conferir o auditado contra o acumulado.
              </p>
              <Envio
                titulo="Importar planilha de cargas"
                subtitulo="Arraste o relatorio_acompanhamento_cargas.xlsx para cá ou clique para escolher"
                carregando={carregando}
                onArquivo={enviar}
              />
              {erro && <p className="aviso-erro" role="alert">{erro}</p>}
              <p className="inicio-nota">Proteção de dados: a planilha é lida só neste navegador, não é enviada a nenhum servidor e não fica gravada. Ao fechar ou recarregar a página, os dados dos produtores somem.</p>
            </section>
          )
        ) : (
          <>
            {aba === 'geral' && analise && (
              <VisaoGeral analise={analise} periodo={periodo} onAbrir={setAberta} onIr={irPara} />
            )}

            {(aba === 'filial' || aba === 'produtor') && analise && (
              <div className="pagina">
                <header className="pagina-cab">
                  <div>
                    <h1>{aba === 'filial' ? 'Filiais' : 'Produtores'}</h1>
                    <p>{periodo} · clique em uma linha para ver o extrato</p>
                  </div>
                </header>
                <div className="ferramentas">
                  <label className="busca">
                    <Search size={16} strokeWidth={1.75} aria-hidden="true" />
                    <input
                      value={busca}
                      onChange={e => { setBusca(e.target.value); setLimite(PAGINA_CARTOES); }}
                      placeholder={`Buscar por nome, placa, romaneio ou ${aba === 'produtor' ? 'CPF/CNPJ' : 'CNPJ'}…`}
                      aria-label="Buscar"
                    />
                    {busca && <button className="limpar" onClick={() => setBusca('')} aria-label="Limpar busca"><X size={14} /></button>}
                  </label>
                  <span className="fraco num">{num(lista.length)} {aba === 'filial' ? 'filiais' : 'produtores'}</span>
                  <div className="alternar" role="group" aria-label="Modo de exibição">
                    <button aria-pressed={modo === 'tabela'} onClick={() => setModo('tabela')}><Rows3 size={16} /> Tabela</button>
                    <button aria-pressed={modo === 'cartoes'} onClick={() => setModo('cartoes')}><LayoutGrid size={16} /> Cartões</button>
                  </div>
                </div>

                {lista.length === 0 ? (
                  <section className="cartao estado-vazio"><p className="fraco">Nenhum resultado{busca ? ` para “${busca}”` : ''}.</p></section>
                ) : modo === 'tabela' ? (
                  <section className="cartao sem-pad"><TabelaEntidades key={aba} lista={lista} onAbrir={setAberta} /></section>
                ) : (
                  <>
                    <div className="grade-cartoes">
                      {lista.slice(0, limite).map(e => (
                        <CartaoEntidade key={`${e.tipo}-${e.nome}`} e={e} onAbrir={() => setAberta(e)}
                          onSubitem={aba === 'filial' ? abrirProdutor : undefined} />
                      ))}
                    </div>
                    {lista.length > limite && (
                      <button className="botao secundario mais" onClick={() => setLimite(l => l + PAGINA_CARTOES)}>
                        Mostrar mais ({num(lista.length - limite)} restantes)
                      </button>
                    )}
                  </>
                )}
              </div>
            )}

            {aba === 'auditoria' && analise && (
              <div className="pagina">
                <header className="pagina-cab">
                  <div>
                    <h1>Divergências</h1>
                    <p>{periodo}</p>
                  </div>
                </header>
                <PainelAlertas alertas={analise.alertas} onProdutor={abrirProdutor} />
              </div>
            )}

            {/* mantido montado para não perder o resultado ao trocar de tela */}
            {sessao && completa && (
              <div className="pagina" hidden={aba !== 'comparativo'}>
                <header className="pagina-cab">
                  <div>
                    <h1>Comparativo</h1>
                    <p>Batimento romaneio a romaneio entre a auditoria e a planilha do acumulado.</p>
                  </div>
                </header>
                <PainelComparativo key={`${sessao.arquivo}-${sessao.importadoEm}`} filiais={completa.filiais} cargas={sessao.cargas} />
              </div>
            )}

            {aba === 'mapas' && <Mapas />}
            {aba === 'op-inicio' && <OpInicio op={op} onIr={irPara} />}
            {aba === 'op-unidades' && <OpUnidades op={op} filiais={filiaisCargas} indicadores={indicadores} />}
            {aba === 'op-equipe' && <OpEquipe op={op} />}
            {aba === 'op-escala' && <OpEscala op={op} onIr={irPara} />}
            {aba === 'op-rotas' && <OpRotas op={op} onIr={irPara} />}
          </>
        )}

        {sessao && precisaDados && (
          <footer className="rodape so-tela">
            <button className="link-acao" onClick={descartar}>Fechar planilha (os dados dos produtores não ficam gravados)</button>
          </footer>
        )}
      </main>

      {aberta && <Extrato key={`${aberta.tipo}-${aberta.nome}`} e={aberta} onFechar={fecharExtrato} onProdutor={abrirProdutor} />}
    </div>
  );
}
