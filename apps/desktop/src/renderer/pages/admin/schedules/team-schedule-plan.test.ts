import { describe, expect, it } from 'vitest';

import {
  distributeRestDays,
  secondRestDayOptions,
  storeShifts,
  STANDARD_WEEKDAY_SHIFT,
  teamMemberWeeks,
} from './team-schedule-plan.js';

const SATURDAY_SHIFT = { start: '08:00', end: '12:00', breakStart: '', breakEnd: '' };

function countByDay(plan: Map<string, string[]>, week: number): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const days of plan.values()) {
    const day = days[week]!;
    counts[day] = (counts[day] ?? 0) + 1;
  }
  return counts;
}

describe('distributeRestDays', () => {
  const team = Array.from({ length: 13 }, (_, index) => `employee-${index}`);

  it('spreads the second day off evenly over Monday to Saturday', () => {
    const plan = distributeRestDays(team, { saturdayOpen: true, minimumStaff: 1, rotating: false });
    expect(plan.size).toBe(13);
    const counts = Object.values(countByDay(plan, 0));
    expect(counts).toHaveLength(6);
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
    for (const days of plan.values()) expect(days).toHaveLength(1);
  });

  it('never offers Sunday, and leaves Saturday out when the store is closed', () => {
    expect(secondRestDayOptions(true)).not.toContain('SUNDAY');
    expect(secondRestDayOptions(false)).toEqual([
      'MONDAY',
      'TUESDAY',
      'WEDNESDAY',
      'THURSDAY',
      'FRIDAY',
    ]);
    const plan = distributeRestDays(team, {
      saturdayOpen: false,
      minimumStaff: 1,
      rotating: false,
    });
    expect([...plan.values()].flat()).not.toContain('SATURDAY');
  });

  it('rotates half a week ahead in the second week, keeping both weeks balanced', () => {
    const plan = distributeRestDays(team, { saturdayOpen: true, minimumStaff: 1, rotating: true });
    for (const days of plan.values()) {
      expect(days).toHaveLength(2);
      expect(days[0]).not.toBe(days[1]);
    }
    expect(plan.get('employee-0')).toEqual(['MONDAY', 'THURSDAY']);
    expect(plan.get('employee-5')).toEqual(['SATURDAY', 'WEDNESDAY']);
    const second = Object.values(countByDay(plan, 1));
    expect(Math.max(...second) - Math.min(...second)).toBeLessThanOrEqual(1);
  });

  it('still gives everybody a day when the minimum cannot be met', () => {
    const plan = distributeRestDays(['a', 'b'], {
      saturdayOpen: true,
      minimumStaff: 5,
      rotating: false,
    });
    expect(plan.get('a')).toHaveLength(1);
    expect(plan.get('b')).toHaveLength(1);
  });
});

describe('teamMemberWeeks', () => {
  it('builds Sunday plus the chosen day off, with the Saturday hours on Saturday', () => {
    const [week, ...rest] = teamMemberWeeks({
      model: 'FIXED',
      extraRestDays: ['WEDNESDAY'],
      weekdayShift: STANDARD_WEEKDAY_SHIFT,
      saturdayShift: SATURDAY_SHIFT,
    });
    expect(rest).toHaveLength(0);
    const off = week!.days.filter((day) => !day.isWorkday).map((day) => day.weekday);
    expect(off).toEqual(['WEDNESDAY', 'SUNDAY']);
    expect(week!.days.find((day) => day.weekday === 'MONDAY')).toEqual({
      weekday: 'MONDAY',
      isWorkday: true,
      startMinute: 480,
      endMinute: 1020,
      breakStartMinute: 720,
      breakEndMinute: 780,
    });
    expect(week!.days.find((day) => day.weekday === 'SATURDAY')).toEqual({
      weekday: 'SATURDAY',
      isWorkday: true,
      startMinute: 480,
      endMinute: 720,
      breakStartMinute: null,
      breakEndMinute: null,
    });
  });

  it('makes a two-week cycle when rotating', () => {
    const weeks = teamMemberWeeks({
      model: 'ROTATING',
      extraRestDays: ['SATURDAY', 'WEDNESDAY'],
      weekdayShift: STANDARD_WEEKDAY_SHIFT,
      saturdayShift: SATURDAY_SHIFT,
    });
    expect(weeks).toHaveLength(2);
    const restOf = (index: number) =>
      weeks[index]!.days.filter((day) => !day.isWorkday).map((day) => day.weekday);
    expect(restOf(0)).toEqual(['SATURDAY', 'SUNDAY']);
    expect(restOf(1)).toEqual(['WEDNESDAY', 'SUNDAY']);
  });

  it('gives exactly Saturday and Sunday off in the weekend model', () => {
    const [week] = teamMemberWeeks({
      model: 'WEEKEND',
      extraRestDays: ['MONDAY'],
      weekdayShift: STANDARD_WEEKDAY_SHIFT,
      saturdayShift: null,
    });
    expect(week!.days.filter((day) => !day.isWorkday).map((day) => day.weekday)).toEqual([
      'SATURDAY',
      'SUNDAY',
    ]);
  });
});

describe('storeShifts', () => {
  const day = (weekday: string, open: boolean, from = 480, to = 1020, lunch = true) => ({
    weekday: weekday as 'MONDAY',
    isOpen: open,
    openingMinute: open ? from : null,
    closingMinute: open ? to : null,
    lunchEnabled: open && lunch,
    lunchStartMinute: open && lunch ? 720 : null,
    lunchEndMinute: open && lunch ? 780 : null,
  });

  it('uses the store hours in effect on the start date', () => {
    const versions = [
      {
        effectiveDate: '1970-01-01',
        days: [day('MONDAY', true), day('SATURDAY', true, 480, 720, false), day('SUNDAY', false)],
      },
      {
        effectiveDate: '2027-03-01',
        days: [day('MONDAY', true, 540, 1080), day('SATURDAY', false), day('SUNDAY', false)],
      },
    ];
    expect(storeShifts(versions, '2026-12-14')).toEqual({
      weekdayShift: STANDARD_WEEKDAY_SHIFT,
      saturdayShift: SATURDAY_SHIFT,
    });
    expect(storeShifts(versions, '2027-03-01')).toEqual({
      weekdayShift: { start: '09:00', end: '18:00', breakStart: '12:00', breakEnd: '13:00' },
      saturdayShift: null,
    });
  });

  it('falls back to 08:00–17:00 and Saturday morning without store hours', () => {
    expect(storeShifts([], '2026-12-14')).toEqual({
      weekdayShift: STANDARD_WEEKDAY_SHIFT,
      saturdayShift: SATURDAY_SHIFT,
    });
  });
});
