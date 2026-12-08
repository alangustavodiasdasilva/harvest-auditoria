import { useState } from 'react';
import { MapPinned, Plus } from 'lucide-react';
import type { Operacao } from '../../hooks/useOperacao';

/** Escolha do distrito: tudo na operação (mapa, equipe, escala, rotas) é filtrado por ele. */
export function SeletorDistrito({ op }: { op: Operacao }) {
  const { distritos, distrito, atualizar, criarDistrito } = op;
  const [criando, setCriando] = useState(false);
  const [nome, setNome] = useState('');

  const salvar = (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!nome.trim()) return;
    criarDistrito(nome);
    setNome('');
    setCriando(false);
  };

  return (
    <div className="seletor-distrito" role="group" aria-label="Distrito">
      <MapPinned size={16} strokeWidth={1.75} />
      <span className="campo-rot">Distrito</span>
      <div className="chips">
        {distritos.map(d => (
          <button key={d} aria-pressed={d === distrito} onClick={() => atualizar(e => ({ ...e, distritoAtual: d }))}>{d}</button>
        ))}
        {criando ? (
          <form className="novo-distrito" onSubmit={salvar}>
            <input autoFocus value={nome} onChange={e => setNome(e.target.value)} placeholder="Ex.: Nova Prata" aria-label="Nome do distrito"
              onKeyDown={e => { if (e.key === 'Escape') setCriando(false); }} />
            <button type="submit" className="botao primario" disabled={!nome.trim()}>Criar</button>
            <button type="button" className="botao fantasma" onClick={() => setCriando(false)}>Cancelar</button>
          </form>
        ) : (
          <button className="chip-novo" onClick={() => setCriando(true)}><Plus size={14} /> {distritos.length ? 'Novo distrito' : 'Criar o primeiro distrito'}</button>
        )}
      </div>
    </div>
  );
}
