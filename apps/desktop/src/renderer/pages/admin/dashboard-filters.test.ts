import { describe, expect, it } from 'vitest';

import { isNotStarted } from './dashboard-filters.js';

describe('isNotStarted', () => {
  it('counts people who should work today and have not punched yet', () => {
    expect(isNotStarted({ workState: 'NOT_STARTED', status: null })).toBe(true);
    expect(isNotStarted({ workState: 'NOT_STARTED', status: 'MISSING_HOURS' })).toBe(true);
  });

  it('leaves out folgas, holidays, vacations, abonos and atestados', () => {
    for (const status of [
      'DAY_OFF',
      'HOLIDAY',
      'CLOSED',
      'VACATION',
      'ALLOWANCE',
      'MEDICAL_LEAVE',
    ]) {
      expect(isNotStarted({ workState: 'NOT_STARTED', status })).toBe(false);
    }
  });

  it('leaves out anybody who already punched', () => {
    expect(isNotStarted({ workState: 'WORKING', status: null })).toBe(false);
    expect(isNotStarted({ workState: 'OFF_DUTY', status: 'NORMAL' })).toBe(false);
  });
});
