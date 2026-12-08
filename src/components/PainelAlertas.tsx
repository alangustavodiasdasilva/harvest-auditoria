import { Download, ShieldAlert, ShieldCheck } from 'lucide-react';
import { exportarCargas } from '../lib/planilha';
import type { Alerta } from '../lib/tipos';
import { TabelaCargas } from './TabelaCargas';

export function PainelAlertas({ alertas, onProdutor }: { alertas: Alerta[]; onProdutor: (nome: string) => void }) {
  if (alertas.length === 0) {
    return (
      <section className="vidro cartao estado-vazio">
        <ShieldCheck size={36} strokeWidth={1.25} className="txt-ok" />
        <h2>Nenhuma anomalia detectada</h2>
        <p className="rot">Nenhum produtor misturou carga negativa com positiva ou declarada nesta planilha.</p>
      </section>
    );
  }
  return (
    <div className="pilha">
      <div className="intro-linha">
        <p className="intro rot">
          O sistema cruza o histórico de testes de cada produtor. Quando um mesmo produtor tem carga <b>Negativa</b> e
          também <b>Positiva</b> ou <b>Declarada</b>, a testagem é contraditória e merece verificação.
        </p>
        <button className="chave" onClick={() => exportarCargas(alertas.flatMap(a => a.cargasEnvolvidas), `divergencias_${new Date().toISOString().slice(0, 10)}.xlsx`, 'Divergencias')}>
          <Download size={14} strokeWidth={1.5} /> Exportar divergências
        </button>
      </div>
      {alertas.map(a => (
        <section key={a.produtor} className="vidro cartao alerta-cartao">
          <header className="alerta-cab">
            <ShieldAlert size={22} strokeWidth={1.5} className="txt-alerta" />
            <div>
              <span className="hud txt-alerta">{a.titulo} · crítico</span>
              <h3>
                <button className="link" onClick={() => onProdutor(a.produtor)}>{a.produtor}</button>
                {a.documentoFinal && <span className="hud"> Doc {a.documentoFinal}</span>}
              </h3>
            </div>
            <span className="hud num alerta-n">{a.cargasEnvolvidas.length} cargas</span>
          </header>
          <p className="texto-situ">{a.descricao}</p>
          <TabelaCargas cargas={a.cargasEnvolvidas} filial />
        </section>
      ))}
    </div>
  );
}
