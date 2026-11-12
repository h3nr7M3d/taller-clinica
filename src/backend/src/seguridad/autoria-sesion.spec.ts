import { ForbiddenException } from '@nestjs/common';
import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AgendaController } from '../agenda/agenda.controller.js';
import { AgendaService } from '../agenda/agenda.service.js';
import { FacturacionController } from '../facturacion/facturacion.controller.js';
import { FacturacionService } from '../facturacion/facturacion.service.js';
import { HistoriaController } from '../historia/historia.controller.js';
import { HistoriaService } from '../historia/historia.service.js';
import { LaboratorioController } from '../laboratorio/laboratorio.controller.js';
import { LaboratorioService } from '../laboratorio/laboratorio.service.js';
import { PacientesController } from '../pacientes/pacientes.controller.js';
import { PacientesService } from '../pacientes/pacientes.service.js';
import { obtenerUsuarioActual } from './decorators/usuario-actual.decorator.js';
import type { UserSession } from './seguridad.service.js';

/**
 * Apartado A: la autoría de cada escritura sale del usuario de la sesión,
 * nunca del body ni de un ID fijo en el código. Solo datos ficticios.
 */

// Usuario de sesión que NO coincide con ningún ID "por defecto" del código.
const USUARIO_ID = '10000000-0000-7000-8000-000000000005';
const MEDICO_ID = '30000000-0000-7000-8000-000000000005';
const PACIENTE_ID = '20000000-0000-7000-8000-000000000001';
const usuario = { id: USUARIO_ID, rol: 'medico' } as UserSession;

/** Todos los parámetros SQL enviados a la BD durante la prueba. */
function parametrosSql(query: ReturnType<typeof vi.fn>): unknown[] {
  return query.mock.calls.flatMap((call) => (call[1] as unknown[]) ?? []);
}

/** IDs de usuario (10000000-…) usados en SQL que no son el de la sesión. */
function usuariosAjenos(query: ReturnType<typeof vi.fn>): unknown[] {
  return parametrosSql(query).filter(
    (p) =>
      typeof p === 'string' &&
      /^10000000-0000-7000-8000-\d{12}$/.test(p) &&
      p !== USUARIO_ID,
  );
}

describe('Servicios: la autoría es el usuario de la sesión', () => {
  let query: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    query = vi.fn(async (sql: string) => {
      if (sql.includes('FROM agenda.medico')) return [{ id: MEDICO_ID }];
      if (sql.includes('siguiente')) return [{ siguiente: 1 }];
      return [{ id: '90000000-0000-7000-8000-000000000001' }];
    });
  });

  it('agenda.crearCita registra creado_por con el usuario de la sesión', async () => {
    await new AgendaService({ query } as never).crearCita(
      {
        pacienteId: PACIENTE_ID,
        medicoId: MEDICO_ID,
        inicio: '2027-06-01T14:00:00.000Z',
        motivo: 'Control (dato ficticio)',
        enviarRecordatorio: false,
      },
      USUARIO_ID,
    );
    expect(parametrosSql(query)).toContain(USUARIO_ID);
    expect(usuariosAjenos(query)).toEqual([]);
  });

  it('pacientes.crearPaciente registra creado_por con el usuario de la sesión', async () => {
    await new PacientesService({ query } as never).crearPaciente(
      {
        tipoDocumento: 'DNI',
        numeroDocumento: '70009999',
        nombres: 'Prueba',
        apellidoPaterno: 'Ficticia',
        apellidoMaterno: 'Demo',
        fechaNacimiento: '1990-01-01',
        sexo: 'F',
        alergias: 'Ninguna (dato ficticio)',
      },
      USUARIO_ID,
    );
    expect(parametrosSql(query)).toContain(USUARIO_ID);
    expect(usuariosAjenos(query)).toEqual([]);
  });

  it('historia.anularEntrada registra anulado_por con el usuario de la sesión', async () => {
    await new HistoriaService({ query } as never).anularEntrada(
      {
        entradaId: '50000000-0000-7000-8000-000000000001',
        motivo: 'Motivo de anulación ficticio para la prueba.',
      },
      USUARIO_ID,
    );
    expect(parametrosSql(query)).toContain(USUARIO_ID);
    expect(usuariosAjenos(query)).toEqual([]);
  });

  it('historia.crearConsulta usa el médico vinculado al usuario de la sesión', async () => {
    await new HistoriaService({ query } as never).crearConsulta(
      {
        pacienteId: PACIENTE_ID,
        motivoConsulta: 'Control (dato ficticio)',
        enfermedadActual: 'Asintomática (dato ficticio)',
      },
      USUARIO_ID,
    );
    const insertEntrada = query.mock.calls.find((c) =>
      String(c[0]).includes('INSERT INTO hce.entrada'),
    );
    expect(insertEntrada?.[1]).toContain(MEDICO_ID);
    expect(usuariosAjenos(query)).toEqual([]);
  });

  it('historia.crearConsulta responde 403 si el usuario no es médico', async () => {
    query.mockImplementation(async (sql: string) =>
      sql.includes('FROM agenda.medico') ? [] : [{ id: 'x' }],
    );
    const err = await new HistoriaService({ query } as never)
      .crearConsulta(
        {
          pacienteId: PACIENTE_ID,
          motivoConsulta: 'Control (dato ficticio)',
          enfermedadActual: 'Asintomática (dato ficticio)',
        },
        USUARIO_ID,
      )
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ForbiddenException);
    expect(
      query.mock.calls.some((c) => String(c[0]).includes('INSERT INTO hce.entrada')),
    ).toBe(false);
  });

  it('laboratorio.guardarResultado registra registrado_por con el usuario de la sesión', async () => {
    await new LaboratorioService({ query } as never).guardarResultado(
      {
        ordenItemId: '61000000-0000-7000-8000-000000000001',
        pacienteId: PACIENTE_ID,
        colTotal: 180,
        trigliceridos: 120,
        colHdl: 55,
        colLdl: 95,
        observaciones: 'Dato ficticio',
      },
      USUARIO_ID,
    );
    expect(parametrosSql(query)).toContain(USUARIO_ID);
    expect(usuariosAjenos(query)).toEqual([]);
    expect(
      query.mock.calls.some((c) => String(c[0]).includes('FROM seguridad.usuario')),
    ).toBe(false);
  });

  it('facturacion.emitirComprobante registra emitido_por con el usuario de la sesión', async () => {
    await new FacturacionService({ query } as never).emitirComprobante(
      {
        pacienteId: PACIENTE_ID,
        convenioId: 1,
        tipo: 'boleta',
        serie: 'B001',
        metodoPago: 'efectivo',
        items: [
          { conceptoId: 1, descripcion: 'Consulta', cantidad: 1, precioUnitario: 100, copagoMonto: 20 },
        ],
      },
      USUARIO_ID,
    );
    expect(parametrosSql(query)).toContain(USUARIO_ID);
    expect(usuariosAjenos(query)).toEqual([]);
  });
});

describe('Controladores: inyectan @UsuarioActual() y pasan su id al servicio', () => {
  /** ¿El parámetro del handler está decorado con @UsuarioActual()? */
  function usaUsuarioActual(controller: object, handler: string): boolean {
    const args = (Reflect.getMetadata(ROUTE_ARGS_METADATA, controller, handler) ??
      {}) as Record<string, { factory?: unknown }>;
    return Object.values(args).some((a) => a.factory === obtenerUsuarioActual);
  }

  it.each([
    [AgendaController, 'crearCita', 'agendaService', 'crearCita'],
    [PacientesController, 'crearPaciente', 'pacientesService', 'crearPaciente'],
    [HistoriaController, 'anularEntrada', 'historiaService', 'anularEntrada'],
    [HistoriaController, 'crearConsulta', 'historiaService', 'crearConsulta'],
    [LaboratorioController, 'guardarResultado', 'laboratorioService', 'guardarResultado'],
    [FacturacionController, 'emitirComprobante', 'facturacionService', 'emitirComprobante'],
  ] as const)('%$: handler %s', (Controller, handler, campoServicio, metodoServicio) => {
    expect(usaUsuarioActual(Controller, handler)).toBe(true);

    const metodo = vi.fn().mockResolvedValue({ success: true });
    const Ctor = Controller as unknown as new (s: unknown) => Record<string, unknown>;
    const controller = new Ctor({
      [metodoServicio]: metodo,
    });
    expect(controller[campoServicio]).toBeDefined();

    const dto = { dato: 'ficticio' };
    (controller[handler] as (d: unknown, u: UserSession) => unknown)(dto, usuario);
    expect(metodo).toHaveBeenCalledWith(dto, USUARIO_ID);
  });
});
