import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import type { UserSession } from '../seguridad.service.js';
import { obtenerUsuarioActual } from './usuario-actual.decorator.js';

// Datos ficticios: usuario médico del seed de desarrollo.
const medico: UserSession = {
  id: '10000000-0000-7000-8000-000000000001',
  username: 'lparedes',
  nombres: 'Lucía',
  apellidos: 'Paredes Vega',
  email: 'lparedes@sanrafael.example.pe',
  rol: 'medico',
  rolDescripcion: 'Consulta y registra la HCE',
};

function contextoCon(user: unknown): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}

describe('@UsuarioActual() — usuario de la sesión', () => {
  it('devuelve el usuario que Passport dejó en la sesión', () => {
    expect(obtenerUsuarioActual(undefined, contextoCon(medico))).toBe(medico);
  });

  it.each([
    ['sin usuario', undefined],
    ['usuario sin id', { username: 'anonimo' }],
  ])('responde 401 cuando la petición llega %s', (_caso, user) => {
    expect(() => obtenerUsuarioActual(undefined, contextoCon(user))).toThrow(
      UnauthorizedException,
    );
  });
});
