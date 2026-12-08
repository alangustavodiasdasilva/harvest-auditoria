import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowDown, ArrowUp } from 'lucide-react';
import type { Entidade } from '../lib/tipos';
import { temContradicao } from '../lib/indicadores';
import { nomeFilial, num, pct } from '../lib/formato';
import { Composicao } from './Composicao';

type Coluna = 'nome' | 'cargas' | 'volume' | 'auditado' | 'pos' | 'neg' | 'dec' | 'pctNeg';

const testado = (e: Entidade) => e.pesoPositivas + e.pesoNegativas + e.pesoDeclaradas;
const VALOR: Record<Coluna, (e: Entidade) => number | string> = {
  nome: e => e.nome,
  cargas: e => e.totalCargas,
  volume: e => e.pesoTotalEntregue,
  auditado: e => e.pesoAuditadoTotal,
  pos: e => e.testadasPositivas,
  neg: e => e.testadasNegativas,
  dec: e => e.declaradas,
  pctNeg: e => (testado(e) ? e.pesoNegativas / testado(e) : -1),
};

const PAGINA = 100;

export function TabelaEntidades({ lista, onAbrir }: { lista: Entidade[]; onAbrir: (e: Entidade) => void }) {
  const [col, setCol] = useState<Coluna>('volume');
  const [desc, setDesc] = useState(true);
  const [limite, setLimite] = useState(PAGINA);

  const ordenada = useMemo(() => {
    const f = VALOR[col];
    return [...lista].sort((a, b) => {
      const va = f(a), vb = f(b);
      const r = typeof va === 'string' ? va.localeCompare(vb as string, 'pt-BR') : (va as number) - (vb as number);
      return desc ? -r : r;
    });
  }, [lista, col, desc]);

  const th = (c: Coluna, children: string, dir = false) => (
    <th key={c} className={dir ? 'dir' : ''} aria-sort={col === c ? (desc ? 'descending' : 'ascending') : 'none'}>
      <button className="th-ordem" onClick={() => { if (col === c) setDesc(!desc); else { setCol(c); setDesc(c !== 'nome'); } }}>
        {children}
        {col === c && (desc ? <ArrowDown size={12} /> : <ArrowUp size={12} />)}
      </button>
    </th>
  );

  return (
    <>
      <div className="tabela-rolo">
        <table className="tabela-entidades">
          <thead>
            <tr>
              {th('nome', 'Nome')}
              {th('cargas', 'Cargas', true)}
              {th('volume', 'Entregue (kg)', true)}
              {th('auditado', 'Auditado (kg)', true)}
              {th('pos', 'Positivas', true)}
              {th('neg', 'Negativas', true)}
              {th('dec', 'Declaradas', true)}
              {th('pctNeg', '% neg.', true)}
              <th className="col-comp">Composição</th>
              <th>Pico</th>
            </tr>
          </thead>
          <tbody>
            {ordenada.slice(0, limite).map(e => {
              const alerta = e.tipo === 'produtor' && temContradicao(e);
              const pn = pct(e.pesoNegativas, testado(e));
              return (
                <tr key={`${e.tipo}-${e.nome}`} className="clicavel" tabIndex={0} onClick={() => onAbrir(e)}
                  onKeyDown={ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); onAbrir(e); } }}>
                  <td className="col-nome">
                    <div className="nome-linha">
                      {alerta && <span title="Testagem contraditória: negativa misturada com positiva/declarada"><AlertTriangle size={14} className="txt-alerta" /></span>}
                      <strong>{e.tipo === 'filial' ? nomeFilial(e.nome) : e.nome}</strong>
                    </div>
                    {e.cnpj && <span className="sub num">{e.cnpj}</span>}
                  </td>
                  <td className="num dir">{num(e.totalCargas)}</td>
                  <td className="num dir">{num(e.pesoTotalEntregue)}</td>
                  <td className="num dir">{num(e.pesoAuditadoTotal)}</td>
                  <td className="num dir">{e.testadasPositivas || <span className="fraco">0</span>}</td>
                  <td className="num dir">{e.testadasNegativas ? <b className="txt-alerta">{e.testadasNegativas}</b> : <span className="fraco">0</span>}</td>
                  <td className="num dir">{e.declaradas || <span className="fraco">0</span>}</td>
                  <td className="num dir">{testado(e) ? <span className={pn > 0 ? 'txt-alerta' : ''}>{pn}%</span> : <span className="fraco">—</span>}</td>
                  <td className="col-comp"><Composicao pos={e.pesoPositivas} neg={e.pesoNegativas} dec={e.pesoDeclaradas} /></td>
                  <td className="num nowrap sub-cor">{e.horarioPico}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {ordenada.length > limite && (
        <button className="botao secundario mais" onClick={() => setLimite(l => l + PAGINA)}>
          Mostrar mais ({num(ordenada.length - limite)} restantes)
        </button>
      )}
    </>
  );
}
