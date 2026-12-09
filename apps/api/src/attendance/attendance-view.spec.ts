import { EXPECTATION_SOURCES } from '@ph-ponto/shared';
import { describe, expect, it } from 'vitest';

import { PUBLIC_EXPECTATION_SOURCES, toPublicExpectationSource } from './attendance.view.js';

// The list desktop apps up to 0.1.12 accept (apps/desktop renderer contract of that release).
const DESKTOP_0_1_12_SOURCES = [
  'WEEKLY_SCHEDULE',
  'HOLIDAY',
  'CLOSED',
  'SPECIAL_HOURS',
  'VACATION',
];

describe('toPublicExpectationSource', () => {
  it('keeps every source installed desktop apps understand', () => {
    for (const source of DESKTOP_0_1_12_SOURCES) {
      expect(toPublicExpectationSource(source as (typeof EXPECTATION_SOURCES)[number])).toBe(
        source,
      );
    }
  });

  it('reports escala layers as the weekly schedule so 0.1.12 apps keep working', () => {
    expect(toPublicExpectationSource('EMPLOYEE_SCHEDULE')).toBe('WEEKLY_SCHEDULE');
    expect(toPublicExpectationSource('SCHEDULE_OVERRIDE')).toBe('WEEKLY_SCHEDULE');
  });

  it('never answers a value outside the list of installed apps', () => {
    expect([...PUBLIC_EXPECTATION_SOURCES]).toEqual(DESKTOP_0_1_12_SOURCES);
    for (const source of EXPECTATION_SOURCES) {
      expect(DESKTOP_0_1_12_SOURCES).toContain(toPublicExpectationSource(source));
    }
  });
});
