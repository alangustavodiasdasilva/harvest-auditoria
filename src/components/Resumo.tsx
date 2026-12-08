import type { Totais } from '../lib/indicadores';
import { massa, num, pct } from '../lib/formato';
import { Composicao } from './Composicao';

function Bloco({ rotulo, valor, un, sub, cls }: { rotulo: string; valor: string; un?: string; sub?: string; cls?: string }) {
  return (
    <div className={`bloco ${cls ?? ''}`}>
      <span className="hud">{rotulo}</span>
      <span className="valor num">{valor}{un && <span className="un">{un}</span>}</span>
      {sub && <span className="rot">{sub}</span>}
    </div>
  );
}

export function Resumo({ t, filiais, produtores }: { t: Totais; filiais: number; produtores: number }) {
  const vol = massa(t.peso);
  const aud = massa(t.pesoAuditado);
  return (
    <section className="vidro cartao resumo" aria-label="Resumo da planilha">
      <div className="resumo-grade">
        <Bloco rotulo="Cargas" valor={num(t.cargas)} sub={`${num(filiais)} filiais · ${num(produtores)} produtores`} />
        <Bloco rotulo="Volume entregue" valor={vol.valor} un={vol.un} sub={`${num(t.peso)} kg`} />
        <Bloco rotulo="Volume auditado" valor={aud.valor} un={aud.un} sub={`${pct(t.pesoAuditado, t.peso)}% do entregue`} />
        <Bloco rotulo="Positivas" valor={num(t.positivas)} sub={`${massa(t.pesoPositivas).valor} ${massa(t.pesoPositivas).un}`} cls="ok" />
        <Bloco rotulo="Negativas" valor={num(t.negativas)} sub={`${massa(t.pesoNegativas).valor} ${massa(t.pesoNegativas).un}`} cls="alerta" />
        <Bloco rotulo="Declaradas" valor={num(t.declaradas)} sub={`${massa(t.pesoDeclaradas).valor} ${massa(t.pesoDeclaradas).un}`} />
        <Bloco rotulo="Participantes" valor={num(t.participantes)} sub={t.outros ? `${num(t.outros)} sem teste` : 'cargas'} />
      </div>
      <Composicao pos={t.pesoPositivas} neg={t.pesoNegativas} dec={t.pesoDeclaradas} legenda />
    </section>
  );
}
