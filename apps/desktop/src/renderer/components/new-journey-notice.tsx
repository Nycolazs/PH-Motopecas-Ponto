import { useEffect, useState } from 'react';

import type { MySchedule } from '../api/schedule-contracts.js';
import { useAuth } from '../auth/use-auth.js';
import {
  READING_IDLE_TIMEOUT_MS,
  type ArmPostPunchLogout,
} from '../auth/use-post-punch-idle-logout.js';
import { useMySchedule } from '../lib/use-my-schedule.js';
import { addDays, dayMonth } from '../pages/admin/schedules/schedule-ui.js';
import { JourneyTable } from './journey-table.js';
import { Modal } from './modal.js';

/** A new escala is announced for this long after it starts (covers holidays and days off). */
const ANNOUNCE_FOR_DAYS = 30;

function seenKey(employeeId: string): string {
  return `ponto-journey-seen:${employeeId}`;
}

function wasSeen(employeeId: string, since: string): boolean {
  try {
    return window.localStorage.getItem(seenKey(employeeId)) === since;
  } catch {
    return false;
  }
}

function markSeen(employeeId: string, since: string): void {
  try {
    window.localStorage.setItem(seenKey(employeeId), since);
  } catch {
    // Without storage the notice only shows again after the next punch.
  }
}

/** Start date of the escala to announce, or null when there is nothing new to show. */
export function journeyToAnnounce(schedule: MySchedule | undefined): string | null {
  const since = schedule?.currentSince ?? null;
  if (schedule === undefined || since === null) return null;
  return addDays(since, ANNOUNCE_FOR_DAYS) >= schedule.from ? since : null;
}

/**
 * Right after a punch, shows the person's new work schedule until they confirm it with
 * "Entendi". It never opens before the punch, so it cannot get in the way of clocking in.
 */
export function NewJourneyNotice({
  employeeId,
  employeeName,
  punchedAt,
  extendSession,
}: {
  employeeId: string;
  /** Shown in the notice: several people punch on the same computer. */
  employeeName: string;
  /** Instant of the punch just registered, or null. */
  punchedAt: string | null;
  extendSession: ArmPostPunchLogout;
}): React.JSX.Element | null {
  const { logout } = useAuth();
  const schedule = useMySchedule();
  const [closedFor, setClosedFor] = useState<string | null>(null);
  const since = journeyToAnnounce(schedule.data);
  const isOpen =
    punchedAt !== null && punchedAt !== closedFor && since !== null && !wasSeen(employeeId, since);

  useEffect(() => {
    if (isOpen) extendSession(READING_IDLE_TIMEOUT_MS);
  }, [isOpen, extendSession]);

  if (!isOpen || schedule.data === undefined) return null;

  // On the shared desktop app, closing the notice always ends the session: the next person in
  // the queue must never find the punch button of the colleague who just left.
  const sharedComputer = window.phPonto?.auth !== undefined;
  // Only "Entendi" counts as read; closing any other way shows it again after the next punch.
  const close = (): void => {
    setClosedFor(punchedAt);
    if (sharedComputer) void logout();
  };
  const confirm = (): void => {
    markSeen(employeeId, since);
    close();
  };

  return (
    <Modal isOpen onClose={close} title="Sua nova jornada de trabalho" maxWidth="2xl">
      <p className="mb-1 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
        Ponto registrado com sucesso.
      </p>
      <p className="mb-3 text-sm text-slate-700 dark:text-slate-200">
        <strong>{employeeName}</strong>, sua jornada mudou a partir de{' '}
        <strong>{dayMonth(since)}</strong>. Estes são os seus próximos 7 dias:
      </p>
      <JourneyTable
        days={schedule.data.days.slice(0, 7)}
        caption="Nova jornada nos próximos 7 dias"
        today={schedule.data.from}
      />
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Para ver de novo, entre no aplicativo e clique em “Minha jornada” no menu.
        </p>
        <button type="button" className="primary-button" onClick={confirm}>
          {sharedComputer ? 'Entendi e sair' : 'Entendi'}
        </button>
      </div>
    </Modal>
  );
}
