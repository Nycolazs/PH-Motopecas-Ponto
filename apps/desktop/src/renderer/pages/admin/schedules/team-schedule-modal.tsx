import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Info, Loader2, Shuffle, Users } from 'lucide-react';

import { ApiClientError } from '../../../api/client.js';
import type {
  ScheduleWeekday,
  TeamScheduleDraftInput,
  TeamScheduleRow,
} from '../../../api/schedule-contracts.js';
import { useApiClient } from '../../../auth/use-auth.js';
import { DateInput } from '../../../components/date-input.js';
import { Modal } from '../../../components/modal.js';
import { useToast } from '../../../components/toast-context.js';
import { businessDateFromInstant } from '../../../lib/business-date.js';
import { formatDisplayName } from '../../../lib/format.js';
import { addDays, dayMonth, hoursLabel, mondayOf, WEEKDAY_SHORT } from './schedule-ui.js';
import { IssueList } from './schedule-editor-modal.js';

/** Full names, so "Segunda-feira" is never read as "segunda folga". */
const WEEKDAY_FULL: Record<ScheduleWeekday, string> = {
  MONDAY: 'Segunda-feira',
  TUESDAY: 'Terça-feira',
  WEDNESDAY: 'Quarta-feira',
  THURSDAY: 'Quinta-feira',
  FRIDAY: 'Sexta-feira',
  SATURDAY: 'Sábado',
  SUNDAY: 'Domingo',
};
import {
  distributeRestDays,
  secondRestDayOptions,
  shiftDraftMinutes,
  teamMemberWeeks,
  type ExtraRestDays,
  type ShiftDraft,
  type TeamRestModel,
} from './team-schedule-plan.js';

export interface TeamScheduleModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Active employees as shown in the grid. */
  rows: readonly TeamScheduleRow[];
  minimumStaff: number;
  weekdayShift: ShiftDraft;
  /** The store's Saturday hours; null when it does not open on Saturday. */
  saturdayShift: ShiftDraft | null;
  /** First day to offer (e.g. the Monday of the 5x2 transition week). */
  suggestedDate?: string | undefined;
  /** False when the store hours could not be read: the shifts are a generic default. */
  storeHoursKnown?: boolean;
}

interface Member {
  included: boolean;
  extra: ExtraRestDays;
}

const MODELS: { id: TeamRestModel; title: string; text: string }[] = [
  {
    id: 'FIXED',
    title: 'Domingo + 1 dia fixo',
    text: 'Cada pessoa folga no domingo e em mais um dia, sempre o mesmo.',
  },
  {
    id: 'ROTATING',
    title: 'Domingo + 1 dia em rodízio',
    text: 'O segundo dia muda a cada semana (ciclo de 2 semanas).',
  },
  {
    id: 'WEEKEND',
    title: 'Sábado e domingo',
    text: 'Todos folgam no fim de semana (sem ninguém na loja no sábado).',
  },
];

function emptyShift(): ShiftDraft {
  return { start: '', end: '', breakStart: '', breakEnd: '' };
}

/**
 * "Montar escala da equipe": the same start date and hours for everybody, Sunday off plus a
 * second day spread by the system so the store stays covered. The administrator can move
 * anyone's day, sees hours, rules and coverage before saving, and publishes all at once.
 */
export function TeamScheduleModal({
  isOpen,
  onClose,
  rows,
  minimumStaff,
  weekdayShift: initialWeekdayShift,
  saturdayShift: initialSaturdayShift,
  suggestedDate,
  storeHoursKnown = true,
}: TeamScheduleModalProps): React.JSX.Element | null {
  const api = useApiClient();
  const toast = useToast();
  const queryClient = useQueryClient();
  const today = businessDateFromInstant();

  const [effectiveDate, setEffectiveDate] = useState(today);
  const [model, setModel] = useState<TeamRestModel>('FIXED');
  const [weekdayShift, setWeekdayShift] = useState<ShiftDraft>(initialWeekdayShift);
  const [saturdayOpen, setSaturdayOpen] = useState(initialSaturdayShift !== null);
  const [saturdayShift, setSaturdayShift] = useState<ShiftDraft>(
    initialSaturdayShift ?? emptyShift(),
  );
  const [members, setMembers] = useState<Record<string, Member>>({});
  const [note, setNote] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const restOptions = secondRestDayOptions(saturdayOpen);

  const redistribute = (
    current: Record<string, Member>,
    nextModel: TeamRestModel,
    nextSaturdayOpen: boolean,
  ): Record<string, Member> => {
    const included = rows.filter((row) => current[row.employeeId]?.included ?? true);
    const plan = distributeRestDays(
      included.map((row) => row.employeeId),
      { saturdayOpen: nextSaturdayOpen, minimumStaff, rotating: nextModel === 'ROTATING' },
    );
    return Object.fromEntries(
      rows.map((row) => [
        row.employeeId,
        {
          included: current[row.employeeId]?.included ?? true,
          extra: plan.get(row.employeeId) ?? current[row.employeeId]?.extra ?? ['MONDAY'],
        },
      ]),
    );
  };

  useEffect(() => {
    if (!isOpen) return;
    const nextMonday = mondayOf(today) === today ? today : addDays(mondayOf(today), 7);
    setEffectiveDate(
      suggestedDate !== undefined && suggestedDate >= today ? suggestedDate : nextMonday,
    );
    const startModel: TeamRestModel = initialSaturdayShift === null ? 'WEEKEND' : 'FIXED';
    setModel(startModel);
    setWeekdayShift(initialWeekdayShift);
    setSaturdayOpen(initialSaturdayShift !== null);
    setSaturdayShift(initialSaturdayShift ?? emptyShift());
    // People who already have their own escala are left out unless the admin ticks them, so a
    // schedule set by hand is never replaced by accident.
    const start: Record<string, Member> = Object.fromEntries(
      rows.map((row) => [
        row.employeeId,
        {
          included: !(row.hasOwnSchedule || row.ownScheduleFrom !== null),
          extra: ['MONDAY'] as ExtraRestDays,
        },
      ]),
    );
    setMembers(redistribute(start, startModel, initialSaturdayShift !== null));
    setNote('');
    setAcknowledged(false);
    setSaveError(null);
    // Reset only when the dialog opens.
  }, [isOpen]);

  const includedRows = rows.filter((row) => members[row.employeeId]?.included === true);

  const draft: TeamScheduleDraftInput = {
    effectiveDate,
    entries: includedRows.map((row) => ({
      employeeId: row.employeeId,
      weeks: teamMemberWeeks({
        model,
        extraRestDays: members[row.employeeId]?.extra ?? [],
        weekdayShift,
        saturdayShift: saturdayOpen ? saturdayShift : null,
      }),
    })),
  };
  const [debouncedDraft, setDebouncedDraft] = useState(draft);
  const draftKey = JSON.stringify(draft);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedDraft(draft), 400);
    // A confirmation covers the problems the admin saw: any change asks for it again.
    setAcknowledged(false);
    return () => window.clearTimeout(timer);
  }, [draftKey]);

  const preview = useQuery({
    queryKey: ['team-schedule-preview', debouncedDraft],
    queryFn: () => api.previewTeamSchedule(debouncedDraft),
    enabled:
      isOpen &&
      debouncedDraft.entries.length > 0 &&
      /^\d{4}-\d{2}-\d{2}$/.test(debouncedDraft.effectiveDate),
    retry: false,
    staleTime: 60_000,
  });
  const upToDate = JSON.stringify(debouncedDraft) === draftKey;
  const previewRows = new Map(
    (preview.data?.employees ?? []).map((row) => [row.employeeId, row] as const),
  );
  const errorsOf = (employeeId: string) =>
    previewRows.get(employeeId)?.issues.filter((issue) => issue.severity === 'ERROR') ?? [];
  const peopleWithErrors = includedRows.filter((row) => errorsOf(row.employeeId).length > 0);
  const warnings = includedRows.flatMap(
    (row) =>
      previewRows
        .get(row.employeeId)
        ?.issues.filter((issue) => issue.severity === 'WARNING')
        .map((issue) => `${formatDisplayName(row.name)}: ${issue.message}`) ?? [],
  );
  const previewError =
    preview.error instanceof ApiClientError
      ? preview.error.message
      : preview.error
        ? 'Não foi possível conferir a escala.'
        : null;

  const save = useMutation({
    mutationFn: () =>
      api.publishTeamSchedule({
        ...draft,
        note: note.trim() || null,
        confirmIssues: acknowledged,
      }),
    onSuccess: async () => {
      toast.success(
        `Escala de ${draft.entries.length} ${draft.entries.length === 1 ? 'colaborador publicada' : 'colaboradores publicada'} a partir de ${dayMonth(effectiveDate)}.`,
      );
      await queryClient.invalidateQueries({ queryKey: ['team-schedule'] });
      await queryClient.invalidateQueries({ queryKey: ['employee-schedule'] });
      onClose();
    },
    onError: (error) => {
      setSaveError(
        error instanceof ApiClientError ? error.message : 'Não foi possível publicar a escala.',
      );
    },
  });

  const shiftsValid =
    shiftDraftMinutes(weekdayShift) > 0 && (!saturdayOpen || shiftDraftMinutes(saturdayShift) > 0);
  const canSave =
    !save.isPending &&
    shiftsValid &&
    includedRows.length > 0 &&
    upToDate &&
    !preview.isFetching &&
    preview.data !== undefined &&
    (peopleWithErrors.length === 0 || acknowledged);

  const setMember = (employeeId: string, patch: Partial<Member>) =>
    setMembers((current) => ({
      ...current,
      [employeeId]: { ...current[employeeId]!, ...patch },
    }));

  const changeModel = (next: TeamRestModel) => {
    setModel(next);
    setMembers((current) => redistribute(current, next, saturdayOpen));
  };

  const changeSaturdayOpen = (open: boolean) => {
    setSaturdayOpen(open);
    if (open && shiftDraftMinutes(saturdayShift) === 0) {
      setSaturdayShift({ start: '08:00', end: '12:00', breakStart: '', breakEnd: '' });
    }
    // Closed on Saturday: Saturday and Sunday are the two rest days of everybody.
    const nextModel: TeamRestModel = !open ? 'WEEKEND' : model === 'WEEKEND' ? 'FIXED' : model;
    setModel(nextModel);
    setMembers((current) => redistribute(current, nextModel, open));
  };

  const weekCount = model === 'ROTATING' ? 2 : 1;
  const firstMonday = mondayOf(effectiveDate || today);
  const coverageWeeks = Array.from({ length: weekCount }, (_, week) =>
    Array.from({ length: 7 }, (_, offset) => addDays(firstMonday, week * 7 + offset)),
  );
  const sameStart = rows.filter(
    (row) => members[row.employeeId]?.included === true && row.ownScheduleFrom !== null,
  );

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Montar escala da equipe" maxWidth="4xl">
      <div className="space-y-5 text-sm">
        {/* 1. When */}
        <section className="grid gap-4 sm:grid-cols-[220px_1fr] sm:items-end">
          <label className="block">
            <span className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
              1. Vale a partir de
            </span>
            <DateInput value={effectiveDate} onChange={setEffectiveDate} min={today} />
          </label>
          <p className="flex items-start gap-2 rounded-lg bg-blue-50 p-3 text-xs text-blue-900 dark:bg-blue-950/40 dark:text-blue-200">
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {effectiveDate === suggestedDate && suggestedDate !== undefined
                ? `A escala 5x2 é obrigatória a partir de 15/12/2026, uma terça. Começar na segunda, ${dayMonth(suggestedDate)}, garante 2 folgas já na semana da mudança.`
                : 'O ponto já registrado não muda. A escala nova vale do dia escolhido em diante; até lá continua valendo a atual.'}
            </span>
          </p>
        </section>

        {/* 2. Hours */}
        <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
          <span className="mb-3 block font-semibold text-slate-700 dark:text-slate-200">
            2. Horário de trabalho
          </span>
          {!storeHoursKnown && (
            <p
              role="status"
              className="mb-3 flex items-start gap-2 rounded-lg bg-amber-50 p-2.5 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              Não foi possível ler o horário da loja. Confira a entrada, a saída e o almoço antes de
              publicar.
            </p>
          )}
          <div className="space-y-4">
            <ShiftFields legend="Segunda a sexta" shift={weekdayShift} onChange={setWeekdayShift} />
            <div>
              <label className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={saturdayOpen}
                  onChange={(event) => changeSaturdayOpen(event.target.checked)}
                />
                A loja abre no sábado
              </label>
              {saturdayOpen ? (
                <ShiftFields legend="Sábado" shift={saturdayShift} onChange={setSaturdayShift} />
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Sábado vira folga para todos.
                </p>
              )}
            </div>
          </div>
          {!shiftsValid && (
            <p role="alert" className="mt-2 text-xs font-semibold text-red-700 dark:text-red-300">
              Informe a entrada e a saída (a saída depois da entrada).
            </p>
          )}
        </section>

        {/* 3. Rest days */}
        <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-slate-700 dark:text-slate-200">3. Folgas</span>
            {model !== 'WEEKEND' && (
              <button
                type="button"
                onClick={() => setMembers((current) => redistribute(current, model, saturdayOpen))}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
                Distribuir automaticamente
              </button>
            )}
          </div>
          <div className="mb-4 grid gap-2 sm:grid-cols-3">
            {MODELS.filter((item) => saturdayOpen || item.id === 'WEEKEND').map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={model === item.id}
                onClick={() => changeModel(item.id)}
                className={`rounded-xl border p-3 text-left transition-colors hover:border-blue-400 ${model === item.id ? 'border-blue-500 ring-2 ring-blue-200 dark:ring-blue-900' : 'border-slate-200 dark:border-slate-700'}`}
              >
                <strong className="block text-slate-900 dark:text-white">{item.title}</strong>
                <span className="text-xs text-slate-500 dark:text-slate-400">{item.text}</span>
              </button>
            ))}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-xs">
              <thead>
                <tr className="text-left text-slate-500 dark:text-slate-400">
                  <th className="py-1.5 font-semibold">Colaborador</th>
                  {model !== 'WEEKEND' &&
                    Array.from({ length: weekCount }, (_, week) => (
                      <th key={week} className="py-1.5 font-semibold">
                        {weekCount > 1
                          ? `2º dia de folga — semana ${week + 1} (${dayMonth(addDays(firstMonday, week * 7))})`
                          : '2º dia de folga (além do domingo)'}
                      </th>
                    ))}
                  <th className="py-1.5 text-right font-semibold">Horas/semana</th>
                  <th className="py-1.5 text-right font-semibold">Regras</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const member = members[row.employeeId];
                  if (member === undefined) return null;
                  const name = formatDisplayName(row.name);
                  const previewRow = previewRows.get(row.employeeId);
                  const errors = errorsOf(row.employeeId);
                  return (
                    <tr
                      key={row.employeeId}
                      className={`border-t border-slate-100 dark:border-slate-800 ${member.included ? '' : 'opacity-60'}`}
                    >
                      <td className="py-1.5 pr-2">
                        <label className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-100">
                          <input
                            type="checkbox"
                            checked={member.included}
                            onChange={(event) =>
                              setMember(row.employeeId, { included: event.target.checked })
                            }
                            aria-label={`Incluir ${name}`}
                          />
                          <span className="truncate">{name}</span>
                        </label>
                        {(row.hasOwnSchedule || row.ownScheduleFrom !== null) && (
                          <span className="ml-6 block text-[11px] text-amber-700 dark:text-amber-300">
                            Já tem escala própria
                            {row.ownScheduleFrom !== null
                              ? ` a partir de ${dayMonth(row.ownScheduleFrom)}`
                              : ''}
                            {member.included ? ' — será substituída' : ' — mantida'}
                          </span>
                        )}
                      </td>
                      {model !== 'WEEKEND' &&
                        Array.from({ length: weekCount }, (_, week) => (
                          <td key={week} className="py-1.5 pr-2">
                            <select
                              aria-label={`2º dia de folga de ${name}${weekCount > 1 ? `, semana ${week + 1}` : ''}`}
                              disabled={!member.included}
                              value={member.extra[week] ?? member.extra[0] ?? 'MONDAY'}
                              onChange={(event) => {
                                const extra = [...member.extra];
                                extra[week] = event.target.value as ScheduleWeekday;
                                if (extra[0] === undefined) extra[0] = extra[week]!;
                                setMember(row.employeeId, { extra });
                              }}
                              className="w-full max-w-[11rem] rounded-lg border border-slate-300 bg-white px-2 py-1.5 dark:border-slate-600 dark:bg-slate-800"
                            >
                              {restOptions.map((weekday) => (
                                <option key={weekday} value={weekday}>
                                  {WEEKDAY_FULL[weekday]}
                                </option>
                              ))}
                            </select>
                          </td>
                        ))}
                      <td className="py-1.5 text-right font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                        {member.included && previewRow && upToDate
                          ? previewRow.weeks
                              .slice(0, weekCount)
                              .map((week) => hoursLabel(week.plannedMinutes))
                              .join(' / ')
                          : '—'}
                      </td>
                      <td className="py-1.5 text-right">
                        {member.included && previewRow && upToDate ? (
                          errors.length === 0 ? (
                            <CheckCircle2
                              className="ml-auto h-4 w-4 text-emerald-600"
                              aria-label="Dentro das regras"
                            />
                          ) : (
                            <span className="inline-flex items-center gap-1 font-semibold text-red-700 dark:text-red-300">
                              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                              {errors.length}
                            </span>
                          )
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* 4. Check */}
        <section
          className="rounded-xl border border-slate-200 p-4 dark:border-slate-700"
          aria-live="polite"
        >
          <span className="mb-2 block font-semibold text-slate-700 dark:text-slate-200">
            4. Conferência: pessoas na loja e regras de jornada
          </span>
          {includedRows.length === 0 && (
            <p className="flex items-center gap-2 text-slate-500">
              <Users className="h-4 w-4" aria-hidden="true" /> Marque pelo menos um colaborador.
            </p>
          )}
          {includedRows.length > 0 && (preview.isFetching || !upToDate) && (
            <p className="flex items-center gap-2 text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Conferindo…
            </p>
          )}
          {includedRows.length > 0 && !preview.isFetching && upToDate && previewError && (
            <p role="alert" className="flex items-start gap-2 text-red-700 dark:text-red-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              {previewError}
            </p>
          )}
          {includedRows.length > 0 && !preview.isFetching && upToDate && preview.data && (
            <div className="space-y-3">
              {coverageWeeks.map((dates, week) => (
                <div key={dates[0]} className="overflow-x-auto">
                  <table className="w-full min-w-[520px] text-center text-xs">
                    <caption className="mb-1 text-left text-xs text-slate-500 dark:text-slate-400">
                      Pessoas trabalhando
                      {weekCount > 1 ? ` — semana ${week + 1}` : ''} ({dayMonth(dates[0]!)} a{' '}
                      {dayMonth(dates[6]!)}), contando toda a equipe
                    </caption>
                    <thead>
                      <tr className="text-slate-500 dark:text-slate-400">
                        {dates.map((date) => {
                          const weekday = preview.data.employees[0]?.days.find(
                            (day) => day.businessDate === date,
                          )?.weekday;
                          return (
                            <th key={date} className="px-1 py-1 font-semibold">
                              {weekday ? WEEKDAY_SHORT[weekday] : ''}{' '}
                              <span className="font-normal">{dayMonth(date)}</span>
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        {dates.map((date) => {
                          const coverage = preview.data.coverage.find(
                            (item) => item.businessDate === date,
                          );
                          return (
                            <td
                              key={date}
                              className={`rounded px-1 py-1.5 text-sm font-bold tabular-nums ${coverage?.belowMinimum ? 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300' : 'text-slate-800 dark:text-slate-100'}`}
                              title={
                                coverage?.belowMinimum
                                  ? `Abaixo do mínimo de ${minimumStaff}`
                                  : undefined
                              }
                            >
                              {coverage === undefined ||
                              (coverage.storeOpen === false && coverage.working === 0)
                                ? '—'
                                : coverage.working}
                              {coverage?.belowMinimum && ' ⚠'}
                            </td>
                          );
                        })}
                      </tr>
                    </tbody>
                  </table>
                </div>
              ))}
              {peopleWithErrors.length === 0 && warnings.length === 0 && (
                <p className="flex items-center gap-2 font-semibold text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Todas as escalas estão
                  dentro das regras de jornada.
                </p>
              )}
              <IssueList
                title="Precisa corrigir"
                tone="error"
                items={peopleWithErrors.flatMap((row) =>
                  errorsOf(row.employeeId).map(
                    (issue) => `${formatDisplayName(row.name)}: ${issue.message}`,
                  ),
                )}
              />
              <IssueList title="Atenção" tone="warning" items={warnings} />
              {peopleWithErrors.length > 0 && (
                <label className="flex items-start gap-2 rounded-lg bg-red-50 p-3 text-xs text-red-900 dark:bg-red-950/40 dark:text-red-200">
                  <input
                    type="checkbox"
                    checked={acknowledged}
                    onChange={(event) => setAcknowledged(event.target.checked)}
                    className="mt-0.5"
                  />
                  Entendo os problemas acima e quero publicar mesmo assim (por exemplo, há acordo
                  com o sindicato que ainda não foi informado nas regras).
                </label>
              )}
            </div>
          )}
        </section>

        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
            Observação (opcional)
          </span>
          <input
            value={note}
            maxLength={240}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Ex.: Escala 5x2 combinada com a equipe em 11/12"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-600 dark:bg-slate-800"
          />
        </label>

        {sameStart.length > 0 && (
          <p className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {sameStart.length === 1
              ? '1 pessoa marcada já tem escala própria; ela será substituída pela nova a partir da data escolhida.'
              : `${sameStart.length} pessoas marcadas já têm escala própria; elas serão substituídas pela nova a partir da data escolhida.`}
          </p>
        )}

        {saveError && (
          <p
            role="alert"
            className="rounded-lg bg-red-50 p-3 text-red-800 dark:bg-red-950/40 dark:text-red-200"
          >
            {saveError}
          </p>
        )}

        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!canSave}
            onClick={() => {
              setSaveError(null);
              save.mutate();
            }}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {save.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Users className="h-4 w-4" aria-hidden="true" />
            )}
            {includedRows.length === 1
              ? 'Publicar escala de 1 colaborador'
              : `Publicar escala de ${includedRows.length} colaboradores`}
          </button>
        </div>
      </div>
    </Modal>
  );
}

function ShiftFields({
  legend,
  shift,
  onChange,
}: {
  legend: string;
  shift: ShiftDraft;
  onChange: (shift: ShiftDraft) => void;
}): React.JSX.Element {
  const minutes = shiftDraftMinutes(shift);
  return (
    <fieldset>
      <legend className="mb-1 text-xs font-semibold text-slate-700 dark:text-slate-200">
        {legend}
        {minutes > 0 && (
          <span className="ml-2 font-normal text-slate-500 dark:text-slate-400">
            {hoursLabel(minutes)} por dia
          </span>
        )}
      </legend>
      <div className="flex flex-wrap items-end gap-2">
        {(
          [
            ['start', 'Entrada'],
            ['end', 'Saída'],
            ['breakStart', 'Almoço de'],
            ['breakEnd', 'até'],
          ] as const
        ).map(([key, label]) => (
          <label key={key} className="block">
            <span className="mb-1 block text-xs text-slate-500 dark:text-slate-400">{label}</span>
            <input
              type="time"
              aria-label={`${label} — ${legend}`}
              value={shift[key]}
              onChange={(event) => onChange({ ...shift, [key]: event.target.value })}
              className="w-[7.5rem] rounded-lg border border-slate-300 bg-white px-2 py-1.5 tabular-nums dark:border-slate-600 dark:bg-slate-800"
            />
          </label>
        ))}
      </div>
    </fieldset>
  );
}
