import { useQuery } from '@tanstack/react-query';
import { LoaderCircle } from 'lucide-react';

import type { ScheduleCell } from '../api/schedule-contracts.js';
import { useApiClient } from '../auth/use-auth.js';
import { FeedbackPanel } from '../components/feedback-panel.js';
import { JourneyTable } from '../components/journey-table.js';
import { HelpHint } from '../help/help-hint.js';
import { addDays, dayMonth, hoursLabel, mondayOf } from './admin/schedules/schedule-ui.js';

export function groupByWeek(
  days: readonly ScheduleCell[],
): { weekStart: string; days: ScheduleCell[] }[] {
  const weeks = new Map<string, ScheduleCell[]>();
  for (const day of days) {
    const weekStart = mondayOf(day.businessDate);
    weeks.set(weekStart, [...(weeks.get(weekStart) ?? []), day]);
  }
  return [...weeks].map(([weekStart, weekDays]) => ({ weekStart, days: weekDays }));
}

const CARD =
  'mt-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900';
const TITLE = 'mb-2 text-sm font-bold text-slate-900 dark:text-white';

/** "Minha jornada": start, break, end and rest days of the signed-in employee. */
export function MyJourneyPage(): React.JSX.Element {
  const api = useApiClient();
  const schedule = useQuery({ queryKey: ['my-schedule'], queryFn: () => api.getMySchedule() });

  if (schedule.isPending) {
    return (
      <div className="page-loading" aria-live="polite" aria-busy="true">
        <LoaderCircle className="spin" aria-hidden="true" />
        <p>Carregando sua jornada…</p>
      </div>
    );
  }
  if (schedule.isError) {
    return <FeedbackPanel error={schedule.error} onRetry={() => void schedule.refetch()} />;
  }

  const { currentSince, days, from, nextChange, weeks } = schedule.data;
  const plannedByWeek = new Map(weeks.map((week) => [week.weekStart, week.plannedMinutes]));
  return (
    <div className="employee-page">
      <div className="flex items-center gap-2">
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
          Minha jornada
        </h1>
        <HelpHint article="bater-ponto" section="minha-escala" title="Minha jornada">
          Seus horários de entrada, almoço e saída e as suas folgas. Só o administrador pode mudar a
          escala.
        </HelpHint>
      </div>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
        {currentSince === null
          ? 'Você segue o horário da empresa.'
          : `Escala em vigor desde ${dayMonth(currentSince)}.`}
      </p>
      {groupByWeek(days).map((week) => {
        const planned = plannedByWeek.get(week.weekStart);
        const title = `Semana de ${dayMonth(week.weekStart)} a ${dayMonth(addDays(week.weekStart, 6))}`;
        return (
          <section key={week.weekStart} className={CARD}>
            <h2 className={TITLE}>
              {title}
              {planned === undefined ? '' : ` · ${hoursLabel(planned)} na semana`}
            </h2>
            <JourneyTable days={week.days} caption={title} today={from} />
          </section>
        );
      })}
      {nextChange !== null && (
        <section className={CARD}>
          <h2 className={TITLE}>
            Sua jornada muda a partir de {dayMonth(nextChange.effectiveDate)}
          </h2>
          <JourneyTable days={nextChange.days} caption="Primeira semana da nova jornada" />
        </section>
      )}
    </div>
  );
}
