import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { PRODUCT_NAME } from '@ph-ponto/shared';

import type { ScheduleCell, TeamScheduleRow } from '../../../api/schedule-contracts.js';
import { formatDisplayName } from '../../../lib/format.js';
import {
  addDays,
  dayMonth,
  hoursLabel,
  minuteToTime,
  statusLabel,
  WEEKDAY_SHORT,
} from './schedule-ui.js';

export const SCHEDULE_PRINT_ROOT_ID = 'schedule-print-root';
const PRINTING_CLASS = 'printing-schedule';
/** Some platforms return from print() without firing `afterprint`. */
const PRINT_FALLBACK_MS = 60_000;

/** What a printed day says: the shift and lunch, or the word for folga, feriado, férias… */
export function printedCell(cell: ScheduleCell): { main: string; detail: string | null } {
  const change =
    cell.overrideReason === 'SWAP'
      ? 'troca'
      : cell.overrideReason === 'ADJUSTMENT'
        ? 'ajuste'
        : null;
  if (cell.status === 'WORK') {
    const lunch =
      cell.breakStartMinute !== null && cell.breakEndMinute !== null
        ? `almoço ${minuteToTime(cell.breakStartMinute)}–${minuteToTime(cell.breakEndMinute)}`
        : null;
    return {
      main: `${minuteToTime(cell.startMinute)}–${minuteToTime(cell.endMinute)}`,
      detail: [lunch, change].filter(Boolean).join(' · ') || null,
    };
  }
  const name = cell.status === 'HOLIDAY' ? cell.label : null;
  return {
    main: statusLabel(cell.status),
    detail: [name, change].filter(Boolean).join(' · ') || null,
  };
}

function fullDate(date: string): string {
  const [year, month, day] = date.split('-');
  return `${day}/${month}/${year}`;
}

interface TeamSchedulePrintProps {
  companyName: string;
  rows: TeamScheduleRow[];
  /** Mondays of the weeks to print, one page each. */
  weekStarts: string[];
  generatedAt: Date;
  /** Called once the print dialog has closed. */
  onDone: () => void;
}

/**
 * Printable escala (A4 landscape, one week per page) for the store's notice board or the
 * team's group. Rendered only while printing; the browser's dialog also saves it as a PDF.
 */
export function TeamSchedulePrint({
  companyName,
  rows,
  weekStarts,
  generatedAt,
  onDone,
}: TeamSchedulePrintProps): React.JSX.Element {
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add(PRINTING_CLASS);
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      root.classList.remove(PRINTING_CLASS);
      onDone();
    };
    window.addEventListener('afterprint', finish, { once: true });
    const fallback = window.setTimeout(finish, PRINT_FALLBACK_MS);
    window.print();
    return () => {
      window.removeEventListener('afterprint', finish);
      window.clearTimeout(fallback);
      root.classList.remove(PRINTING_CLASS);
    };
    // Prints once per mount: the sheet is mounted for one print and unmounted by onDone.
  }, []);

  const generated = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(generatedAt);

  return createPortal(
    <div id={SCHEDULE_PRINT_ROOT_ID} data-testid="schedule-print">
      {weekStarts.map((weekStart) => {
        const dates = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
        const first = rows[0];
        return (
          <section key={weekStart} className="schedule-print-page">
            <div className="schedule-print-title">
              <strong>Escala da equipe — {companyName}</strong>
              <span>
                Semana de {dayMonth(weekStart)} a {fullDate(addDays(weekStart, 6))}
              </span>
            </div>
            <table>
              <thead>
                <tr>
                  <th scope="col">Colaborador</th>
                  {dates.map((date) => {
                    const cell = first?.days.find((day) => day.businessDate === date);
                    return (
                      <th key={date} scope="col">
                        {cell ? WEEKDAY_SHORT[cell.weekday] : ''} {dayMonth(date)}
                      </th>
                    );
                  })}
                  <th scope="col">Horas</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const week = row.weeks.find((item) => item.weekStart === weekStart);
                  return (
                    <tr key={row.employeeId}>
                      <th scope="row">{formatDisplayName(row.name)}</th>
                      {dates.map((date) => {
                        const cell = row.days.find((day) => day.businessDate === date);
                        if (!cell) return <td key={date} />;
                        const printed = printedCell(cell);
                        return (
                          <td key={date} className={`schedule-print-${cell.status.toLowerCase()}`}>
                            <span className="schedule-print-main">{printed.main}</span>
                            {printed.detail && (
                              <span className="schedule-print-detail">{printed.detail}</span>
                            )}
                          </td>
                        );
                      })}
                      <td className="schedule-print-hours">
                        {week ? hoursLabel(week.plannedMinutes) : ''}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="schedule-print-footer">
              Gerado em {generated} · {PRODUCT_NAME}. Trocas combinadas depois disso não aparecem
              nesta folha.
            </p>
          </section>
        );
      })}
    </div>,
    document.body,
  );
}
