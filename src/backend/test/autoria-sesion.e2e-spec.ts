/**
 * Integración (API + PostgreSQL real) — apartado A: la autoría de cada
 * escritura es el usuario de la sesión, nunca el que el cliente envía.
 *
 * Requisitos: PostgreSQL con scripts/01_schema.sql + 02_data.sql cargados y
 * DATABASE_URL / SESSION_SECRET en src/backend/.env (ver .env.example).
 * Ejecutar: pnpm --dir src/backend exec vitest run --config ./vitest.config.e2e.ts test/autoria-sesion.e2e-spec.ts
 *
 * Solo datos ficticios. La bitácora es de solo anexado, así que cada
 * ejecución usa datos únicos (RUN) para ser repetible sin limpiar la BD.
 */
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import session from 'express-session';
import passport from 'passport';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { createSessionOptions } from '../src/seguridad/session.config.js';

type Agente = ReturnType<typeof request.agent>;

const PASSWORD_DEMO = 'password1234'; // contraseña ficticia del seed de desarrollo
const RLUNA = '10000000-0000-7000-8000-000000000011'; // gerencia: el usuario "suplantado"
const PACIENTE = '20000000-0000-7000-8000-000000000001';
const MEDICO_LPAREDES = '30000000-0000-7000-8000-000000000001';

// Identificador único de esta ejecución (la BD no se limpia entre corridas).
const RUN = `${Date.now()}`.slice(-7);

describe('Autoría desde la sesión (API + BD real)', () => {
  let app: INestApplication;
  let db: DataSource;
  const agentes: Record<string, Agente> = {};
  const ids: Record<string, string> = {};

  /** username dueño del uuid de usuario guardado en una columna. */
  async function autor(sql: string, params: unknown[]): Promise<string | undefined> {
    const filas: { username: string }[] = await db.query(sql, params);
    return filas[0]?.username;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    // Mismo middleware de sesión que main.ts
    app.use(session(createSessionOptions()));
    app.use(passport.initialize());
    app.use(passport.session());
    await app.init();
    db = app.get(DataSource);

    for (const username of ['dramos', 'lparedes', 'scampos', 'evargas']) {
      const agente = request.agent(app.getHttpServer());
      await agente
        .post('/auth/login')
        .send({ username, password: PASSWORD_DEMO })
        .expect(200);
      agentes[username] = agente;
    }
    const usuarios: { id: string; username: string }[] = await db.query(
      `SELECT id, username FROM seguridad.usuario`,
    );
    for (const u of usuarios) ids[u.username] = u.id;
  });

  afterAll(async () => {
    await app?.close();
  });

  it('pacientes: creado_por y la bitácora son de dramos aunque el body diga rluna', async () => {
    const dni = `9${RUN}`;
    const res = await agentes.dramos
      .post('/pacientes')
      .send({
        tipoDocumento: 'DNI',
        numeroDocumento: dni,
        nombres: 'Integración',
        apellidoPaterno: 'Prueba',
        apellidoMaterno: 'Ficticia',
        fechaNacimiento: '1990-01-01',
        sexo: 'F',
        creadoPor: RLUNA,
      })
      .expect(201);

    expect(
      await autor(
        `SELECT u.username FROM pacientes.paciente p
         JOIN seguridad.usuario u ON u.id = p.creado_por WHERE p.id = $1`,
        [res.body.id],
      ),
    ).toBe('dramos');
    expect(
      await autor(
        `SELECT u.username FROM auditoria.bitacora b
         JOIN seguridad.usuario u ON u.id = b.usuario_id
         WHERE b.recurso = 'pacientes.paciente' AND b.recurso_id = $1`,
        [res.body.id],
      ),
    ).toBe('dramos');
  });

  it('agenda: creado_por de la cita es dramos aunque el body diga rluna', async () => {
    // Franja única en el futuro para no chocar con la restricción de exclusión.
    const inicio = new Date(Date.UTC(2031, 0, 1, 13, 0) + Number(RUN) * 30 * 60_000);
    const res = await agentes.dramos
      .post('/agenda/citas')
      .send({
        pacienteId: PACIENTE,
        medicoId: MEDICO_LPAREDES,
        inicio: inicio.toISOString(),
        motivo: `Integración autoría ${RUN} (ficticio)`,
        enviarRecordatorio: false,
        creadoPor: RLUNA,
      })
      .expect(201);

    expect(
      await autor(
        `SELECT u.username FROM agenda.cita c
         JOIN seguridad.usuario u ON u.id = c.creado_por WHERE c.id = $1`,
        [res.body.id],
      ),
    ).toBe('dramos');
  });

  it('historia: la consulta la firma lparedes y su anulación queda a su nombre', async () => {
    const consulta = await agentes.lparedes
      .post('/historia/consulta')
      .send({
        pacienteId: PACIENTE,
        motivoConsulta: `Integración autoría ${RUN} (ficticio)`,
        enfermedadActual: 'Asintomática (ficticio)',
        medicoId: '30000000-0000-7000-8000-000000000004',
        creadoPor: RLUNA,
      })
      .expect(201);

    expect(
      await autor(
        `SELECT u.username FROM hce.entrada e
         JOIN agenda.medico m ON m.id = e.medico_id
         JOIN seguridad.usuario u ON u.id = m.usuario_id WHERE e.id = $1`,
        [consulta.body.id],
      ),
    ).toBe('lparedes');

    await agentes.lparedes
      .post('/historia/anular')
      .send({
        entradaId: consulta.body.id,
        motivo: 'Anulación de prueba de integración (ficticio)',
        anuladoPor: RLUNA,
      })
      .expect(201);

    expect(
      await autor(
        `SELECT u.username FROM hce.anulacion a
         JOIN seguridad.usuario u ON u.id = a.anulado_por WHERE a.entrada_id = $1`,
        [consulta.body.id],
      ),
    ).toBe('lparedes');

    // Repetir la anulación ya no responde éxito ni se audita dos veces.
    await agentes.lparedes
      .post('/historia/anular')
      .send({ entradaId: consulta.body.id, motivo: 'Segundo intento (ficticio)' })
      .expect(409);
    const auditorias: unknown[] = await db.query(
      `SELECT 1 FROM auditoria.bitacora WHERE recurso = 'hce.anulacion' AND recurso_id = $1`,
      [consulta.body.id],
    );
    expect(auditorias).toHaveLength(1);
  });

  it('historia: un usuario que no es médico recibe 403 y no se guarda la consulta', async () => {
    const motivo = `No debe guardarse ${RUN} (ficticio)`;
    await agentes.dramos
      .post('/historia/consulta')
      .send({ pacienteId: PACIENTE, motivoConsulta: motivo, enfermedadActual: 'x' })
      .expect(403);

    const filas: unknown[] = await db.query(
      `SELECT 1 FROM hce.entrada WHERE motivo_consulta = $1`,
      [motivo],
    );
    expect(filas).toHaveLength(0);
  });

  it('laboratorio: volver a publicar un resultado lo deja a nombre de quien publica', async () => {
    // El ítem …002 ya tiene un resultado del seed registrado por jnavarro.
    const res = await agentes.scampos
      .post('/laboratorio/resultados')
      .send({
        ordenItemId: '61000000-0000-7000-8000-000000000002',
        pacienteId: PACIENTE,
        colTotal: 190,
        trigliceridos: 140,
        colHdl: 52,
        colLdl: 98,
        observaciones: `Integración autoría ${RUN} (ficticio)`,
        registradoPor: RLUNA,
      })
      .expect(201);

    expect(
      await autor(
        `SELECT u.username FROM laboratorio.resultado r
         JOIN seguridad.usuario u ON u.id = r.registrado_por WHERE r.id = $1`,
        [res.body.id],
      ),
    ).toBe('scampos');
  });

  it('facturación: emitido_por es evargas aunque el body diga rluna', async () => {
    const res = await agentes.evargas
      .post('/facturacion/comprobantes')
      .send({
        pacienteId: PACIENTE,
        convenioId: 2,
        tipo: 'boleta',
        serie: 'BT99', // serie de boleta reservada para pruebas (CHECK ^B[A-Z0-9]{3}$)
        metodoPago: 'efectivo',
        items: [
          { conceptoId: 2, descripcion: 'Consulta (ficticio)', cantidad: 1, precioUnitario: 100, copagoMonto: 20 },
        ],
        emitidoPor: RLUNA,
      })
      .expect(201);

    expect(
      await autor(
        `SELECT u.username FROM facturacion.comprobante c
         JOIN seguridad.usuario u ON u.id = c.emitido_por WHERE c.id = $1`,
        [res.body.comprobanteId],
      ),
    ).toBe('evargas');
  });

  it('nadie escribió a nombre del usuario suplantado (rluna)', async () => {
    const escrituras: unknown[] = await db.query(
      `SELECT 1 FROM auditoria.bitacora
       WHERE usuario_id = $1 AND accion NOT IN ('LOGIN', 'LOGIN_FALLIDO')`,
      [RLUNA],
    );
    expect(escrituras).toHaveLength(0);
    expect(ids.rluna).toBe(RLUNA);
  });

  it('sin sesión, una escritura responde 401', async () => {
    await request(app.getHttpServer()).post('/historia/consulta').send({}).expect(401);
  });
});
