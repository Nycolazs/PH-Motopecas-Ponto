/** Days nobody is expected to start: folga, holiday, closure, vacation, abono or atestado. */
const DAY_WITHOUT_WORK = new Set([
  'DAY_OFF',
  'HOLIDAY',
  'CLOSED',
  'VACATION',
  'ALLOWANCE',
  'MEDICAL_LEAVE',
]);

/**
 * "Não iniciados" in the Painel Operacional: no punch yet on a day the person should work —
 * the same rule as the "Ausentes" card, so someone on their folga is not counted.
 */
export function isNotStarted(employee: {
  workState: string | null;
  status: string | null;
}): boolean {
  return (
    employee.workState === 'NOT_STARTED' &&
    (employee.status === null || !DAY_WITHOUT_WORK.has(employee.status))
  );
}
