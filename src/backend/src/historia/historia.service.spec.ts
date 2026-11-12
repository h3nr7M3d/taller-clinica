import { ConflictException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HistoriaService } from './historia.service.js';

// Datos ficticios del seed de desarrollo.
const USUARIO_ID = '10000000-0000-7000-8000-000000000003'; // cquispe (médico)
const ENTRADA_ID = '50000000-0000-7000-8000-000000000001';
const dto = {
  entradaId: ENTRADA_ID,
  motivo: 'Motivo de anulación ficticio para la prueba.',
};

describe('HistoriaService.anularEntrada — solo confirma lo que realmente guardó', () => {
  let service: HistoriaService;
  let query: ReturnType<typeof vi.fn>;

  const escribioEnBitacora = () =>
    query.mock.calls.some((c) => String(c[0]).includes('auditoria.bitacora'));

  beforeEach(() => {
    query = vi.fn();
    service = new HistoriaService({ query } as never);
  });

  it('anula una entrada vigente y la registra en la bitácora', async () => {
    query.mockResolvedValue([{ entrada_id: ENTRADA_ID }]);

    const res = await service.anularEntrada(dto, USUARIO_ID);

    expect(res.success).toBe(true);
    expect(escribioEnBitacora()).toBe(true);
  });

  it('responde 409 si la entrada ya estaba anulada y no escribe en la bitácora', async () => {
    // ON CONFLICT DO NOTHING ... RETURNING no devuelve filas
    query.mockResolvedValueOnce([]);

    const err = await service.anularEntrada(dto, USUARIO_ID).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ConflictException);
    expect(escribioEnBitacora()).toBe(false);
  });

  it('responde 404 si la entrada no existe y no escribe en la bitácora', async () => {
    query.mockRejectedValueOnce(
      Object.assign(new Error('foreign key violation'), { code: '23503' }),
    );

    const err = await service.anularEntrada(dto, USUARIO_ID).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(NotFoundException);
    expect(escribioEnBitacora()).toBe(false);
  });

  it('propaga cualquier otro error de la BD en vez de responder éxito', async () => {
    query.mockRejectedValueOnce(new Error('conexión perdida'));

    await expect(service.anularEntrada(dto, USUARIO_ID)).rejects.toThrow('conexión perdida');
    expect(escribioEnBitacora()).toBe(false);
  });
});
