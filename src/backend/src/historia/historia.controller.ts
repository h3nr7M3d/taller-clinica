import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { AuthenticatedGuard } from '../seguridad/guards/authenticated.guard.js';
import { HistoriaService } from './historia.service.js';
import { AnularEntradaDto, CrearConsultaDto } from './dto/historia.dto.js';
import type { UserSession } from '../seguridad/seguridad.service.js';
import { UsuarioActual } from '../seguridad/decorators/usuario-actual.decorator.js';

@Controller('historia')
@UseGuards(AuthenticatedGuard)
export class HistoriaController {
  constructor(private readonly historiaService: HistoriaService) {}

  @Get(':pacienteId')
  obtenerHistoria(@Param('pacienteId') pacienteId: string) {
    return this.historiaService.getHistoria(pacienteId);
  }

  @Post('anular')
  anularEntrada(
    @Body() dto: AnularEntradaDto,
    @UsuarioActual() usuario: UserSession,
  ) {
    return this.historiaService.anularEntrada(dto, usuario.id);
  }

  @Post('consulta')
  crearConsulta(
    @Body() dto: CrearConsultaDto,
    @UsuarioActual() usuario: UserSession,
  ) {
    return this.historiaService.crearConsulta(dto, usuario.id);
  }
}

