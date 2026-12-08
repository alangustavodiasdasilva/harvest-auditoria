import { useState } from 'react';
import { AlertTriangle, ArrowRight, CalendarRange, CheckCircle2, Circle, Download, MapPinned, Pencil, Route, Trash2, Upload, Users } from 'lucide-react';
import type { Operacao } from '../../hooks/useOperacao';
import type { Aba } from '../Lateral';
import { ESTADO_INICIAL, type EstadoOperacao } from '../../lib/operacao/estado';
import { apagarDistrito, renomearDistrito, situacaoDistrito } from '../../lib/operacao/pendentes';
import { SeletorDistrito } from './SeletorDistrito';

type Estado = 'feito' | 'atencao' | 'pendente';

function Passo({ n, titulo, estado, resumo, faltas, acao, onAbrir, Icone }: {
  n: number; titulo: string; estado: Estado; resumo: string; faltas?: string[]; acao: string; onAbrir: () => void; Icone: typeof Users;
}) {
  return (
    <li className={`passo-op ${estado}`}>
      <span className="passo-num" aria-hidden="true">{estado === 'feito' ? <CheckCircle2 size={22} /> : estado === 'atencao' ? <AlertTriangle size={20} /> : <Circle size={22} />}</span>
      <div className="passo-corpo">
        <span className="passo-rot">Passo {n}</span>
        <h2><Icone size={17} strokeWidth={1.75} /> {titulo}</h2>
        <p>{resumo}</p>
        {faltas && faltas.length > 0 && (
          <ul className="passo-faltas">{faltas.map(f => <li key={f}>{f}</li>)}</ul>
        )}
      </div>
      <button className={`botao ${estado === 'feito' ? 'secundario' : 'primario'}`} onClick={onAbrir}>{acao} <ArrowRight size={15} /></button>
    </li>
  );
}

const lista = (nomes: string[], max = 4) => (nomes.length <= max ? nomes.join(', ') : `${nomes.slice(0, max).join(', ')} e mais ${nomes.length - max}`);

/** Início da operação: o que fazer, em que ordem, e o que ainda falta no distrito. */
export function OpInicio({ op, onIr }: { op: Operacao; onIr: (a: Aba) => void }) {
  const { estado, atualizar, distrito, distritos } = op;
  const [renomeando, setRenomeando] = useState<string | null>(null);
  const [aviso, setAviso] = useState('');
  const s = situacaoDistrito(estado, distrito);

  const exportar = () => {
    const blob = new Blob([JSON.stringify(estado, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `harvest_operacao_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const importar = async (f: File) => {
    try {
      const dados = JSON.parse(await f.text()) as Partial<EstadoOperacao>;
      if (dados.versao !== 1 || !Array.isArray(dados.unidades) || !Array.isArray(dados.auditores)) throw new Error('formato');
      if ((estado.unidades.length || estado.auditores.length) && !confirm('Isso substitui todos os dados da operação deste navegador pelos do arquivo. Continuar?')) return;
      atualizar(() => ({ ...ESTADO_INICIAL, ...dados } as EstadoOperacao));
      setAviso(`Dados carregados: ${dados.unidades.length} unidades e ${dados.auditores.length} pessoas.`);
    } catch {
      setAviso('Este arquivo não é uma cópia dos dados da operação (use o arquivo .json gerado por “Salvar cópia”).');
    }
  };

  const unidadesEstado: Estado = s.unidades === 0 ? 'pendente' : s.unidadesSemLocal.length ? 'atencao' : 'feito';
  const equipeEstado: Estado = s.pessoas === 0 ? 'pendente' : (s.pessoasSemCidade.length || s.motoristas === 0 || s.caronas > s.lugares) ? 'atencao' : 'feito';
  const escalaEstado: Estado = s.turnos === 0 ? 'pendente' : 'feito';
  const bloqueiosRota = [...s.escaladosSemCidade.map(n => `${n}: sem cidade no mapa`), ...s.unidadesEscalaSemLocal.map(n => `${n}: sem localização`)];
  const rotasEstado: Estado = s.turnos === 0 ? 'pendente' : bloqueiosRota.length ? 'atencao' : 'feito';

  return (
    <div className="pagina">
      <header className="pagina-cab">
        <div>
          <h1>Operação</h1>
          <p>Unidades, equipe, escala e rotas de carona, sempre por distrito. Siga os passos na ordem; cada um mostra o que ainda falta.</p>
        </div>
      </header>
      <SeletorDistrito op={op} />
      {aviso && <div className="faixa-aviso" role="status"><div>{aviso}</div><button className="botao fantasma" onClick={() => setAviso('')} aria-label="Fechar aviso">×</button></div>}

      {!distrito ? (
        <section className="cartao passo-a-passo">
          <h2>Comece criando um distrito</h2>
          <p className="texto-situ">Tudo na operação é separado por distrito (por exemplo, Lagoa Vermelha ou Nova Prata). Clique em <b>Criar o primeiro distrito</b> acima. Se você importar a planilha da equipe, o mapa (KML) ou a planilha de unidades, os distritos que estiverem nos arquivos também são criados sozinhos.</p>
        </section>
      ) : (
        <>
          <ol className="passos-op">
            <Passo n={1} Icone={MapPinned} titulo="Unidades no mapa" estado={unidadesEstado} acao={s.unidades ? 'Ver unidades' : 'Cadastrar unidades'} onAbrir={() => onIr('op-unidades')}
              resumo={s.unidades === 0 ? 'Nenhuma unidade neste distrito. Importe o mapa (KML), a planilha de unidades ou adicione à mão.' : `${s.unidades} unidade(s) em ${distrito}.`}
              faltas={s.unidadesSemLocal.length ? [`Sem localização no mapa: ${lista(s.unidadesSemLocal)}`] : undefined} />
            <Passo n={2} Icone={Users} titulo="Equipe" estado={equipeEstado} acao={s.pessoas ? 'Ver equipe' : 'Cadastrar equipe'} onAbrir={() => onIr('op-equipe')}
              resumo={s.pessoas === 0 ? 'Ninguém neste distrito. Baixe a planilha modelo, preencha e importe, ou adicione à mão.' : `${s.pessoas} pessoa(s) ativa(s): ${s.motoristas} motorista(s) com ${s.lugares} lugar(es) e ${s.caronas} carona(s).`}
              faltas={[
                ...(s.pessoas > 0 && s.motoristas === 0 ? ['Nenhum motorista: sem motorista não há rota de carona.'] : []),
                ...(s.caronas > s.lugares && s.motoristas > 0 ? [`Faltam ${s.caronas - s.lugares} lugar(es) nos carros para levar todos os caronas.`] : []),
                ...(s.pessoasSemCidade.length ? [`Sem cidade localizada: ${lista(s.pessoasSemCidade)}`] : []),
              ]} />
            <Passo n={3} Icone={CalendarRange} titulo="Escala da semana" estado={escalaEstado} acao={s.turnos ? 'Ver escala' : 'Montar escala'} onAbrir={() => onIr('op-escala')}
              resumo={s.turnos === 0 ? 'Sem escala. Importe a planilha de rotas, ou informe as horas de cada módulo em “Configurar e gerar”.' : `${s.turnos} turno(s) para ${s.pessoasEscaladas} pessoa(s).`}
              faltas={s.turnos === 0 && (s.unidades === 0 || s.pessoas === 0) ? ['Para gerar a escala pelo sistema é preciso ter unidades (passo 1) e equipe (passo 2).'] : undefined} />
            <Passo n={4} Icone={Route} titulo="Rotas de carona" estado={rotasEstado} acao="Ver rotas" onAbrir={() => onIr('op-rotas')}
              resumo={s.turnos === 0 ? 'As rotas são calculadas a partir da escala (passo 3).' : bloqueiosRota.length ? 'As rotas já aparecem, mas estes cadastros impedem algumas caronas:' : 'Tudo pronto: escolha o dia para ver quem leva quem.'}
              faltas={bloqueiosRota.length ? [lista(bloqueiosRota, 6)] : undefined} />
          </ol>

          <section className="cartao">
            <div className="cartao-cab"><h2>Distritos</h2><span className="fraco">{distritos.length} cadastrado(s)</span></div>
            <ul className="lista-distritos">
              {distritos.map(d => {
                const sd = situacaoDistrito(estado, d);
                return (
                  <li key={d}>
                    {renomeando === d ? (
                      <form onSubmit={ev => { ev.preventDefault(); const v = new FormData(ev.currentTarget).get('nome'); atualizar(e => renomearDistrito(e, d, String(v ?? ''))); setRenomeando(null); }}>
                        <input name="nome" defaultValue={d} autoFocus aria-label="Novo nome do distrito" onKeyDown={e => { if (e.key === 'Escape') setRenomeando(null); }} />
                        <button className="botao primario" type="submit">Salvar</button>
                        <button className="botao fantasma" type="button" onClick={() => setRenomeando(null)}>Cancelar</button>
                      </form>
                    ) : (
                      <>
                        <button className="ld-nome" onClick={() => atualizar(e => ({ ...e, distritoAtual: d }))}><strong>{d}</strong>{d === distrito && <span className="etq c-positiva pequena">selecionado</span>}</button>
                        <span className="fraco ld-num">{sd.unidades} unidades · {sd.pessoas} pessoas · {sd.turnos} turnos</span>
                        <button className="botao-icone" title="Renomear" onClick={() => setRenomeando(d)}><Pencil size={15} /></button>
                        <button className="botao-icone" title="Apagar distrito" onClick={() => {
                          if (confirm(`Apagar o distrito “${d}” com ${sd.unidades} unidade(s), ${sd.pessoas} pessoa(s) e a escala dele? Isso não pode ser desfeito.`)) atualizar(e => apagarDistrito(e, d));
                        }}><Trash2 size={15} /></button>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}

      <section className="cartao">
        <div className="cartao-cab"><h2>Cópia dos dados</h2></div>
        <p className="texto-situ">Os cadastros da operação ficam salvos só neste navegador. Para usar em outro computador (ou guardar uma cópia de segurança), salve o arquivo aqui e carregue lá.</p>
        <div className="acoes-cab copia-acoes">
          <button className="botao secundario" onClick={exportar} disabled={!estado.unidades.length && !estado.auditores.length}><Download size={16} /> Salvar cópia</button>
          <label className="botao secundario"><Upload size={16} /> Carregar cópia
            <input type="file" accept=".json,application/json" className="so-leitor" onChange={e => { const f = e.target.files?.[0]; if (f) importar(f); e.target.value = ''; }} />
          </label>
        </div>
      </section>
    </div>
  );
}
