import { useCallback, useEffect, useMemo, useState } from 'react';
import { type EstadoOperacao, gravarEstado, lerEstado, listarDistritos } from '../lib/operacao/estado';

/** Estado da operação (unidades, equipe, escalas) salvo no navegador. */
export function useOperacao() {
  const [estado, setEstado] = useState<EstadoOperacao>(lerEstado);
  useEffect(() => { gravarEstado(estado); }, [estado]);

  const atualizar = useCallback((fn: (e: EstadoOperacao) => EstadoOperacao) => setEstado(e => fn(e)), []);
  const distritos = useMemo(() => listarDistritos(estado), [estado]);
  const distrito = distritos.includes(estado.distritoAtual) ? estado.distritoAtual : (distritos[0] ?? '');

  return { estado, atualizar, distritos, distrito };
}

export type Operacao = ReturnType<typeof useOperacao>;
