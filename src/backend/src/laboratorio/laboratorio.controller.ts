import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { AuthenticatedGuard } from '../seguridad/guards/authenticated.guard.js';
import { LaboratorioService } from './laboratorio.service.js';
import { PublicarResultadoDto } from './dto/publicar-resultado.dto.js';
import type { UserSession } from '../seguridad/seguridad.service.js';
import { UsuarioActual } from '../seguridad/decorators/usuario-actual.decorator.js';

@Controller('laboratorio')
@UseGuards(AuthenticatedGuard)
export class LaboratorioController {
  constructor(private readonly laboratorioService: LaboratorioService) {}

  @Get('ordenes')
  obtenerCola() {
    return this.laboratorioService.getColaOrdenes();
  }

  @Post('resultados')
  guardarResultado(
    @Body() dto: PublicarResultadoDto,
    @UsuarioActual() usuario: UserSession,
  ) {
    return this.laboratorioService.guardarResultado(dto, usuario.id);
  }
}

