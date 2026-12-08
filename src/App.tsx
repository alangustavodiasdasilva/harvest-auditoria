import { useCallback, useMemo, useState } from 'react';
import { ArrowLeftRight, Building2, Search, ShieldAlert, User, X } from 'lucide-react';
import type { Analise, Entidade } from './lib/tipos';
import { analisarLinhas, lerLinhas } from './lib/planilha';
import { num } from './lib/formato';
import { Marca } from './components/Marca';
import { Envio } from './components/Envio';
import { Resumo } from './components/Resumo';
import { somarTotais } from './lib/indicadores';
import { CartaoEntidade } from './components/CartaoEntidade';
import { PainelAlertas } from './components/PainelAlertas';
import { PainelComparativo } from './components/PainelComparativo';
import { Extrato } from './components/Extrato';

type Aba = 'filial' | 'produtor' | 'auditoria' | 'comparativo';
type Ordem = 'padrao' | 'volume' | 'positivas' | 'negativas' | 'declaradas' | 'auditado' | 'cargas';

const PAGINA = 48;

const ORDENS: Record<Exclude<Ordem, 'padrao'>, (a: Entidade, b: Entidade) => number> = {
  volume: (a, b) => b.pesoTotalEntregue - a.pesoTotalEntregue,
  positivas: (a, b) => b.testadasPositivas - a.testadasPositivas,
  negativas: (a, b) => b.testadasNegativas - a.testadasNegativas,
  declaradas: (a, b) => b.declaradas - a.declaradas,
  auditado: (a, b) => b.pesoAuditadoTotal - a.pesoAuditadoTotal,
  cargas: (a, b) => b.totalCargas - a.totalCargas,
};

function filtrar(lista: Entidade[], termo: string) {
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
  const [analise, setAnalise] = useState<Analise | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');

  const [aba, setAba] = useState<Aba>('filial');
  const [busca, setBusca] = useState('');
  const [ordem, setOrdem] = useState<Ordem>('padrao');
  const [limite, setLimite] = useState(PAGINA);
  const [aberta, setAberta] = useState<Entidade | null>(null);

  const enviar = async (f: File) => {
    setCarregando(true);
    setErro('');
    try {
      const linhas = await lerLinhas(f);
      const a = analisarLinhas(linhas, f.name);
      if (a.cargas.length === 0) throw new Error('Nenhuma carga encontrada na planilha.');
      setAnalise(a);
      irPara('filial');
    } catch (err) {
      console.error(err);
      setErro(err instanceof Error && err.message ? err.message : 'Ocorreu um erro ao processar o arquivo. Verifique se é a planilha correta.');
    } finally {
      setCarregando(false);
    }
  };

  const reiniciar = () => {
    setAnalise(null);
    setAberta(null);
    setErro('');
    irPara('filial');
    setOrdem('padrao');
  };

  function irPara(nova: Aba) {
    setAba(nova);
    setBusca('');
    setLimite(PAGINA);
  }

  const abrirProdutor = useCallback((nome: string) => {
    const p = analise?.produtores.find(x => x.nome === nome);
    if (p) { setAba('produtor'); setAberta(p); }
  }, [analise]);
  const fecharExtrato = useCallback(() => setAberta(null), []);

  const totais = useMemo(() => somarTotais(analise?.produtores ?? []), [analise]);

  const lista = useMemo(() => {
    if (!analise) return [];
    const base = aba === 'produtor' ? analise.produtores : analise.filiais;
    const f = filtrar(base, busca);
    return ordem === 'padrao' ? f : [...f].sort(ORDENS[ordem]);
  }, [analise, aba, busca, ordem]);

  return (
    <>
      <header className="topo">
        <Marca />
        <div className="topo-dir">
          <div className="vidro pilula" role="status">
            <span className={`ponto ${analise ? 'ativo' : carregando ? 'ocupado' : ''}`} />
            <span className="pilula-txt">
              {carregando ? 'Processando planilha…' : analise
                ? <><span className="truncar arquivo" title={analise.arquivo}>{analise.arquivo}</span> · <span className="num">{num(analise.cargas.length)}</span> cargas</>
                : 'Aguardando planilha'}
            </span>
          </div>
          {analise && <button className="vidro pilula botao" onClick={reiniciar}>Nova planilha</button>}
        </div>
      </header>

      <main className="conteudo">
        {!analise ? (
          <section className="inicio">
            <span className="hud">Painel de segurança e qualidade</span>
            <h2 className="titulo-grande">Análise integrada de cargas</h2>
            <p className="texto-situ">
              Cruza o relatório de acompanhamento de cargas para detectar quebras operacionais, testagens contraditórias e
              divergências entre o auditado e o acumulado. Tudo roda no seu navegador: a planilha não sai do computador.
            </p>
            <Envio
              titulo="Importar planilha de cargas"
              subtitulo="Arraste e solte o relatorio_acompanhamento_cargas.xlsx aqui, ou clique para escolher"
              carregando={carregando}
              onArquivo={enviar}
            />
            {erro && <p className="aviso-erro" role="alert">{erro}</p>}
            <ol className="etapas">
              <li><span className="hud">01</span><b>Visão por filial e produtor</b><span className="rot">Volume, testes e horário de pico de cada um.</span></li>
              <li><span className="hud">02</span><b>Divergências</b><span className="rot">Produtores com negativa misturada a positiva ou declarada.</span></li>
              <li><span className="hud">03</span><b>Comparativo</b><span className="rot">Batimento romaneio a romaneio com o acumulado.</span></li>
            </ol>
          </section>
        ) : (
          <>
            <nav className="vidro abas" aria-label="Seções">
              {([
                ['filial', Building2, 'Filiais', analise.filiais.length],
                ['produtor', User, 'Produtores', analise.produtores.length],
                ['auditoria', ShieldAlert, 'Divergências', analise.alertas.length],
                ['comparativo', ArrowLeftRight, 'Comparativo', null],
              ] as const).map(([id, Icone, rotulo, n]) => (
                <button key={id} className="aba" aria-pressed={aba === id} onClick={() => irPara(id)}>
                  <Icone size={16} strokeWidth={1.5} />
                  <span>{rotulo}</span>
                  {n !== null && <b className={`num ${id === 'auditoria' && n > 0 ? 'selo' : ''}`}>{num(n)}</b>}
                </button>
              ))}
            </nav>

            {(aba === 'filial' || aba === 'produtor') && (
              <div className="pilha">
                <Resumo t={totais} filiais={analise.filiais.length} produtores={analise.produtores.length} />

                <div className="ferramentas">
                  <div className="busca vidro">
                    <Search size={16} strokeWidth={1.5} aria-hidden="true" />
                    <input
                      value={busca}
                      onChange={e => { setBusca(e.target.value); setLimite(PAGINA); }}
                      placeholder={`Nome, placa, romaneio ou CPF/CNPJ de ${aba === 'produtor' ? 'produtor' : 'filial'}…`}
                      aria-label="Pesquisar"
                    />
                    {busca && <button className="limpar" onClick={() => setBusca('')} aria-label="Limpar busca"><X size={14} /></button>}
                  </div>
                  <select className="vidro seletor" value={ordem} onChange={e => setOrdem(e.target.value as Ordem)} aria-label="Ordenar">
                    <option value="padrao">Ordem original (volume)</option>
                    <option value="volume">Maior volume (kg)</option>
                    <option value="positivas">Mais cargas positivas</option>
                    <option value="negativas">Mais cargas negativas</option>
                    <option value="declaradas">Mais declaradas</option>
                    <option value="auditado">Maior volume auditado</option>
                    <option value="cargas">Mais lotações</option>
                  </select>
                  <span className="hud contador">{num(lista.length)} {aba === 'produtor' ? 'produtores' : 'filiais'}</span>
                </div>

                {lista.length === 0 ? (
                  <section className="vidro cartao estado-vazio"><p className="rot">Nenhum resultado para “{busca}” nesta visão.</p></section>
                ) : (
                  <div className="grade-cartoes">
                    {lista.slice(0, limite).map(e => (
                      <CartaoEntidade
                        key={`${e.tipo}-${e.nome}`}
                        e={e}
                        onAbrir={() => setAberta(e)}
                        onSubitem={aba === 'filial' ? abrirProdutor : undefined}
                      />
                    ))}
                  </div>
                )}
                {lista.length > limite && (
                  <button className="chave mais" onClick={() => setLimite(l => l + PAGINA)}>
                    Mostrar mais {num(Math.min(PAGINA, lista.length - limite))} de {num(lista.length - limite)} restantes
                  </button>
                )}
              </div>
            )}

            {aba === 'auditoria' && <PainelAlertas alertas={analise.alertas} onProdutor={abrirProdutor} />}

            {/* mantido montado para não perder o resultado ao trocar de aba */}
            <div hidden={aba !== 'comparativo'}>
              <PainelComparativo key={analise.arquivo} filiais={analise.filiais} cargas={analise.cargas} />
            </div>
          </>
        )}
      </main>

      <footer className="rodape hud">Harvest · auditoria de cargas · processamento local</footer>

      {aberta && <Extrato key={`${aberta.tipo}-${aberta.nome}`} e={aberta} onFechar={fecharExtrato} onProdutor={abrirProdutor} />}
    </>
  );
}
