import type { ScheduleCell } from '../api/schedule-contracts.js';
import {
  dayMonth,
  hoursLabel,
  minuteToTime,
  statusLabel,
  WEEKDAY_LONG,
} from '../pages/admin/schedules/schedule-ui.js';

/** "12:00 às 13:00", or "—" when the day has no break. */
export function breakLabel(
  cell: Pick<ScheduleCell, 'breakStartMinute' | 'breakEndMinute'>,
): string {
  if (cell.breakStartMinute === null || cell.breakEndMinute === null) return '—';
  return `${minuteToTime(cell.breakStartMinute)} às ${minuteToTime(cell.breakEndMinute)}`;
}

/** The employee's days in plain words: start, break, end and hours, or the rest day. */
export function JourneyTable({
  days,
  caption,
  today,
}: {
  days: readonly ScheduleCell[];
  caption: string;
  today?: string;
}): React.JSX.Element {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm text-slate-800 dark:text-slate-100">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
            {['Dia', 'Entrada', 'Almoço / intervalo', 'Saída', 'Horas'].map((title) => (
              <th key={title} scope="col" className="px-2 py-2 font-semibold">
                {title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {days.map((day) => (
            <tr
              key={day.businessDate}
              className={`border-b border-slate-100 last:border-0 dark:border-slate-800 ${
                day.businessDate === today ? 'bg-blue-50 dark:bg-blue-950/40' : ''
              }`}
            >
              <th scope="row" className="whitespace-nowrap px-2 py-2 font-semibold">
                {WEEKDAY_LONG[day.weekday]}{' '}
                <span className="font-normal text-slate-500 dark:text-slate-400">
                  {dayMonth(day.businessDate)}
                  {day.businessDate === today ? ' · hoje' : ''}
                </span>
              </th>
              {day.status === 'WORK' ? (
                <>
                  <td className="px-2 py-2 font-semibold">{minuteToTime(day.startMinute)}</td>
                  <td className="whitespace-nowrap px-2 py-2">{breakLabel(day)}</td>
                  <td className="px-2 py-2 font-semibold">{minuteToTime(day.endMinute)}</td>
                  <td className="px-2 py-2">{hoursLabel(day.plannedMinutes)}</td>
                </>
              ) : (
                <td
                  colSpan={4}
                  className="px-2 py-2 font-semibold text-slate-600 dark:text-slate-300"
                >
                  {statusLabel(day.status)}
                  {day.label !== null && day.label !== '' ? ` — ${day.label}` : ''}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
