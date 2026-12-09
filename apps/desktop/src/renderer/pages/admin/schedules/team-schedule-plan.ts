import { suggestRestDays } from '@ph-ponto/shared';

import type {
  ScheduleWeekday,
  ShiftInput,
  TeamScheduleDraftInput,
} from '../../../api/schedule-contracts.js';
import { timeToMinute, WEEKDAY_ORDER } from './schedule-ui.js';

/** How the team rests: Sunday plus a fixed day, Sunday plus a 2-week rotation, or weekends. */
export type TeamRestModel = 'FIXED' | 'ROTATING' | 'WEEKEND';

export interface ShiftDraft {
  start: string;
  end: string;
  breakStart: string;
  breakEnd: string;
}

/** Second day off of one person, per cycle week (one entry, or two when rotating). */
export type ExtraRestDays = ScheduleWeekday[];

/** Days that can be the second day off: every weekday except Sunday, plus Saturday when open. */
export function secondRestDayOptions(saturdayOpen: boolean): ScheduleWeekday[] {
  return WEEKDAY_ORDER.filter(
    (weekday) => weekday !== 'SUNDAY' && (saturdayOpen || weekday !== 'SATURDAY'),
  );
}

/**
 * Spreads the second day off so the store keeps the same number of people every open day
 * (balanced, never below the company minimum when it can be avoided). In a rotation the
 * second week moves each person's day half a week ahead (Monday ↔ Thursday, Tuesday ↔ Friday,
 * Wednesday ↔ Saturday), which keeps both weeks balanced and alternates who gets Saturday.
 */
export function distributeRestDays(
  employeeIds: readonly string[],
  options: { saturdayOpen: boolean; minimumStaff: number; rotating: boolean },
): Map<string, ExtraRestDays> {
  const open = secondRestDayOptions(options.saturdayOpen);
  const result = new Map<string, ExtraRestDays>();
  if (employeeIds.length === 0) return result;
  let suggestions: { employeeId: string; extraRestDays: ScheduleWeekday[] }[];
  try {
    suggestions = suggestRestDays({
      employeeIds,
      openWeekdays: open,
      sharedRestWeekdays: [],
      minimumStaff: options.minimumStaff,
      rotate: false,
    });
  } catch {
    // Too few people for the minimum: still spread evenly; the preview shows the gap.
    suggestions = employeeIds.map((employeeId, index) => ({
      employeeId,
      extraRestDays: [open[index % open.length]!],
    }));
  }
  for (const suggestion of suggestions) {
    const first = suggestion.extraRestDays[0]!;
    if (!options.rotating) {
      result.set(suggestion.employeeId, [first]);
      continue;
    }
    const second = open[(open.indexOf(first) + Math.floor(open.length / 2)) % open.length]!;
    result.set(suggestion.employeeId, [first, second]);
  }
  return result;
}

function shiftInput(shift: ShiftDraft): ShiftInput {
  const breakStart = timeToMinute(shift.breakStart);
  const breakEnd = timeToMinute(shift.breakEnd);
  return {
    isWorkday: true,
    startMinute: timeToMinute(shift.start),
    endMinute: timeToMinute(shift.end),
    breakStartMinute: breakStart !== null && breakEnd !== null ? breakStart : null,
    breakEndMinute: breakStart !== null && breakEnd !== null ? breakEnd : null,
  };
}

/** The weeks of one person's escala, ready for the API. */
export function teamMemberWeeks(input: {
  model: TeamRestModel;
  extraRestDays: ExtraRestDays;
  weekdayShift: ShiftDraft;
  saturdayShift: ShiftDraft | null;
}): NonNullable<TeamScheduleDraftInput['entries'][number]['weeks']> {
  const weekCount = input.model === 'ROTATING' ? 2 : 1;
  return Array.from({ length: weekCount }, (_, week) => {
    const rest = new Set<ScheduleWeekday>(['SUNDAY']);
    if (input.model === 'WEEKEND' || input.saturdayShift === null) rest.add('SATURDAY');
    if (input.model !== 'WEEKEND') {
      const extra = input.extraRestDays[week] ?? input.extraRestDays[0];
      if (extra !== undefined) rest.add(extra);
    }
    return {
      days: WEEKDAY_ORDER.map((weekday) => {
        if (rest.has(weekday)) return { weekday, isWorkday: false };
        const shift = weekday === 'SATURDAY' ? input.saturdayShift! : input.weekdayShift;
        return { weekday, ...shiftInput(shift) };
      }),
    };
  });
}

/** Minutes of one shift, lunch excluded (0 when the times are incomplete). */
export function shiftDraftMinutes(shift: ShiftDraft): number {
  const start = timeToMinute(shift.start);
  const end = timeToMinute(shift.end);
  if (start === null || end === null || end <= start) return 0;
  const breakStart = timeToMinute(shift.breakStart);
  const breakEnd = timeToMinute(shift.breakEnd);
  const pause =
    breakStart !== null && breakEnd !== null && breakEnd > breakStart ? breakEnd - breakStart : 0;
  return end - start - pause;
}

interface StoreDay {
  weekday: ScheduleWeekday;
  isOpen: boolean;
  openingMinute: number | null;
  closingMinute: number | null;
  lunchEnabled: boolean;
  lunchStartMinute: number | null;
  lunchEndMinute: number | null;
}

/** 480 → "08:00" (empty for null). */
function clock(minute: number | null): string {
  if (minute === null) return '';
  return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
}

function shiftOfStoreDay(day: StoreDay | undefined): ShiftDraft | null {
  if (day === undefined || !day.isOpen) return null;
  return {
    start: clock(day.openingMinute),
    end: clock(day.closingMinute),
    breakStart: day.lunchEnabled ? clock(day.lunchStartMinute) : '',
    breakEnd: day.lunchEnabled ? clock(day.lunchEndMinute) : '',
  };
}

export const STANDARD_WEEKDAY_SHIFT: ShiftDraft = {
  start: '08:00',
  end: '17:00',
  breakStart: '12:00',
  breakEnd: '13:00',
};

/**
 * Default hours for the team escala: the store's hours in effect on the start date (the
 * first open weekday for Monday–Friday, Saturday as registered or null when closed).
 */
export function storeShifts(
  versions: readonly { effectiveDate: string; days: readonly StoreDay[] }[],
  onDate: string,
): { weekdayShift: ShiftDraft; saturdayShift: ShiftDraft | null } {
  const version = [...versions]
    .filter((item) => item.effectiveDate <= onDate)
    .sort((left, right) => right.effectiveDate.localeCompare(left.effectiveDate))[0];
  if (version === undefined) {
    return {
      weekdayShift: STANDARD_WEEKDAY_SHIFT,
      saturdayShift: { start: '08:00', end: '12:00', breakStart: '', breakEnd: '' },
    };
  }
  const weekday = (['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'] as const)
    .map((name) => shiftOfStoreDay(version.days.find((day) => day.weekday === name)))
    .find((shift) => shift !== null);
  return {
    weekdayShift: weekday ?? STANDARD_WEEKDAY_SHIFT,
    saturdayShift: shiftOfStoreDay(version.days.find((day) => day.weekday === 'SATURDAY')),
  };
}
