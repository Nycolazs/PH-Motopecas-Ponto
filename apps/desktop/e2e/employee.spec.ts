import { BRAND } from '@ph-ponto/shared';
import { expect, test, type Page } from '@playwright/test';

test.use({ viewport: { width: 1366, height: 768 } });

const employeeSession = {
  accessToken: 'employee-access-token',
  accessTokenExpiresAt: '2026-08-14T23:59:59.000Z',
  user: {
    id: '8f876ef4-dff4-4d58-91bc-e964d75c03da',
    name: 'Marina Souza',
    login: 'marina.souza',
    role: 'EMPLOYEE' as const,
  },
};

const emptyChronology = {
  punches: [],
  integrityIssues: [],
  intervals: [],
  punchCount: 0,
  completedIntervalCount: 0,
  hasOpenInterval: false,
  isIncomplete: false,
  workedMilliseconds: 0,
  workedMinutes: 0,
};

const initialDay = {
  businessDate: '2026-08-14',
  isFinalized: false,
  status: null,
  workState: 'NOT_STARTED',
  expectedMinutes: 480,
  workedMinutes: 0,
  balanceMinutes: null,
  punchCount: 0,
  completedIntervalCount: 0,
  correctionCount: 0,
  expectationSource: 'WEEKLY_SCHEDULE',
  calendarStatus: null,
  exceptionName: null,
  chronology: emptyChronology,
};

const recordedAt = '2026-08-14T11:02:00.000Z';
const punchId = '4b933e0b-876f-4aac-b59e-c07c81260b20';
const punchedDay = {
  ...initialDay,
  workState: 'WORKING',
  punchCount: 1,
  chronology: {
    ...emptyChronology,
    punches: [
      {
        id: punchId,
        kind: 'CLOCK_IN',
        originalOccurredAt: recordedAt,
        effectiveOccurredAt: recordedAt,
        appliedAdjustmentCount: 0,
      },
    ],
    punchCount: 1,
    hasOpenInterval: true,
    isIncomplete: true,
  },
};

const periodTotals = {
  startDate: '2026-08-14',
  endDate: '2026-08-14',
  finalizedDayCount: 0,
  completeDayCount: 0,
  incompleteDayCount: 0,
  provisionalDayCount: 1,
  expectedMinutes: 0,
  workedMinutes: 0,
  balanceMinutes: 0,
  overtimeMinutes: 0,
  missingMinutes: 0,
  knownPartialWorkedMinutes: 0,
  punchCount: 1,
  correctionCount: 0,
  statusCounts: {
    normal: 0,
    overtime: 0,
    missingHours: 0,
    incomplete: 0,
    holiday: 0,
    dayOff: 0,
    closed: 0,
    vacation: 0,
  },
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript((session) => {
    let activeSession: typeof session | null = null;
    Object.defineProperty(window, 'phPonto', {
      configurable: true,
      value: {
        app: {
          getInfo: async () => ({
            productName: BRAND.productName,
            version: '0.1.0',
            platform: 'e2e',
            packaged: false,
          }),
        },
        auth: {
          restore: async () => ({ session: activeSession, persistence: 'ENCRYPTED' }),
          login: async (input: { login: string; password: string }) => {
            if (input.login !== 'marina.souza' || input.password !== 'SenhaSegura123!') {
              const error = new Error('Login ou senha inválidos.');
              Object.assign(error, { code: 'INVALID_CREDENTIALS', status: 401 });
              throw error;
            }
            activeSession = session;
            return { session: activeSession, persistence: 'ENCRYPTED' };
          },
          refresh: async () => ({ session: activeSession, persistence: 'ENCRYPTED' }),
          logout: async () => {
            activeSession = null;
            return {
              session: null,
              persistence: 'ENCRYPTED',
              remoteRevocation: 'CONFIRMED',
            };
          },
        },
      },
    });
  }, employeeSession);

  let currentDay = initialDay;
  await page.route(/^https?:\/\/(localhost|127\.0\.0\.1):3000\/.*/, async (route) => {
    const request = route.request();
    const url = new URL(request.url());

    if (url.pathname.includes('/avatar')) {
      await route.fulfill({ status: 404 });
      return;
    }

    expect(request.headers().authorization).toBe(`Bearer ${employeeSession.accessToken}`);

    if (url.pathname === '/attendance/today') {
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify(currentDay) });
      return;
    }

    if (url.pathname === '/attendance/monthly') {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          days: [],
          totals: { ...periodTotals, year: 2026, month: 8 },
        }),
      });
      return;
    }

    if (url.pathname === '/time-punches') {
      expect(request.method()).toBe('POST');
      expect(request.postData()).toBe('{}');
      expect(request.headers()['idempotency-key']).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
      );
      currentDay = punchedDay;
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          punch: {
            id: punchId,
            employeeId: employeeSession.user.id,
            occurredAt: recordedAt,
            effectiveOccurredAt: recordedAt,
            kind: 'CLOCK_IN',
            origin: 'EMPLOYEE',
            createdByAdminId: null,
            insertionReason: null,
            adjustmentSequence: 0,
            createdAt: recordedAt,
          },
          dailySummary: punchedDay,
          idempotencyKey: request.headers()['idempotency-key'],
        }),
      });
      return;
    }

    if (url.pathname === '/attendance/history') {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ days: [punchedDay], totals: periodTotals }),
      });
      return;
    }

    await route.abort('failed');
  });
});

async function loginEmployee(page: Page): Promise<void> {
  await page.goto('/#/');
  await expect(page).toHaveTitle(new RegExp(BRAND.productName));
  await expect(page.getByRole('heading', { name: 'Bater Ponto' })).toBeVisible();

  await page.getByLabel('Login').fill('marina.souza');
  await page.getByLabel('Senha', { exact: true }).fill('SenhaSegura123!');
  await page.getByRole('button', { name: 'Entrar' }).click();

  await expect(page.getByRole('heading', { name: 'Seu ponto de hoje' })).toBeVisible();
}

test('employee logs in, records an authoritative punch, and opens owned history', async ({
  page,
}, testInfo) => {
  await loginEmployee(page);
  await page.getByRole('button', { name: 'Bater ponto' }).click();

  await expect(page.getByText('Ponto registrado com sucesso')).toBeVisible();
  await expect(page.getByText('Horário oficial: 08:02')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('punch-success-light.png') });
  await page.getByRole('button', { name: 'Ativar modo escuro' }).click();
  await page.screenshot({ path: testInfo.outputPath('punch-success-dark.png') });
  await expect(page.getByRole('list', { name: 'Pontos registrados hoje' })).toContainText(
    'Entrada',
  );

  await page.getByRole('link', { name: 'Histórico' }).click();
  await expect(page.getByRole('heading', { name: 'Histórico de pontos' })).toBeVisible();
  await expect(page.getByRole('table')).toContainText('14 de ago. de 2026');
  await expect(page.getByRole('table')).toContainText('Trabalhando');
});

test('waits for punch confirmation and hides employee data even when remote logout is slow', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-08-14T12:00:00Z') });
  await loginEmployee(page);
  let confirmPunch!: () => void;
  const confirmation = new Promise<void>((resolve) => {
    confirmPunch = resolve;
  });
  await page.route('**/time-punches', async (route) => {
    await confirmation;
    await route.fallback();
  });
  await page.getByRole('button', { name: 'Bater ponto' }).click();
  await expect(page.getByRole('button', { name: 'Registrando ponto' })).toBeDisabled();
  await page.clock.runFor(15_000);
  await expect(page.getByRole('heading', { name: 'Seu ponto de hoje' })).toBeVisible();
  await expect(page.getByText('Ponto registrado com sucesso')).toHaveCount(0);

  confirmPunch();
  await expect(page.getByText('Ponto registrado com sucesso')).toBeVisible();
  await page.evaluate(() => {
    const bridge = window.phPonto;
    if (bridge === undefined) throw new Error('Missing test bridge');
    const logout = bridge.auth.logout;
    bridge.auth.logout = async () => {
      await new Promise<void>((resolve) => window.setTimeout(resolve, 60_000));
      return logout();
    };
  });
  await page.clock.runFor(10_000);
  await expect(page.getByRole('heading', { name: 'Bater Ponto' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Pontos registrados hoje' })).toHaveCount(0);
});

test('logs out after ten idle seconds following a punch, including in history', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-08-14T12:00:00Z') });
  await loginEmployee(page);
  await page.clock.runFor(15_000);
  await expect(page.getByRole('heading', { name: 'Seu ponto de hoje' })).toBeVisible();

  await page.getByRole('button', { name: 'Bater ponto' }).click();
  await expect(page.getByText('Ponto registrado com sucesso')).toBeVisible();
  await expect(
    page.getByText('Sua sessão será encerrada após 10 segundos sem atividade.'),
  ).toBeVisible();
  await page.clock.runFor(9_000);
  await expect(page.getByRole('heading', { name: 'Seu ponto de hoje' })).toBeVisible();

  await page.getByRole('link', { name: 'Histórico' }).click();
  await expect(page.getByRole('heading', { name: 'Histórico de pontos' })).toBeVisible();
  await page.clock.runFor(9_000);
  await expect(page.getByRole('heading', { name: 'Histórico de pontos' })).toBeVisible();
  await page.keyboard.press('Tab');
  await page.clock.runFor(9_000);
  await expect(page.getByRole('heading', { name: 'Histórico de pontos' })).toBeVisible();
  await page.clock.runFor(1_000);
  await expect(page.getByRole('heading', { name: 'Bater Ponto' })).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(0);
  await expect(page.getByLabel('Login')).toHaveValue('');
  await expect(page.getByLabel('Senha', { exact: true })).toHaveValue('');

  // A new login starts unarmed even though today's punch already exists on the server.
  await loginEmployee(page);
  await page.clock.runFor(15_000);
  await expect(page.getByRole('heading', { name: 'Seu ponto de hoje' })).toBeVisible();
});

test('keeps the session after an unconfirmed punch and arms logout on a successful retry', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-08-14T12:00:00Z') });
  await loginEmployee(page);
  const punchRoute = '**/time-punches';
  await page.route(punchRoute, (route) => route.abort('failed'));
  await page.getByRole('button', { name: 'Bater ponto' }).click();
  await expect(page.getByText('Ponto registrado com sucesso')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Bater ponto' })).toBeEnabled();
  await page.clock.runFor(15_000);
  await expect(page.getByRole('heading', { name: 'Seu ponto de hoje' })).toBeVisible();

  await page.unroute(punchRoute);
  await page.getByRole('button', { name: 'Bater ponto' }).click();
  await expect(page.getByText('Ponto registrado com sucesso')).toBeVisible();
  await page.clock.runFor(10_000);
  await expect(page.getByRole('heading', { name: 'Bater Ponto' })).toBeVisible();
});

test('shows the new journey right after the punch and keeps it in the menu', async ({
  page,
}, testInfo) => {
  const weekdays = ['FRIDAY', 'SATURDAY', 'SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY'];
  const days = weekdays.map((weekday, index) => {
    const rest = weekday === 'SUNDAY' || weekday === 'WEDNESDAY';
    const saturday = weekday === 'SATURDAY';
    return {
      businessDate: `2026-08-${14 + index}`,
      weekday,
      status: rest ? 'REST' : 'WORK',
      startMinute: rest ? null : saturday ? 480 : 450,
      endMinute: rest ? null : saturday ? 840 : 1020,
      breakStartMinute: rest ? null : saturday ? 645 : 720,
      breakEndMinute: rest ? null : saturday ? 660 : 780,
      plannedMinutes: rest ? 0 : saturday ? 345 : 510,
      source: 'EMPLOYEE_SCHEDULE',
      label: null,
      overrideId: null,
      overrideReason: null,
    };
  });
  await page.route('**/employee-schedules/me', (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        from: '2026-08-14',
        to: '2026-08-20',
        hasOwnSchedule: true,
        currentSince: '2026-08-14',
        days,
        weeks: [],
        nextChange: null,
      }),
    }),
  );
  await loginEmployee(page);
  await expect(page.getByText('Minha jornada nos próximos dias')).toBeVisible();
  await page.waitForTimeout(700);
  await page.screenshot({ path: testInfo.outputPath('home.png') });

  await page.getByRole('button', { name: 'Bater ponto' }).click();
  const notice = page.getByRole('dialog', { name: 'Sua nova jornada de trabalho' });
  await expect(notice).toBeVisible();
  await expect(notice.getByRole('button', { name: 'Entendi e sair' })).toBeInViewport();
  await page.waitForTimeout(700);
  await page.screenshot({ path: testInfo.outputPath('notice.png') });
  await notice.getByRole('button', { name: 'Entendi e sair' }).click();

  // The computer is free for the next person; the same person no longer gets the notice.
  await expect(page.getByRole('heading', { name: 'Bater Ponto' })).toBeVisible();
  await loginEmployee(page);
  await page.getByRole('button', { name: 'Bater ponto' }).click();
  await expect(page.getByText('Ponto registrado com sucesso')).toBeVisible();
  await expect(notice).toHaveCount(0);
  await page.waitForTimeout(700);
  await page.screenshot({ path: testInfo.outputPath('confirmed.png') });

  await page.getByRole('link', { name: 'Minha jornada' }).click();
  await expect(page.getByRole('heading', { name: 'Minha jornada' })).toBeVisible();
  await expect(page.getByRole('table').first()).toContainText('12:00 às 13:00');
  await page.waitForTimeout(700);
  await page.screenshot({ path: testInfo.outputPath('journey.png') });
});
