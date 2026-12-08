import { ArrowUpRight, Building2, Clock, MapPin, User } from 'lucide-react';
import type { Entidade } from '../lib/tipos';
import { massa, nomeFilial, num } from '../lib/formato';
import { Composicao } from './Composicao';
import { temContradicao } from '../lib/indicadores';

interface Props {
  e: Entidade;
  onAbrir: () => void;
  onSubitem?: (nome: string) => void;
}

export function CartaoEntidade({ e, onAbrir, onSubitem }: Props) {
  const ehFilial = e.tipo === 'filial';
  const alerta = !ehFilial && temContradicao(e);
  const vol = massa(e.pesoTotalEntregue);
  const dif = e.pesoTotalEntregue - e.pesoAuditadoTotal;
  const mostrarDif = e.pesoAuditadoTotal > 0 && Math.abs(dif) > 1;

  return (
    <article className={`vidro cartao entidade ${alerta ? 'em-alerta' : ''}`}>
      <button className="entidade-alvo" onClick={onAbrir} aria-label={`Abrir extrato de ${e.nome}`} />
      <header className="entidade-cab">
        <span className="avatar">{ehFilial ? <Building2 size={16} strokeWidth={1.5} /> : <User size={16} strokeWidth={1.5} />}</span>
        <div className="entidade-nome">
          <h3 title={e.nome}>{ehFilial ? nomeFilial(e.nome) : e.nome}</h3>
          {e.cnpj && <span className="hud">{ehFilial ? 'CNPJ' : 'Doc'} {e.cnpj}</span>}
        </div>
        {alerta && <span className="etq c-negativa pequena" title="Negativa misturada com positiva/declarada"><i className="forma f-negativa" />Contraditório</span>}
        <ArrowUpRight className="seta" size={18} strokeWidth={1.5} aria-hidden="true" />
      </header>

      <div className="entidade-num">
        <span className="valor num">{vol.valor}<span className="un">{vol.un}</span></span>
        <span className="rot">entregue em <b className="num">{num(e.totalCargas)}</b> {e.totalCargas === 1 ? 'carga' : 'cargas'}</span>
      </div>

      <dl className="grade-mini">
        <div><dt>Auditado</dt><dd className="num">{num(e.pesoAuditadoTotal)} kg</dd></div>
        {mostrarDif && (
          <div><dt>Diferença</dt><dd className={`num ${dif > 0 ? 'txt-alerta' : 'txt-ok'}`}>{dif > 0 ? '+' : ''}{num(dif)} kg</dd></div>
        )}
        {e.horarioPico !== 'N/D' && <div><dt><Clock size={12} strokeWidth={1.5} /> Pico</dt><dd className="num">{e.horarioPico}</dd></div>}
      </dl>

      <Composicao pos={e.pesoPositivas} neg={e.pesoNegativas} dec={e.pesoDeclaradas} />
      <dl className="contagens">
        <div className="positiva"><dt><i className="forma f-positiva" />Positivas</dt><dd className="num">{e.testadasPositivas}<small>{num(e.pesoPositivas)} kg</small></dd></div>
        <div className="negativa"><dt><i className="forma f-negativa" />Negativas</dt><dd className="num">{e.testadasNegativas}<small>{num(e.pesoNegativas)} kg</small></dd></div>
        <div className="declarada"><dt><i className="forma f-declarada" />Declaradas</dt><dd className="num">{e.declaradas}<small>{num(e.pesoDeclaradas)} kg</small></dd></div>
        {(e.participantes > 0 || e.outros > 0) && (
          <div><dt>Outros</dt><dd className="num">{e.participantes + e.outros}<small>{e.participantes} part.</small><small>{e.outros} s/ teste</small></dd></div>
        )}
      </dl>

      <footer className="entidade-pe">
        {e.subitems.slice(0, 3).map(item => (
          ehFilial && onSubitem ? (
            <button key={item} className="chave" title={`Ver produtor ${item}`} onClick={() => onSubitem(item)}>
              <User size={12} strokeWidth={1.5} /> {item.split(' ').slice(0, 2).join(' ')}
            </button>
          ) : (
            <span key={item} className="chave estatica" title={item}>
              <MapPin size={12} strokeWidth={1.5} /> {nomeFilial(item).split(' ').slice(0, 2).join(' ')}
            </span>
          )
        ))}
        {e.subitems.length > 3 && <span className="chave estatica">+{e.subitems.length - 3}</span>}
      </footer>
    </article>
  );
}
