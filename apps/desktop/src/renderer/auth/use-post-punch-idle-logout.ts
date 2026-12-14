import { useCallback, useEffect, useRef } from 'react';

const IDLE_TIMEOUT_MS = 10_000;
/** While a notice that must be read (the new work schedule) is open after a punch. */
export const READING_IDLE_TIMEOUT_MS = 20_000;

/** Starts the countdown, or restarts it with another idle time. */
export type ArmPostPunchLogout = (idleTimeoutMs?: number) => void;

const ACTIVITY_EVENTS = [
  'click',
  'pointerdown',
  'pointermove',
  'keydown',
  'wheel',
  'touchstart',
  'input',
];

export function usePostPunchIdleLogout(enabled: boolean, onIdle: () => void): ArmPostPunchLogout {
  const armRef = useRef<ArmPostPunchLogout | null>(null);

  useEffect(() => {
    if (!enabled) return;

    let deadline: number | null = null;
    let timer: number | undefined;
    let idleTimeout = IDLE_TIMEOUT_MS;

    const checkDeadline = (): void => {
      window.clearTimeout(timer);
      timer = undefined;
      if (deadline === null) return;

      const remaining = deadline - Date.now();
      if (remaining > 0) {
        timer = window.setTimeout(checkDeadline, remaining);
        return;
      }

      deadline = null;
      onIdle();
    };

    const arm = (): void => {
      deadline = Date.now() + idleTimeout;
      // A shorter time than the pending one must not wait for the old timer.
      checkDeadline();
    };

    const start = (idleTimeoutMs = IDLE_TIMEOUT_MS): void => {
      idleTimeout = idleTimeoutMs;
      arm();
    };

    const recordActivity = (): void => {
      if (deadline === null) return;
      // A suspended renderer must expire before a returning user's first interaction.
      if (Date.now() >= deadline) checkDeadline();
      else arm();
    };

    armRef.current = start;
    for (const event of ACTIVITY_EVENTS) {
      window.addEventListener(event, recordActivity, { capture: true, passive: true });
    }
    window.addEventListener('focus', checkDeadline);
    document.addEventListener('visibilitychange', checkDeadline);

    return () => {
      armRef.current = null;
      window.clearTimeout(timer);
      for (const event of ACTIVITY_EVENTS) {
        window.removeEventListener(event, recordActivity, true);
      }
      window.removeEventListener('focus', checkDeadline);
      document.removeEventListener('visibilitychange', checkDeadline);
    };
  }, [enabled, onIdle]);

  return useCallback((idleTimeoutMs) => armRef.current?.(idleTimeoutMs), []);
}
