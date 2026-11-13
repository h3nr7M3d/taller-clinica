import {
  createParamDecorator,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import type { UserSession } from '../seguridad.service.js';

/**
 * Lee el usuario autenticado que Passport deja en `req.user` al
 * deserializar la sesión. Es la única fuente válida de autoría: los
 * servicios no deben aceptar el usuario desde el body.
 */
export function obtenerUsuarioActual(
  _data: unknown,
  context: ExecutionContext,
): UserSession {
  const request = context.switchToHttp().getRequest<Request>();
  const usuario = request.user as UserSession | undefined;
  if (!usuario?.id) {
    throw new UnauthorizedException('Sesión no autenticada.');
  }
  return usuario;
}

/** Uso: `crear(@Body() dto: Dto, @UsuarioActual() usuario: UserSession)` */
export const UsuarioActual = createParamDecorator(obtenerUsuarioActual);
