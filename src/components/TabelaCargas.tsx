import { Eye, EyeOff } from 'lucide-react';
import type { Carga } from '../lib/tipos';
import { cnpjFilial, nomeFilial, num } from '../lib/formato';
import { EtiquetaTeste } from './Etiqueta';

interface Props {
  cargas: Carga[];
  /** Quais colunas de relação mostrar. */
  produtor?: boolean;
  filial?: boolean;
  auditor?: boolean;
  onProdutor?: (nome: string) => void;
}

export function TabelaCargas({ cargas, produtor, filial, auditor, onProdutor }: Props) {
  if (cargas.length === 0) return <p className="vazio">Nenhuma carga para mostrar com este filtro.</p>;

  return (
    <div className="tabela-rolo">
      <table>
        <thead>
          <tr>
            <th className="hud">Data · hora</th>
            {produtor && <th className="hud">Produtor</th>}
            {filial && <th className="hud">Filial</th>}
            <th className="hud">Teste</th>
            <th className="hud">Acomp.</th>
            {auditor && <th className="hud">Auditor</th>}
            <th className="hud">Romaneio · placa</th>
            <th className="hud dir">Peso (kg)</th>
          </tr>
        </thead>
        <tbody>
          {cargas.map((c, i) => (
            <tr key={`${c.id}-${c.documento}-${i}`}>
              <td className="num nowrap">
                {c.data}
                <div className="sub">{c.horario}</div>
              </td>
              {produtor && (
                <td className="truncar" title={c.produtor}>
                  {onProdutor ? (
                    <button className="link" onClick={() => onProdutor(c.produtor)}>{c.produtor}</button>
                  ) : c.produtor}
                </td>
              )}
              {filial && (
                <td className="truncar" title={c.unidade}>
                  {nomeFilial(c.unidade)}
                  {cnpjFilial(c.unidade) && <span className="fraco num"> · {cnpjFilial(c.unidade).slice(-5)}</span>}
                </td>
              )}
              <td><EtiquetaTeste classe={c.classe} texto={c.resultadoTeste} /></td>
              <td>
                {c.naoAcompanhada
                  ? <span className="acomp nao" title="Carga marcada como NÃO ACOMPANHADA"><EyeOff size={14} strokeWidth={1.5} /> Não</span>
                  : <span className="acomp" title="Carga acompanhada"><Eye size={14} strokeWidth={1.5} /> Sim</span>}
              </td>
              {auditor && <td className="sub-cor">{c.auditor}</td>}
              <td className="num nowrap">
                {c.documento}
                <div><span className="placa">{c.placa}</span></div>
              </td>
              <td className="num dir nowrap">{num(c.peso)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
