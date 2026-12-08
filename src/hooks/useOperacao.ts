import { useCallback, useEffect, useMemo, useState } from 'react';
import { type EstadoOperacao, gravarEstado, lerEstado, listarDistritos } from '../lib/operacao/estado';
import { canonDistrito, normalizarDistritos } from '../lib/operacao/pendentes';

/** Estado da operação (unidades, equipe, escalas) salvo no navegador. */
export function useOperacao() {
  const [estado, setEstado] = useState<EstadoOperacao>(() => normalizarDistritos(lerEstado()));
  useEffect(() => { gravarEstado(estado); }, [estado]);

  const atualizar = useCallback((fn: (e: EstadoOperacao) => EstadoOperacao) => setEstado(e => fn(e)), []);
  const criarDistrito = useCallback((nome: string) => {
    if (!nome.trim()) return;
    // "nova prata" e "Nova Prata" são o mesmo distrito
    setEstado(e => {
      const n = canonDistrito(nome, listarDistritos(e));
      return { ...e, distritoAtual: n, distritosExtras: [...new Set([...e.distritosExtras, n])] };
    });
  }, []);
  const distritos = useMemo(() => listarDistritos(estado), [estado]);
  const distrito = distritos.includes(estado.distritoAtual) ? estado.distritoAtual : (distritos[0] ?? '');

  return { estado, atualizar, distritos, distrito, criarDistrito };
}

export type Operacao = ReturnType<typeof useOperacao>;
