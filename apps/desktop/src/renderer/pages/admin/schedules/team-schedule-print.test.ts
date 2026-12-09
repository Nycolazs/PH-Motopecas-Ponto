import { describe, expect, it } from 'vitest';

import type { ScheduleCell } from '../../../api/schedule-contracts.js';
import { printedCell } from './team-schedule-print.js';

function cell(overrides: Partial<ScheduleCell>): ScheduleCell {
  return {
    businessDate: '2026-12-14',
    weekday: 'MONDAY',
    status: 'WORK',
    startMinute: 480,
    endMinute: 1020,
    breakStartMinute: 720,
    breakEndMinute: 780,
    plannedMinutes: 480,
    source: 'EMPLOYEE_SCHEDULE',
    label: null,
    overrideId: null,
    overrideReason: null,
    ...overrides,
  };
}

const OFF = { startMinute: null, endMinute: null, breakStartMinute: null, breakEndMinute: null };

describe('printedCell', () => {
  it('prints the shift and the lunch of a workday', () => {
    expect(printedCell(cell({}))).toEqual({ main: '08:00–17:00', detail: 'almoço 12:00–13:00' });
    expect(
      printedCell(cell({ endMinute: 720, breakStartMinute: null, breakEndMinute: null })),
    ).toEqual({ main: '08:00–12:00', detail: null });
  });

  it('prints folga, the holiday name and marks swapped or adjusted days', () => {
    expect(printedCell(cell({ status: 'REST', ...OFF }))).toEqual({ main: 'Folga', detail: null });
    expect(printedCell(cell({ status: 'HOLIDAY', label: 'Natal', ...OFF }))).toEqual({
      main: 'Feriado',
      detail: 'Natal',
    });
    expect(
      printedCell(cell({ status: 'REST', overrideId: 'x', overrideReason: 'SWAP', ...OFF })),
    ).toEqual({ main: 'Folga', detail: 'troca' });
    expect(printedCell(cell({ overrideId: 'x', overrideReason: 'ADJUSTMENT' }))).toEqual({
      main: '08:00–17:00',
      detail: 'almoço 12:00–13:00 · ajuste',
    });
    expect(printedCell(cell({ status: 'VACATION', ...OFF })).main).toBe('Férias');
  });
});
