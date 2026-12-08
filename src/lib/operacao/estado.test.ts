import { describe, expect, it } from 'vitest';
import { idAuditor, listarDistritos } from './estado';

describe('estado da operação', () => {
  it('id da pessoa vem do nome e não colide', () => {
    expect(idAuditor('José Arthur', [])).toBe('aud-jose-arthur');
    expect(idAuditor('JOSE ARTHUR', ['aud-jose-arthur'])).toBe('aud-jose-arthur-2');
  });
  it('lista distritos de unidades, equipe e criados à mão, sem repetir', () => {
    expect(listarDistritos({
      unidades: [{ id: 'u', nome: 'A', distrito: 'Vacaria', apelidos: [] }],
      auditores: [{ id: 'a', nome: 'B', papel: 'carona', distrito: 'Nova Prata', ativo: true }],
      distritosExtras: ['Nova Prata', 'Guaporé'],
    })).toEqual(['Guaporé', 'Nova Prata', 'Vacaria']);
  });
});
