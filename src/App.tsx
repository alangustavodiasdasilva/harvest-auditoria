import { useCallback, useMemo, useState, type DragEvent } from 'react';

import { UploadCloud, CheckCircle, AlertCircle, AlertTriangle, Truck, MapPin, Scale, User, FileSpreadsheet, X, Calendar, Clock, Building2, EyeOff, Eye, ShieldAlert, Hash, ArrowLeftRight, FileCode, HelpCircle, Search, Sparkles, Lock, RefreshCw, Download } from 'lucide-react';
import './App.css';
import { Composicao } from './Graficos';
import { Resumo } from './Resumo';
import { Agente } from './Agente';
import { Extrato } from './Extrato';
import { verificarCargas } from './lib/agente';
import { casa } from './lib/busca';
import type { Alerta, Carga, Entidade, ResultadoComparativo } from './lib/tipos';
import { analisarLinhas, compararAcumulado, lerLinhas, nomeSeguro, validarPlanilhaCargas } from './lib/planilha';
import { exportarAlertas, exportarCargasRel, exportarComparativo, exportarResumo, semCnpj } from './lib/relatorios';


// nomes usados no restante do arquivo
type CargaDetalhe = Carga;
type EntityData = Entidade;
type AlertaCritico = Alerta;

const ACEITOS = /\.(xlsx|xls)$/i;

function App() {
const [dataProdutores, setDataProdutores] = useState<EntityData[]>([]);
const [dataFiliais, setDataFiliais] = useState<EntityData[]>([]);
const [alertasCriticos, setAlertasCriticos] = useState<AlertaCritico[]>([]);

const [loading, setLoading] = useState(false);
const [error, setError] = useState('');
const [arrastando, setArrastando] = useState(false);
const [searchTerm, setSearchTerm] = useState('');
const [sortBy, setSortBy] = useState('padrao');

const [activeTab, setActiveTab] = useState<'produtor' | 'filial' | 'auditoria' | 'comparativo' | 'agente'>('filial');
const [arquivo, setArquivo] = useState('');
// Extratos abertos, um por cima do outro: abrir um produtor de dentro de uma filial
// não fecha a filial; ao voltar, ela reaparece no mesmo ponto e com o mesmo filtro.
const [pilha, setPilha] = useState<EntityData[]>([]);
const setSelectedEntity = (e: EntityData | null) => setPilha(e ? [e] : []);
const fecharExtrato = useCallback(() => setPilha([]), []);
const voltarExtrato = useCallback(() => setPilha(p => p.slice(0, -1)), []);
// Auditoria: busca, filial e ordem dos alertas
const [buscaAlerta, setBuscaAlerta] = useState('');
const [filialAlerta, setFilialAlerta] = useState('');
const [ordemAlerta, setOrdemAlerta] = useState<'recentes' | 'negativas' | 'peso' | 'nome'>('recentes');
// lista de cartões: mostra em blocos, para não travar com centenas de produtores
const [paginas, setPaginas] = useState({ chave: '', n: 1 });
const [erroComp, setErroComp] = useState('');
const [limiteComp, setLimiteComp] = useState(50);
const [limiteAlertas, setLimiteAlertas] = useState(20);
/** Achado do agente a abrir quando se chega na seção por um atalho. */
const [achadoFoco, setAchadoFoco] = useState<string | null>(null);
const abrirAgente = (id?: string) => { setAchadoFoco(id ?? null); setActiveTab('agente'); };

// Estados para o Comparativo
const [allCargas, setAllCargas] = useState<CargaDetalhe[]>([]);
const relatorio = useMemo(() => verificarCargas(allCargas, alertasCriticos), [allCargas, alertasCriticos]);
const [comparativoResult, setComparativoResult] = useState<ResultadoComparativo[]>([]);
const [selectedFilialForComp, setSelectedFilialForComp] = useState<string>('');
const [loadingComp, setLoadingComp] = useState(false);
const [compFilialSearch, setCompFilialSearch] = useState('');
const [searchTermResultsComp, setSearchTermResultsComp] = useState('');
const [filterStatusComp, setFilterStatusComp] = useState<'TUDO' | 'OK' | 'DIVERGENTE' | 'INCONSISTENTE' | 'RATEIO' | 'FORA'>('TUDO');

const formatNumber = (num: number) => {
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(num);
};

const renderFilialNameWithCnpj = (unidade: string) => {
  const parts = unidade.split(' (');
  const nome = parts[0].split(' ').slice(0, 3).join(' ');
  const cnpj = parts[1] ? parts[1].replace(')', '') : '';
  if (cnpj.length >= 5) {
    const suffix = cnpj.slice(-5);
    return <><MapPin size={14} /> <span>{nome}</span> <span className="cnpj-suffix">{suffix}</span></>;
  }
  return <><MapPin size={14} /> <span>{nome}</span></>;
};


/** Volta para a tela de importação limpando tudo (dados, alertas e comparativo). */
const reiniciar = () => {
  setDataProdutores([]); setDataFiliais([]); setAlertasCriticos([]); setAllCargas([]);
  setComparativoResult([]); setSelectedFilialForComp(''); setSelectedEntity(null);
  setSearchTerm(''); setSortBy('padrao'); setError('');
  setBuscaAlerta(''); setFilialAlerta(''); setOrdemAlerta('recentes');
  setErroComp(''); setFilterStatusComp('TUDO'); setSearchTermResultsComp(''); setLimiteComp(50); setLimiteAlertas(20); setAchadoFoco(null); setCompFilialSearch('');
};

const tituloAlerta = (a: AlertaCritico) =>
  `Alerta de Testagem Contraditória: ${a.produtor}${a.documentoFinal ? ` [CNPJ/CPF: ${a.documentoFinal}]` : ''}`;

const handleDownloadModel = () => {
  // BASE_URL acompanha o endereço em que o site estiver publicado
  const a = document.createElement('a');
  a.href = `${import.meta.env.BASE_URL}modelo_audit_final.xlsx`;
  a.download = 'modelo_audit_final.xlsx';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
};

/** Lê a planilha de cargas (tudo no navegador; nada é enviado nem gravado). */
const processarArquivo = async (file: File) => {
  setLoading(true);
  setError('');
  try {
    const linhas = await lerLinhas(file);
    const invalida = validarPlanilhaCargas(linhas);
    if (invalida) throw new Error(invalida);
    const analise = analisarLinhas(linhas, file.name);
    if (analise.cargas.length === 0) throw new Error('Nenhuma carga encontrada na planilha.');
    setDataProdutores(analise.produtores);
    setDataFiliais(analise.filiais);
    setAllCargas(analise.cargas);
    setAlertasCriticos(analise.alertas);
    setArquivo(file.name);
    setComparativoResult([]);
    setSelectedFilialForComp('');
    setActiveTab('filial');
  } catch (err) {
    console.error(err);
    setError(err instanceof Error && err.message ? err.message : 'Ocorreu um erro ao processar o arquivo. Verifique se é a planilha correta.');
  } finally {
    setLoading(false);
  }
};

const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (file) processarArquivo(file);
};

const handleDrop = (e: DragEvent<HTMLLabelElement>) => {
  e.preventDefault();
  if (loading) return;
  const file = e.dataTransfer.files?.[0];
  if (!file) return;
  if (!ACEITOS.test(file.name)) { setError('Solte um arquivo do Excel (.xlsx ou .xls).'); return; }
  processarArquivo(file);
};

const handleComparativoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file || !selectedFilialForComp) return;
  setLoadingComp(true);
  limparComparativo();
  try {
    const cargasFilial = selectedFilialForComp === 'TODAS' ? allCargas : allCargas.filter(c => c.unidade === selectedFilialForComp);
    if (cargasFilial.length === 0) throw new Error('Nenhuma carga encontrada para a filial selecionada.');
    const resultados = compararAcumulado(await lerLinhas(file), cargasFilial);
    if (!resultados.some(r => r.status !== 'AUDITADA FORA DO ACUMULADO')) throw new Error('Não reconheci nenhum romaneio na planilha de acumulado. Confira se ela tem a coluna de romaneio/número do documento.');
    setComparativoResult(resultados);
  } catch (err) {
    console.error(err);
    setErroComp(err instanceof Error && err.message ? err.message : 'Não consegui ler a planilha de acumulado. Confira se é um arquivo do Excel.');
  } finally {
    setLoadingComp(false);
  }
};

  const activeData = activeTab === 'produtor' ? [...dataProdutores] : [...dataFiliais];

  if (sortBy === 'volume') {
    activeData.sort((a, b) => b.pesoTotalEntregue - a.pesoTotalEntregue);
  } else if (sortBy === 'positivas') {
    activeData.sort((a, b) => b.testadasPositivas - a.testadasPositivas);
  } else if (sortBy === 'negativas') {
    activeData.sort((a, b) => b.testadasNegativas - a.testadasNegativas);
  } else if (sortBy === 'declaradas') {
    activeData.sort((a, b) => b.declaradas - a.declaradas);
  } else if (sortBy === 'auditado') {
    activeData.sort((a, b) => b.pesoAuditadoTotal - a.pesoAuditadoTotal);
  } else if (sortBy === 'cargas') {
    activeData.sort((a, b) => b.totalCargas - a.totalCargas);
  }

  const filteredData = activeData.filter(d =>
    casa(searchTerm, [d.nome, ...d.subitems, ...d.detalhesCargas.flatMap(c => [c.placa, c.documento])], [d.cnpj]));

  const globalTotais = dataProdutores.reduce((acc, curr) => ({
    cargas: acc.cargas + curr.totalCargas,
    peso: acc.peso + curr.pesoTotalEntregue,
    declaradas: acc.declaradas + curr.declaradas,
    positivas: acc.positivas + curr.testadasPositivas,
    negativas: acc.negativas + curr.testadasNegativas,
    participantes: acc.participantes + curr.participantes,
    outros: acc.outros + curr.outros,
    pesoAuditado: acc.pesoAuditado + curr.pesoAuditadoTotal,
  }), { cargas: 0, peso: 0, declaradas: 0, positivas: 0, negativas: 0, participantes: 0, outros: 0, pesoAuditado: 0 });

  const temDados = dataProdutores.length > 0 || dataFiliais.length > 0;

  const nomeDe = (e: EntityData) => (e.tipo === 'filial' ? semCnpj(e.nome) : e.nome);
  /** Quem tem carga negativa aparece primeiro nas etiquetas do cartão. */
  const ligadosEmOrdem = (e: EntityData) => {
    const neg = (o: EntityData) => o.detalhesCargas.some(c => c.classe === 'negativa' && e.detalhesCargas.includes(c)) ? 1 : 0;
    return [...e.ligados].sort((a, b) => neg(b) - neg(a));
  };

  const POR_PAGINA = 60;
  const chaveLista = `${activeTab}|${searchTerm}|${sortBy}`;
  const limite = (paginas.chave === chaveLista ? paginas.n : 1) * POR_PAGINA;
  const cartoesVisiveis = filteredData.slice(0, limite);

  const compVisiveis = comparativoResult
    .filter(r => {
      if (filterStatusComp === 'OK') return r.status === 'OK';
      if (filterStatusComp === 'DIVERGENTE') return r.status === 'DIVERGENTE' || r.status === 'DUPLICADO NO ACUMULADO';
      if (filterStatusComp === 'FORA') return r.status === 'AUDITADA FORA DO ACUMULADO';
      if (filterStatusComp === 'RATEIO') return r.status === 'POSSÍVEL RATEIO';
      if (filterStatusComp === 'INCONSISTENTE') return r.status.includes('NÃO ENCONTRADO');
      // "Analisados" são as linhas do acumulado; o que só existe na auditoria tem cartão próprio
      return r.status !== 'AUDITADA FORA DO ACUMULADO';
    })
    .filter(r => casa(searchTermResultsComp,
      [r.romaneio, r.original?.produtor, r.acumulado.produtor, r.original?.placa, r.acumulado.placa, r.original?.documento], [r.original?.cnpj]));
  /** Zera filtro, busca e paginação do comparativo (ao recomeçar, trocar de unidade ou enviar outro arquivo). */
  const limparComparativo = () => { setComparativoResult([]); setFilterStatusComp('TUDO'); setSearchTermResultsComp(''); setLimiteComp(50); setErroComp(''); };
  /** Faz um bloco clicável funcionar também pelo teclado. */
  const comoBotao = (acao: () => void) => ({
    role: 'button' as const, tabIndex: 0, onClick: acao,
    onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); acao(); } },
  });

  const pesoNeg = (a: AlertaCritico) => a.cargasEnvolvidas.reduce((s, c) => s + (c.classe === 'negativa' ? c.peso : 0), 0);
  const qtdNeg = (a: AlertaCritico) => a.cargasEnvolvidas.filter(c => c.classe === 'negativa').length;
  const filiaisComAlerta = [...new Set(alertasCriticos.flatMap(a => a.cargasEnvolvidas.map(c => c.unidade)))].sort();
  const alertasVisiveis = alertasCriticos
    .filter(a => !filialAlerta || a.cargasEnvolvidas.some(c => c.unidade === filialAlerta))
    .filter(a => casa(buscaAlerta, [a.produtor, ...a.cargasEnvolvidas.flatMap(c => [c.placa, c.documento, c.unidade])], a.cargasEnvolvidas.map(c => c.cnpj)))
    .sort((a, b) => ordemAlerta === 'negativas' ? qtdNeg(b) - qtdNeg(a)
      : ordemAlerta === 'peso' ? pesoNeg(b) - pesoNeg(a)
      : ordemAlerta === 'nome' ? a.produtor.localeCompare(b.produtor, 'pt-BR')
      : b.timestamp - a.timestamp);
  /** Abre o extrato do produtor ou da filial de uma carga, sem sair da tela atual. */
  const abrirProdutor = (carga: CargaDetalhe) => {
    const p = dataProdutores.find(x => x.detalhesCargas.includes(carga));
    if (p) setSelectedEntity(p);
  };
  const abrirFilial = (carga: CargaDetalhe) => {
    const f = dataFiliais.find(x => x.detalhesCargas.includes(carga));
    if (f) setSelectedEntity(f);
  };

  const renderMiniTable = (cargas: CargaDetalhe[]) => (
    <div className="table-wrapper" >
      <table className="loads-table inline-mini-table">
        <thead>
          <tr>
            <th>Data / Hora</th>
            <th>Responsável (Produtor)</th>
            <th>Filial</th>
            <th>Resultado Teste</th>
            <th>Acompanhamento</th>
            <th>Placa/Doc</th>
          </tr>
        </thead>
        <tbody>
          {cargas.map((carga, i) => (
            <tr key={i}>
              <td>
                <div className="datetime-cell">
                  <span className="d-date"><Calendar size={12} /> {carga.data}</span>
                  <span className="d-time"><Clock size={12} /> {carga.horario}</span>
                </div>
              </td>
              <td>
                <button className="link-celula" title={`Abrir o extrato de ${carga.produtor}`} onClick={() => abrirProdutor(carga)}>
                  <User size={14} /> <span>{carga.produtor}</span>
                </button>
              </td>
              <td>
                <button className="link-celula" title={`Abrir o extrato de ${carga.unidade}`} onClick={() => abrirFilial(carga)}>
                  {renderFilialNameWithCnpj(carga.unidade)}
                </button>
              </td>
              <td>
                <span className={`status-badge ${carga.resultadoTeste.toLowerCase().includes('positiva') ? 'bg-green' :
                  carga.resultadoTeste.toLowerCase().includes('negativa') ? 'bg-red' :
                    carga.resultadoTeste.toLowerCase().includes('declarada') ? 'bg-gray' : 'bg-blue'
                  }`}>
                  {carga.resultadoTeste}
                </span>
              </td>
              <td>
                {carga.naoAcompanhada ? (
                  <span className="acomp-red" title="NÃO ACOMPANHADA">
                    <EyeOff size={14} /> Não
                  </span>
                ) : (
                  <span className="acomp-green" title="Acompanhada">
                    <Eye size={14} /> Sim
                  </span>
                )}
              </td>
              <td>
                <div className="plate-cell">
                  <div className="doc-num">{carga.documento}</div>
                  <div className="plate-num">{carga.placa}</div>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );



  return (
    <div className="container">
      <header className={`header ${temDados ? 'compacto' : ''}`}>
        <div className="marca">
          <span className="marca-icone" aria-hidden="true">
            <svg viewBox="0 0 30 30" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M15 26V6M15 11l-5-4M15 11l5-4M15 16l-5-4M15 16l5-4M15 21l-5-4M15 21l5-4" /></svg>
          </span>
          <span className="marca-nome">Harvest<i>.</i></span>
        </div>
        {temDados ? (
          <div className="barra-arquivo">
            <span className="etiqueta arquivo" title={arquivo}><FileSpreadsheet size={14} /> <span>{arquivo}</span></span>
            <span className="etiqueta lgpd" title="A planilha é lida neste navegador. Nada é enviado nem salvo."><Lock size={13} /> <span>Dados só neste navegador</span></span>
            <button className="btn-outline" onClick={reiniciar}><RefreshCw size={15} /> <span>Subir outra</span></button>
          </div>
        ) : (
          <>
            <div className="gradient-badge">Painel de Segurança e Qualidade</div>
            <h1>Análise Integrada <em>de Cargas</em></h1>
            <p>Importe a planilha de acompanhamento e veja filiais, produtores, divergências de testagem e as falhas que o agente verificador encontrar.</p>
          </>
        )}
      </header>

      {(!dataProdutores.length && !dataFiliais.length) && (
        <div className="upload-section">
          <label className={`upload-box glass-panel ${arrastando ? 'arrastando' : ''}`}
            onDragOver={e => { e.preventDefault(); setArrastando(true); }} onDragLeave={() => setArrastando(false)}
            onDrop={e => { setArrastando(false); handleDrop(e); }}>
            <UploadCloud size={48} className="upload-icon" />
            <div className="upload-text">
              <span className="upload-title">{loading ? 'Gerando inteligência sobre as cargas...' : 'Importar Planilha de Cargas'}</span>
              <span className="upload-subtitle">Arraste e solte o relatorio_acompanhamento_cargas.xlsx aqui</span>
            </div>
            <input type="file" accept=".xlsx, .xls" onChange={handleFileUpload} disabled={loading} className="hidden-input" />
          </label>
          {error && <div className="error-msg"><AlertCircle size={20} /> {error}</div>}
          <ul className="inicio-pontos">
            <li><Lock size={16} /> <span><b>Privado</b>A planilha é lida neste navegador. Nada é enviado nem salvo.</span></li>
            <li><Sparkles size={16} /> <span><b>Agente verificador</b>Confere romaneios repetidos, pesos, placas, datas e documentos.</span></li>
            <li><ArrowLeftRight size={16} /> <span><b>Comparativo</b>Bate a auditoria com o acumulado, romaneio por romaneio.</span></li>
          </ul>
        </div>
      )}

      {(dataProdutores.length > 0 || dataFiliais.length > 0) && (
        <div className="dashboard">

          <nav className="tabs-container" aria-label="Seções">
            <button className={`tab-btn ${activeTab === 'filial' ? 'active' : ''}`} title="Visão Filiais" onClick={() => { setActiveTab('filial'); setSearchTerm(''); }}>
              <Building2 size={19} /> <span className="rot-longo">Visão Filiais</span><span className="rot-curto">Filiais</span>
            </button>
            <button className={`tab-btn ${activeTab === 'produtor' ? 'active' : ''}`} title="Visão Produtores" onClick={() => { setActiveTab('produtor'); setSearchTerm(''); }}>
              <User size={19} /> <span className="rot-longo">Visão Produtores</span><span className="rot-curto">Produtores</span>
            </button>
            <button className={`tab-btn crit-btn ${activeTab === 'auditoria' ? 'active-crt' : ''} ${alertasCriticos.length > 0 ? 'tem-aviso' : ''}`} title="Auditoria de Divergências" onClick={() => { setActiveTab('auditoria'); setSearchTerm(''); }}>
              <ShieldAlert size={19} className={alertasCriticos.length > 0 ? "pulse-icon" : ""} />
              <span className="rot-longo">Auditoria de Divergências</span><span className="rot-curto">Auditoria</span>
              {alertasCriticos.length > 0 && <span className="crit-badge">{alertasCriticos.length}</span>}
            </button>
            <button className={`tab-btn ${activeTab === 'comparativo' ? 'active' : ''}`} title="Comparativo Acumulado" onClick={() => { setActiveTab('comparativo'); setSearchTerm(''); }}>
              <ArrowLeftRight size={19} /> <span className="rot-longo">Comparativo Acumulado</span><span className="rot-curto">Comparativo</span>
            </button>
            <button className={`tab-btn ${activeTab === 'agente' ? 'active' : ''} ${relatorio.achados.length > 0 ? 'tem-aviso' : ''}`} title="Agente Verificador" onClick={() => { abrirAgente(); setSearchTerm(''); }}>
              <Sparkles size={19} /> <span className="rot-longo">Agente Verificador</span><span className="rot-curto">Agente</span>
              {relatorio.achados.length > 0 && <span className="crit-badge">{relatorio.achados.length}</span>}
            </button>
          </nav>

          {dataFiliais.length === 1 && dataFiliais[0].nome === 'UNIDADE DESCONHECIDA' && (
            <div className="error-msg aviso-planilha"><AlertTriangle size={20} /> Esta planilha não tem coluna de filial: todas as cargas ficaram em "UNIDADE DESCONHECIDA". Se você enviou o acumulado por engano, clique em "Subir outra" e envie a planilha de cargas.</div>
          )}

          {(activeTab === 'produtor' || activeTab === 'filial') && (
            <Resumo cargas={allCargas} filiais={dataFiliais} produtores={dataProdutores} relatorio={relatorio} onAbrirAgente={abrirAgente} />
          )}
          {activeTab === 'agente' && <Agente key={achadoFoco ?? ''} relatorio={relatorio} tabela={renderMiniTable} arquivo={arquivo} foco={achadoFoco} onAbrirAuditoria={() => setActiveTab('auditoria')} />}

          {activeTab !== 'agente' && <div className="dashboard-header glass-panel">
            {activeTab === 'auditoria' && (
              <div className="auditoria-header">
                <h2>Painel de Auditoria Investigativa</h2>
                <p>Aqui o algoritmo cruza quebras de rotina, rastreio de placas e furos de documentos em um espaço contínuo para apontar desvios operacionais ou divergências de testagem.</p>
                {alertasCriticos.length > 0 && (
                  <>
                    <div className="resumo-alertas">
                      <span className="etiqueta sev-critica">{alertasCriticos.length} {alertasCriticos.length === 1 ? 'produtor' : 'produtores'} com testagem contraditória</span>
                      <span className="etiqueta">{alertasCriticos.reduce((s, a) => s + qtdNeg(a), 0)} cargas negativas</span>
                      <span className="etiqueta">{formatNumber(alertasCriticos.reduce((s, a) => s + pesoNeg(a), 0))} kg em negativas</span>
                    </div>
                    <div className="toolbar">
                      <div className="search-bar">
                        <Search size={18} className="search-icon" />
                        <input type="text" placeholder="Buscar produtor, CPF/CNPJ, placa ou romaneio..." value={buscaAlerta} onChange={e => setBuscaAlerta(e.target.value)} />
                      </div>
                      <div className="filter-group">
                        {filiaisComAlerta.length > 1 && (
                          <select title="Filtrar por filial" className="filter-select" value={filialAlerta} onChange={e => setFilialAlerta(e.target.value)}>
                            <option value="">Todas as filiais</option>
                            {filiaisComAlerta.map(f => <option key={f} value={f}>{semCnpj(f)}</option>)}
                          </select>
                        )}
                        <select title="Ordenar alertas" className="filter-select" value={ordemAlerta} onChange={e => setOrdemAlerta(e.target.value as typeof ordemAlerta)}>
                          <option value="recentes">Mais recentes primeiro</option>
                          <option value="negativas">Mais cargas negativas</option>
                          <option value="peso">Maior peso em negativas</option>
                          <option value="nome">Nome do produtor (A–Z)</option>
                        </select>
                        <button className="btn-outline botao-baixar" title="Baixa os alertas que estão aparecendo"
                          onClick={() => exportarAlertas(alertasVisiveis, arquivo, `divergencias_${nomeSeguro(arquivo.replace(/\.xlsx?$/i, '')) || 'cargas'}.xlsx`)}>
                          <Download size={16} /> Baixar divergências
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {activeTab === 'comparativo' && (
              <div className="auditoria-header">
                <h2>Comparativo de Planilhas (Auditado vs Acumulado)</h2>
                <p>Batimento automático de cargas para identificação visual de erros entre visitas e consolidado.</p>
              </div>
            )}



            {(activeTab === 'produtor' || activeTab === 'filial') && (
              <>
                <div className="toolbar">
                  <div className="search-bar">
                    {activeTab === 'produtor' ? <User size={18} className="search-icon" /> : <Building2 size={18} className="search-icon" />}
                    <input
                      type="text"
                      placeholder={`Pesquisar Nome, Placa, Romaneio ou CPF/CNPJ de ${activeTab === 'produtor' ? 'produtor' : 'filial'}...`}
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                    />
                  </div>
                  <div className="filter-group">
                    <select title="Filtrar" className="filter-select" value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
                      <option value="padrao">Padrão Original (Sem Filtro)</option>
                      <option value="volume">Maior Volume (Kg)</option>
                      <option value="positivas">Mais Cargas Positivas</option>
                      <option value="negativas">Mais Cargas Negativas</option>
                      <option value="declaradas">Mais Declaradas (Cegas)</option>
                      <option value="auditado">Maior Volume Auditado</option>
                      <option value="cargas">Maior Lotações Totais</option>
                    </select>
                    <button className="btn-outline botao-baixar" title="Baixa o resumo do que está na tela, com linha de total"
                      onClick={() => exportarResumo(filteredData, activeTab === 'filial' ? 'filial' : 'produtor', arquivo, `resumo_${activeTab === 'filial' ? 'filiais' : 'produtores'}.xlsx`)}>
                      <Download size={16} /> Baixar resumo
                    </button>
                    {(searchTerm !== '' || sortBy !== 'padrao') && (
                      <button className="btn-outline clear-filter-btn" onClick={() => { setSearchTerm(''); setSortBy('padrao'); }}>
                        <X size={16} className="x-icon-clear" />
                        Limpar
                      </button>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>}

          {(activeTab === 'produtor' || activeTab === 'filial') && (
            <div className="cards-grid">
              {cartoesVisiveis.map((entity, idx) => {
                const hasAlert = entity.testadasNegativas > 0 && (entity.testadasPositivas > 0 || entity.declaradas > 0);
                const totalMapeadas = entity.testadasPositivas + entity.testadasNegativas + entity.declaradas;

                return (
                  <div
                    key={idx}
                    className={`card glass-panel clickable-card ${hasAlert && totalMapeadas > 0 && activeTab === 'produtor' ? 'card-alert-red' : ''}`}
                    role="button" tabIndex={0} aria-label={`Abrir o extrato de ${entity.nome}`}
                    onClick={() => setSelectedEntity(entity)}
                    onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); setSelectedEntity(entity); } }}
                  >
                    <div className="card-header">
                      <div className="produtor-info">
                        <div className="avatar">
                          {activeTab === 'produtor' ? <User size={20} /> : <Building2 size={20} />}
                        </div>
                        <h3 title={nomeDe(entity)}>
                          <span className="nome-ent">{nomeDe(entity)}</span>
                          <div className="cnpj-badge">{entity.cnpj ? <><Hash size={10} /> {entity.cnpj}</> : '\u00a0'}</div>
                        </h3>
                        {entity.testadasNegativas > 0 && <span className={`etiqueta estado ${hasAlert && activeTab === 'produtor' ? 'sev-critica' : 'sev-media'}`}>{entity.testadasNegativas} neg.</span>}
                      </div>
                      <div className="unidades-tags">
                        {ligadosEmOrdem(entity).slice(0, 2).map((outro, i) => (
                          <button key={i} className="tag-unidade clickable-link" title={`Abrir o extrato de ${nomeDe(outro)}`}
                            onClick={e => { e.stopPropagation(); setSelectedEntity(outro); }}>
                            {outro.tipo === 'filial' ? <MapPin size={12} /> : <User size={12} />}
                            {nomeDe(outro)}
                          </button>
                        ))}
                        {entity.ligados.length > 2 && (
                          <span className="tag-unidade tag-more" title={`Mais ${entity.ligados.length - 2}: abra o extrato para ver todos`}>+{entity.ligados.length - 2}</span>
                        )}
                      </div>
                    </div>

                    <div className="card-body">
                      <div className="volume-display">
                        <div className="vol-item">
                          <span className="vol-label">Cargas (Qtd)</span>
                          <span className="vol-val">{formatNumber(entity.totalCargas)}</span>
                        </div>
                        <div className="vol-divider"></div>
                        <div className="vol-item">
                          <span className="vol-label">Peso Entregue</span>
                          <span className="vol-val highlight">{formatNumber(entity.pesoTotalEntregue)} <small>kg</small></span>
                        </div>
                        <div className="vol-divider"></div>
                        <div className="vol-item">
                          <span className="vol-label">Peso Auditado</span>
                          <span className="vol-val text-cyan">{formatNumber(entity.pesoAuditadoTotal)} <small>kg</small></span>
                        </div>
                        <div className="vol-divider"></div>
                        <div className="vol-item">
                          <span className="vol-label">Diferença</span>
                          {entity.pesoAuditadoTotal > 0 && Math.abs(entity.pesoTotalEntregue - entity.pesoAuditadoTotal) > 1 ? (
                            <span className={`vol-val ${entity.pesoTotalEntregue > entity.pesoAuditadoTotal ? 'text-red' : 'text-green'}`}>
                              {formatNumber(entity.pesoTotalEntregue - entity.pesoAuditadoTotal)} <small>kg</small>
                            </span>
                          ) : <span className="vol-val vol-nulo">—</span>}
                        </div>
                      </div>

                      <div className={`pico-alert ${entity.horarioPico === 'N/D' ? 'sem-pico' : ''}`}>
                        <Clock size={16} className="text-orange" />
                        <strong>Horário de Pico:</strong> {entity.horarioPico === 'N/D' ? 'sem horário' : entity.horarioPico}
                      </div>

                      <Composicao fatias={[
                        { rotulo: 'Positivas', valor: entity.pesoPositivas, cor: 'var(--lima)' },
                        { rotulo: 'Declaradas', valor: entity.pesoDeclaradas, cor: 'rgba(var(--texto-rgb), 0.7)' },
                        { rotulo: 'Negativas', valor: entity.pesoNegativas, cor: 'var(--perigo)' },
                      ]} />

                      <div className="results-breakdown dynamic-grid">
                        <div className="result-pill gray">
                          <span className="r-label">Declarada</span>
                          <span className="r-val flex-column-center">
                            <b>{formatNumber(entity.pesoDeclaradas)}</b>
                            <small className="peso-small">kg · {entity.declaradas} un</small>
                          </span>
                        </div>
                        {(entity.participantes > 0 || globalTotais.participantes > 0) && (
                          <div className="result-pill blue">
                            <span className="r-label">Particip.</span>
                            <span className="r-val flex-column-center"><b>{entity.participantes}</b><small className="peso-small">cargas</small></span>
                          </div>
                        )}
                        <div className="result-pill red">
                          <span className="r-label">Negativas</span>
                          <span className="r-val flex-column-center">
                            <b>{formatNumber(entity.pesoNegativas)}</b>
                            <small className="peso-small">kg · {entity.testadasNegativas} un</small>
                          </span>
                        </div>
                        <div className="result-pill green">
                          <span className="r-label">Positivas</span>
                          <span className="r-val flex-column-center">
                            <b>{formatNumber(entity.pesoPositivas)}</b>
                            <small className="peso-small">kg · {entity.testadasPositivas} un</small>
                          </span>
                        </div>
                      </div>

                      {entity.outros > 0 && (
                        <div className="result-extras">
                          <span className="extra-label">Outros Sem Teste/Nulo:</span>
                          <span className="extra-val">{entity.outros}</span>
                        </div>
                      )}
                      <button className="view-details-btn">
                        Ver Extrato de Cargas
                      </button>
                    </div>
                  </div>
                );
              })}

              {filteredData.length > limite && (
                <button className="ver-tudo mostrar-mais" onClick={() => setPaginas({ chave: chaveLista, n: limite / POR_PAGINA + 1 })}>
                  Mostrar mais {Math.min(POR_PAGINA, filteredData.length - limite)} (faltam {filteredData.length - limite} de {filteredData.length})
                </button>
              )}

              {filteredData.length === 0 && (
                <div className="empty-search">Nenhum dado encontrado para a sua busca nesta visão.</div>
              )}
            </div>
          )}



          {activeTab === 'auditoria' && (
            <div className="auditoria-panel">
              {alertasCriticos.length === 0 ? (
                <div className="alertas-empty">
                  <ShieldAlert size={48} className="text-green" />
                  <h2>Nenhuma anomalia detectada</h2>
                  <p>Todas as placas e cadernetas de documento conferidas pelo sistema estão dentro dos padrões normais. Nada cruzou como divergência crítica até agora.</p>
                </div>
              ) : (
                <div className="alertas-list">
                  {alertasVisiveis.length === 0 && (
                    <div className="empty-search">Nenhum alerta com esse filtro. <button className="btn-text" onClick={() => { setBuscaAlerta(''); setFilialAlerta(''); }}>Limpar filtros</button></div>
                  )}
                  {alertasVisiveis.slice(0, limiteAlertas).map((alerta, j) => (
                    <div key={j} className={`alerta-box glass-panel ${alerta.nivel === 'CRITICO' ? 'alerta-red' : 'alerta-orange'}`}>
                      <div className="al-header">
                        {alerta.nivel === 'CRITICO' ? <ShieldAlert size={28} className="al-icon-red" /> : <AlertTriangle size={28} className="al-icon-orange" />}
                        <h3>{tituloAlerta(alerta)}</h3>
                        {alerta.cargasEnvolvidas[0] && (
                          <button className="btn-outline botao-baixar" onClick={() => abrirProdutor(alerta.cargasEnvolvidas[0])}>
                            <User size={16} /> <span>Abrir produtor</span>
                          </button>
                        )}
                        <button className="botao-seta" title="Baixar as cargas deste alerta (.xlsx)" aria-label="Baixar as cargas deste alerta"
                          onClick={() => exportarCargasRel(alerta.cargasEnvolvidas, arquivo, `alerta_${nomeSeguro(alerta.produtor)}.xlsx`, 'Cargas do alerta')}>
                          <Download size={17} />
                        </button>
                      </div>
                      <div className="al-body">
                        <p>{alerta.descricao}</p>
                        {alerta.cargasEnvolvidas && alerta.cargasEnvolvidas.length > 0 && renderMiniTable(alerta.cargasEnvolvidas)}
                      </div>
                    </div>
                  ))}
                  {alertasVisiveis.length > limiteAlertas && (
                    <button className="ver-tudo mostrar-mais" onClick={() => setLimiteAlertas(limiteAlertas + 20)}>
                      Mostrar mais 20 (faltam {alertasVisiveis.length - limiteAlertas} de {alertasVisiveis.length})
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === 'comparativo' && (
            <div className="comparativo-panel glass-panel">
              <div className="comp-top-bar">
                <div className="comp-title-area">
                  <div className="flex-between align-start">
                    <div>
                      <h3>Conferência Cruzada de Romaneios</h3>
                      <p>Realize o batimento automático entre os dados da sua inspeção e o consolidado corporativo.</p>
                    </div>
                    <button
                      onClick={handleDownloadModel}
                      className="btn-download-model"
                      
                    >
                      <FileSpreadsheet size={16} /> Baixar Modelo Corporativo (.xlsx)
                    </button>
                  </div>
                </div>

                <div className="comp-controls">
                  <div className="control-item">
                    <label>1. Unidade de Referência</label>
                    <div className="search-select-container">
                      <div className="search-pill">
                        <Search size={14} className="text-gray" />
                        <input
                          type="text"
                          className="search-input-clean"
                          placeholder="Pesquisar unidade..."
                          value={compFilialSearch}
                          onChange={(e) => setCompFilialSearch(e.target.value)}
                        />
                      </div>
                      <select
                        className="filter-select select-integrated"
                        value={selectedFilialForComp}
                        title="Selecione a unidade para comparação"
                        onChange={(e) => { setSelectedFilialForComp(e.target.value); limparComparativo(); }}
                      >
                        <option value="">{compFilialSearch ? '--- Escolha entre os resultados da busca ---' : 'Selecione a unidade...'}</option>
                        <option value="TODAS">⭐ TODAS AS UNIDADES (AUDITORIA GLOBAL)</option>
                        {dataFiliais
                          .filter(f => f.nome === selectedFilialForComp || casa(compFilialSearch, [f.nome], [f.cnpj]))
                          .map((f, i) => (
                            <option key={i} value={f.nome}>{f.nome}</option>
                          ))}
                      </select>
                    </div>
                  </div>

                  <div className="control-item">
                    <label>2. Próxima Etapa</label>
                    <label className={`upload-mini ${!selectedFilialForComp ? 'disabled-upload' : ''}`}>
                      <UploadCloud size={20} />
                      {loadingComp ? 'Processando dados...' : 'Carregar Planilha Acumulado'}
                      <input
                        type="file"
                        accept=".xlsx, .xls"
                        onChange={handleComparativoUpload}
                        disabled={!selectedFilialForComp || loadingComp}
                        style={{ display: 'none' }}
                      />
                    </label>
                  </div>
                </div>
              </div>

              {comparativoResult.length > 0 && (
                <>
                  <div className="comp-summary-cards">
                    <div className={`c-stat-card blue clickable ${filterStatusComp === 'TUDO' ? 'active-filter' : ''}`} aria-pressed={filterStatusComp === 'TUDO'} {...comoBotao(() => { setFilterStatusComp('TUDO'); setLimiteComp(50); })}>
                      <div className="cs-icon blue"><Hash size={20} /></div>
                      <div className="cs-info">
                        <span className="cs-label">Analisados</span>
                        <span className="cs-val">{comparativoResult.filter(r => r.status !== 'AUDITADA FORA DO ACUMULADO').length}</span>
                      </div>
                    </div>
                    <div className={`c-stat-card green clickable ${filterStatusComp === 'OK' ? 'active-filter' : ''}`} aria-pressed={filterStatusComp === 'OK'} {...comoBotao(() => { setFilterStatusComp('OK'); setLimiteComp(50); })}>
                      <div className="cs-icon green"><CheckCircle size={20} /></div>
                      <div className="cs-info">
                        <span className="cs-label">Conformes</span>
                        <span className="cs-val">{comparativoResult.filter(r => r.status === 'OK').length}</span>
                      </div>
                    </div>
                    <div className={`c-stat-card red clickable ${filterStatusComp === 'DIVERGENTE' ? 'active-filter' : ''}`} aria-pressed={filterStatusComp === 'DIVERGENTE'} {...comoBotao(() => { setFilterStatusComp('DIVERGENTE'); setLimiteComp(50); })}>
                      <div className="cs-icon red"><AlertCircle size={20} /></div>
                      <div className="cs-info">
                        <span className="cs-label">Divergentes</span>
                        <span className="cs-val">{comparativoResult.filter(r => r.status === 'DIVERGENTE' || r.status === 'DUPLICADO NO ACUMULADO').length}</span>
                      </div>
                    </div>
                    <div className={`c-stat-card yellow clickable ${filterStatusComp === 'RATEIO' ? 'active-filter' : ''}`} aria-pressed={filterStatusComp === 'RATEIO'} {...comoBotao(() => { setFilterStatusComp('RATEIO'); setLimiteComp(50); })}>
                      <div className="cs-icon yellow"><Scale size={20} /></div>
                      <div className="cs-info">
                        <span className="cs-label">Possíveis Rateios</span>
                        <span className="cs-val">{comparativoResult.filter(r => r.status === 'POSSÍVEL RATEIO').length}</span>
                      </div>
                    </div>
                    <div className={`c-stat-card orange clickable ${filterStatusComp === 'INCONSISTENTE' ? 'active-filter' : ''}`} aria-pressed={filterStatusComp === 'INCONSISTENTE'} {...comoBotao(() => { setFilterStatusComp('INCONSISTENTE'); setLimiteComp(50); })}>
                      <div className="cs-icon orange"><HelpCircle size={20} /></div>
                      <div className="cs-info">
                        <span className="cs-label">Só no acumulado</span>
                        <span className="cs-val">{comparativoResult.filter(r => r.status.includes('NÃO ENCONTRADO')).length}</span>
                      </div>
                    </div>
                    <div className={`c-stat-card orange clickable ${filterStatusComp === 'FORA' ? 'active-filter' : ''}`} aria-pressed={filterStatusComp === 'FORA'} {...comoBotao(() => { setFilterStatusComp('FORA'); setLimiteComp(50); })} title="Cargas vistas na auditoria que não aparecem no acumulado">
                      <div className="cs-icon orange"><EyeOff size={20} /></div>
                      <div className="cs-info">
                        <span className="cs-label">Só na auditoria</span>
                        <span className="cs-val">{comparativoResult.filter(r => r.status === 'AUDITADA FORA DO ACUMULADO').length}</span>
                      </div>
                    </div>
                  </div>

                  <div className="comp-table-container">
                    <div className="results-header-with-search">
                      <div className="results-title">
                        <h3>Resultados da Auditoria</h3>
                        <button className="btn-text" onClick={limparComparativo}>Recomeçar</button>
                        <button className="btn-outline botao-baixar" onClick={() => exportarComparativo(comparativoResult, arquivo, 'comparativo_auditado_x_acumulado.xlsx')}>
                          <Download size={16} /> Baixar resultado
                        </button>
                      </div>

                      <div className="table-search-box">
                        <input
                          type="text"
                          placeholder="🔍 Filtrar por Produtor, CPF, Placa ou Romaneio..."
                          value={searchTermResultsComp}
                          onChange={(e) => setSearchTermResultsComp(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="table-wrapper">
                      <table className="loads-table comp-table">
                        <thead>
                          <tr>
                            <th style={{ width: '120px' }}>Documento</th>
                            <th style={{ width: '150px' }}>Status de Conferência</th>
                            <th>Confronto de Dados (Auditado vs Acumulado)</th>
                            <th style={{ width: '200px' }}>Divergências</th>
                          </tr>
                        </thead>
                        <tbody>
                          {compVisiveis.slice(0, limiteComp)
                            .map((res, i) => (
                              <tr key={i} className={res.status === 'OK' || (res.status === 'POSSÍVEL RATEIO' && res.observacao?.startsWith('Rateio confere')) ? '' : 'divergence-row'}>
                                <td><strong>#{res.romaneio}</strong></td>
                                <td>
                                  <span className={`status-badge ${res.status === 'OK' ? 'bg-green' : res.status === 'POSSÍVEL RATEIO' ? 'bg-yellow' : res.status === 'DIVERGENTE' || res.status === 'DUPLICADO NO ACUMULADO' ? 'bg-red' : res.status === 'AUDITADA FORA DO ACUMULADO' ? 'bg-blue' : 'bg-gray'}`}>
                                    {res.status}
                                  </span>
                                </td>
                                <td>
                                  <div className="comp-diff-grid">
                                    {/* ORIGEM */}
                                    <div className="comp-side-group">
                                      {[
                                        { label: 'Romaneio', val: res.original?.documento || 'Ausente', icon: Hash },
                                        { label: 'Produtor', val: res.original?.produtor || 'Ausente', div: res.divergencias?.produtor, icon: User },
                                        { label: 'Placa', val: res.original?.placa || 'Ausente', div: res.divergencias?.placa, icon: Truck },
                                        { label: 'Peso', val: res.original ? `${formatNumber(res.original.peso)} kg` : '0', div: res.divergencias?.peso, icon: Scale },
                                        { label: 'Teste', val: res.original?.teste || 'Ausente', div: res.divergencias?.teste, icon: FileCode }
                                      ].map((f, idx) => (
                                        <div key={idx} className={`comp-side ${f.div ? 'divergent-field' : ''}`}>
                                          <span className="side-label">{f.label} (Auditado)</span>
                                          {f.label === 'Produtor' && res.carga ? (
                                            <button className="side-data link-celula" title={`Abrir o extrato de ${f.val}`} onClick={() => abrirProdutor(res.carga!)}><f.icon size={14} /> <span>{f.val}</span></button>
                                          ) : <div className="side-data"><f.icon size={14} /> {f.val}</div>}
                                        </div>
                                      ))}
                                    </div>

                                    <ArrowLeftRight size={24} className="comp-arrow-sep" />

                                    {/* ACUMULADO */}
                                    <div className="comp-side-group">
                                      {[
                                        { label: 'Romaneio', val: res.acumulado.documento || 'Ausente', icon: Hash },
                                        { label: 'Produtor', val: res.acumulado.produtor || 'Ausente', div: res.divergencias?.produtor, icon: User },
                                        { label: 'Placa', val: res.acumulado.placa || 'Ausente', div: res.divergencias?.placa, icon: Truck },
                                        { label: 'Peso', val: res.status === 'AUDITADA FORA DO ACUMULADO' ? 'Ausente' : `${formatNumber(res.acumulado.peso)} kg`, div: res.divergencias?.peso, icon: Scale },
                                        { label: 'Teste', val: res.acumulado.teste || (res.status === 'AUDITADA FORA DO ACUMULADO' ? 'Ausente' : 'Não Inf.'), div: res.divergencias?.teste, icon: FileCode }
                                      ].map((f, idx) => (
                                        <div key={idx} className={`comp-side ${f.div ? 'divergent-field' : ''}`}>
                                          <span className="side-label">{f.label} (Acumulado)</span>
                                          <div className={`side-data ${f.div ? 'text-red font-bold' : ''}`}><f.icon size={14} /> {f.val}</div>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                </td>
                                <td>
                                  <div className="div-summary">
                                    {res.status === 'OK' ? (
                                      <span className="text-green flex-center gap-2"><CheckCircle size={16} /> Conformidade Total</span>
                                    ) : (
                                      <>
                                        {res.divergencias?.produtor && <span className="div-chip"><User size={12} /> Nome Produtor</span>}
                                        {res.divergencias?.placa && <span className="div-chip"><Truck size={12} /> Placa Veículo</span>}
                                        {res.divergencias?.peso && <span className="div-chip"><Scale size={12} /> Diferença Peso</span>}
                                        {res.divergencias?.teste && <span className="div-chip"><FileCode size={12} /> Resultado Teste</span>}
                                        {res.status === 'NÃO ENCONTRADO NA AUDITORIA' && <span className="div-chip"><AlertTriangle size={12} /> Só no acumulado</span>}
                                        {res.status === 'AUDITADA FORA DO ACUMULADO' && <span className="div-chip"><EyeOff size={12} /> Só na auditoria</span>}
                                        {res.status === 'DUPLICADO NO ACUMULADO' && <span className="div-chip"><AlertTriangle size={12} /> Linha duplicada</span>}
                                      </>
                                    )}
                                    {res.observacao && <small className="comp-obs">{res.observacao}</small>}
                                  </div>
                                </td>
                              </tr>
                            ))}
                          {compVisiveis.length === 0 && (
                            <tr><td colSpan={4} className="tabela-vazia">Nenhum resultado com esse filtro. <button className="btn-text" onClick={() => { setFilterStatusComp('TUDO'); setSearchTermResultsComp(''); }}>Limpar filtros</button></td></tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                    {compVisiveis.length > limiteComp && (
                      <button className="ver-tudo mostrar-mais" onClick={() => setLimiteComp(limiteComp + 100)}>
                        Mostrar mais 100 (faltam {compVisiveis.length - limiteComp} de {compVisiveis.length})
                      </button>
                    )}
                  </div>
                </>
              )}

              {erroComp && <div className="error-msg erro-comp"><AlertCircle size={20} /> {erroComp}</div>}

              {comparativoResult.length === 0 && !loadingComp && !erroComp && (
                <div className="comp-empty">
                  <div className="empty-icon-wrapper">
                    <ArrowLeftRight size={64} className="text-blue opacity-20" />
                  </div>
                  <p>Aguardando seleção de unidade e carga de arquivo de acumulado para processar batimento de romaneios.</p>
                </div>
              )}
            </div>
          )}

        </div>
      )}

      {pilha.map((ent, nivel) => (
        <Extrato key={nivel} entidade={ent} arquivo={arquivo} ativo={nivel === pilha.length - 1}
          anterior={nivel > 0 ? nomeDe(pilha[nivel - 1]) : null}
          onFechar={fecharExtrato} onVoltar={voltarExtrato}
          onAbrirOutro={carga => {
            const lista = ent.tipo === 'filial' ? dataProdutores : dataFiliais;
            const outro = lista.find(x => x.detalhesCargas.includes(carga));
            // se já está aberto embaixo, volta para ele em vez de empilhar de novo
            if (outro) setPilha(p => { const i = p.indexOf(outro); return i >= 0 ? p.slice(0, i + 1) : [...p, outro]; });
          }} />
      ))}

    </div>
  );
}

export default App;
