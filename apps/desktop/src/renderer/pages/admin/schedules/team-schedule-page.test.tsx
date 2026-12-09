import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../../../auth/auth-context.js';
import { useAuth } from '../../../auth/use-auth.js';
import { ToastProvider } from '../../../components/toast-context.js';
import { adminSession, createBridge, jsonResponse } from '../../../test/fixtures.js';
import { TeamSchedulePage } from './team-schedule-page.js';
import { businessDateFromInstant } from '../../../lib/business-date.js';
import {
  addDays,
  dayMonth,
  hoursLabel,
  minuteToTime,
  mondayOf,
  timeToMinute,
} from './schedule-ui.js';

const EMPLOYEE_ID = 'b0b1a6b9-8d98-48db-be01-8a1d7b8ab75f';
const WEEKDAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];

function cell(date: string, index: number, rest: boolean) {
  return {
    businessDate: date,
    weekday: WEEKDAYS[index % 7],
    status: rest ? 'REST' : 'WORK',
    startMinute: rest ? null : 480,
    endMinute: rest ? null : 1020,
    breakStartMinute: rest ? null : 720,
    breakEndMinute: rest ? null : 780,
    plannedMinutes: rest ? 0 : 480,
    source: 'EMPLOYEE_SCHEDULE',
    label: null,
    overrideId: null,
    overrideReason: null,
  };
}

function team(from: string) {
  const days = Array.from({ length: 14 }, (_, index) =>
    cell(addDays(from, index), index, index % 7 >= 5),
  );
  return {
    from,
    to: addDays(from, 13),
    settings: { hasCollectiveAgreement: null, sundayRestEveryWeeks: 3, minimumStaff: 2 },
    regimeToday: 'CLT atual: 44 horas semanais, 1 folga',
    employees: [
      {
        employeeId: EMPLOYEE_ID,
        name: 'MARIA DAS DORES',
        login: 'maria',
        hasAvatar: false,
        hasOwnSchedule: false,
        ownScheduleFrom: null,
        days,
        weeks: [
          {
            weekStart: from,
            plannedMinutes: 2400,
            restDays: 2,
            weeklyLimitMinutes: 2400,
            regimeLabel: 'EC 141',
          },
        ],
        issues: [
          {
            code: 'NO_SUNDAY_REST',
            severity: 'ERROR',
            businessDate: from,
            message: 'Semana de teste: só 1 folga.',
          },
        ],
      },
    ],
    coverage: days.map((day, index) => ({
      businessDate: day.businessDate,
      working: index % 7 >= 5 ? 0 : 1,
      storeOpen: index % 7 < 6,
      belowMinimum: index % 7 < 5,
    })),
  };
}

function teamPreview(body: { effectiveDate: string; entries: { employeeId: string }[] }) {
  const monday = mondayOf(body.effectiveDate);
  return {
    effectiveDate: body.effectiveDate,
    employees: body.entries.map((entry) => ({
      employeeId: entry.employeeId,
      name: 'MARIA DAS DORES',
      days: Array.from({ length: 14 }, (_, index) =>
        cell(addDays(monday, index), index, index % 7 === 0 || index % 7 === 6),
      ),
      weeks: [
        {
          weekStart: monday,
          plannedMinutes: 2160,
          restDays: 2,
          weeklyLimitMinutes: 2400,
          regimeLabel: 'Transição EC 141: 42 horas semanais, 2 folgas',
        },
      ],
      issues: [],
    })),
    coverage: Array.from({ length: 14 }, (_, index) => ({
      businessDate: addDays(monday, index),
      working: index % 7 === 6 ? 0 : 1,
      storeOpen: index % 7 !== 6,
      belowMinimum: false,
    })),
  };
}

const STORE_HOURS = {
  items: [
    {
      id: 'c3a5a7d0-6a8b-4f43-9a8f-2d3e3f6b1a01',
      effectiveDate: '1970-01-01',
      note: null,
      createdAt: '2026-01-01T12:00:00.000Z',
      createdBy: { id: 'c3a5a7d0-6a8b-4f43-9a8f-2d3e3f6b1a02', name: 'Admin', login: 'admin' },
      days: WEEKDAYS.map((weekday) => ({
        weekday,
        isOpen: weekday !== 'SUNDAY',
        openingMinute: weekday === 'SUNDAY' ? null : 480,
        closingMinute: weekday === 'SUNDAY' ? null : weekday === 'SATURDAY' ? 720 : 1020,
        lunchEnabled: weekday !== 'SUNDAY' && weekday !== 'SATURDAY',
        lunchStartMinute: weekday !== 'SUNDAY' && weekday !== 'SATURDAY' ? 720 : null,
        lunchEndMinute: weekday !== 'SUNDAY' && weekday !== 'SATURDAY' ? 780 : null,
      })),
    },
  ],
  pagination: { page: 1, limit: 50, total: 1, totalPages: 1 },
};

function installFetch() {
  const calls: string[] = [];
  const bodies: Record<string, unknown> = {};
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation((input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      calls.push(`${init?.method ?? 'GET'} ${url}`);
      if (url.includes('/employee-schedules/team/preview')) {
        const body = JSON.parse(String(init?.body)) as Parameters<typeof teamPreview>[0];
        bodies.preview = body;
        return Promise.resolve(jsonResponse(teamPreview(body)));
      }
      if (url.includes('/employee-schedules/team/publish')) {
        bodies.publish = JSON.parse(String(init?.body));
        return Promise.resolve(jsonResponse({ batchId: 'x', versionIds: ['y'] }));
      }
      if (/\/schedules\?/.test(url)) {
        return Promise.resolve(jsonResponse(STORE_HOURS));
      }
      if (url.includes('/employee-schedules/team')) {
        const from = new URL(url).searchParams.get('from')!;
        return Promise.resolve(jsonResponse(team(from)));
      }
      if (url.includes('/preview')) {
        return Promise.resolve(
          jsonResponse({ effectiveDate: '2026-12-14', days: [], weeks: [], issues: [] }),
        );
      }
      return Promise.resolve(jsonResponse({}));
    }),
  );
  return Object.assign(calls, { bodies });
}

function AuthGate({ children }: { children: React.ReactNode }) {
  const { session } = useAuth();
  return session ? <>{children}</> : <div>Carregando sessão...</div>;
}

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <AuthGate>
            <MemoryRouter>
              <TeamSchedulePage />
            </MemoryRouter>
          </AuthGate>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe('schedule helpers', () => {
  it('converts times and formats hours', () => {
    expect(timeToMinute('08:30')).toBe(510);
    expect(timeToMinute('25:00')).toBeNull();
    expect(minuteToTime(1020)).toBe('17:00');
    expect(hoursLabel(2400)).toBe('40h');
    expect(hoursLabel(504)).toBe('8h24');
    expect(mondayOf('2026-12-20')).toBe('2026-12-14');
    expect(mondayOf('2026-12-14')).toBe('2026-12-14');
  });
});

describe('TeamSchedulePage', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'phPonto', {
      configurable: true,
      value: createBridge(adminSession),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('shows the week, the rest days, the coverage and what needs attention', async () => {
    installFetch();
    renderPage();
    expect(await screen.findByText('Maria das Dores')).toBeInTheDocument();
    expect(screen.getAllByText('Folga').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Pessoas trabalhando')).toBeInTheDocument();
    expect(screen.getByText('O que precisa de atenção')).toBeInTheDocument();
    expect(screen.getByText(/só 1 folga/)).toBeInTheDocument();
  });

  it('moves to the next week and opens the schedule editor', async () => {
    const calls = installFetch();
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Maria das Dores');
    await user.click(screen.getByRole('button', { name: 'Próxima semana' }));
    await waitFor(() =>
      expect(calls.filter((call) => call.includes('/employee-schedules/team'))).toHaveLength(2),
    );
    await user.click(screen.getByRole('button', { name: 'Montar escala' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Escala de Maria das Dores')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /Salvar escala/ })).toBeInTheDocument();
  });

  it('builds the whole team escala at once and publishes it in one request', async () => {
    const calls = installFetch();
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Maria das Dores');
    await user.click(screen.getAllByRole('button', { name: 'Montar escala da equipe' })[0]!);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Montar escala da equipe')).toBeInTheDocument();
    // Store hours pre-fill the shifts; Sunday plus a second day is the default model.
    expect(within(dialog).getByLabelText('Entrada — Segunda a sexta')).toHaveValue('08:00');
    expect(within(dialog).getByLabelText('Saída — Sábado')).toHaveValue('12:00');
    expect(within(dialog).getByRole('button', { name: /Domingo \+ 1 dia fixo/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await user.selectOptions(
      within(dialog).getByLabelText('2º dia de folga de Maria das Dores'),
      'WEDNESDAY',
    );
    expect(
      await within(dialog).findByText(/Todas as escalas estão dentro das regras/),
    ).toBeInTheDocument();
    expect(within(dialog).getByText('36h')).toBeInTheDocument();

    const preview = calls.bodies.preview as {
      effectiveDate: string;
      entries: {
        employeeId: string;
        weeks: { days: { weekday: string; isWorkday: boolean }[] }[];
      }[];
    };
    expect(preview.entries).toHaveLength(1);
    expect(
      preview.entries[0]!.weeks[0]!.days.filter((day) => !day.isWorkday).map((day) => day.weekday),
    ).toEqual(['WEDNESDAY', 'SUNDAY']);

    await user.click(
      within(dialog).getByRole('button', { name: 'Publicar escala de 1 colaborador' }),
    );
    await waitFor(() => expect(calls.bodies.publish).toBeDefined());
    expect(calls.bodies.publish).toMatchObject({
      effectiveDate: preview.effectiveDate,
      confirmIssues: false,
      entries: [{ employeeId: EMPLOYEE_ID }],
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('leaves people with an escala of their own out unless the admin ticks them', async () => {
    const calls = installFetch();
    vi.mocked(fetch).mockImplementation((input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      calls.push(`${init?.method ?? 'GET'} ${url}`);
      if (url.includes('/employee-schedules/team/preview')) {
        const body = JSON.parse(String(init?.body)) as Parameters<typeof teamPreview>[0];
        calls.bodies.preview = body;
        return Promise.resolve(jsonResponse(teamPreview(body)));
      }
      if (url.includes('/employee-schedules/team')) {
        const from = new URL(url).searchParams.get('from')!;
        const data = team(from);
        data.employees[0]!.hasOwnSchedule = true;
        return Promise.resolve(jsonResponse(data));
      }
      return Promise.resolve(jsonResponse(STORE_HOURS));
    });
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Maria das Dores');
    await user.click(screen.getAllByRole('button', { name: 'Montar escala da equipe' })[0]!);
    const dialog = await screen.findByRole('dialog');
    const include = within(dialog).getByLabelText('Incluir Maria das Dores');
    expect(include).not.toBeChecked();
    expect(within(dialog).getByText(/Já tem escala própria — mantida/)).toBeInTheDocument();
    expect(within(dialog).getByText('Marque pelo menos um colaborador.')).toBeInTheDocument();
    expect(
      within(dialog).getByRole('button', { name: 'Publicar escala de 0 colaboradores' }),
    ).toBeDisabled();
    await user.click(include);
    expect(within(dialog).getByText(/será substituída/)).toBeInTheDocument();
    expect(
      await within(dialog).findByRole('button', { name: 'Publicar escala de 1 colaborador' }),
    ).toBeInTheDocument();
  });

  it('asks again to accept the problems after the escala changes', async () => {
    const calls = installFetch();
    const base = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation((input: string | URL | Request, init?: RequestInit) => {
      if (String(input).includes('/employee-schedules/team/preview')) {
        const body = JSON.parse(String(init?.body)) as Parameters<typeof teamPreview>[0];
        calls.bodies.preview = body;
        const preview = teamPreview(body);
        preview.employees[0]!.issues = [
          {
            code: 'WEEKLY_HOURS_EXCEEDED',
            severity: 'ERROR',
            businessDate: body.effectiveDate,
            message: 'Passa do limite semanal.',
          },
        ] as never;
        return Promise.resolve(jsonResponse(preview));
      }
      return base(input, init);
    });
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Maria das Dores');
    await user.click(screen.getAllByRole('button', { name: 'Montar escala da equipe' })[0]!);
    const dialog = await screen.findByRole('dialog');
    const accept = await within(dialog).findByRole('checkbox', { name: /Entendo os problemas/ });
    const publish = within(dialog).getByRole('button', {
      name: 'Publicar escala de 1 colaborador',
    });
    expect(publish).toBeDisabled();
    await user.click(accept);
    await waitFor(() => expect(publish).toBeEnabled());

    await user.selectOptions(
      within(dialog).getByLabelText('2º dia de folga de Maria das Dores'),
      'THURSDAY',
    );
    expect(
      await within(dialog).findByRole('checkbox', { name: /Entendo os problemas/ }),
    ).not.toBeChecked();
    expect(publish).toBeDisabled();
  });

  it('prints this week and the next one for the notice board', async () => {
    installFetch();
    const print = vi.fn();
    vi.stubGlobal('print', print);
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Maria das Dores');
    await user.click(screen.getByRole('button', { name: 'Imprimir escala' }));

    const sheet = await screen.findByTestId('schedule-print');
    expect(print).toHaveBeenCalledTimes(1);
    expect(document.documentElement).toHaveClass('printing-schedule');
    const pages = sheet.querySelectorAll('section');
    expect(pages).toHaveLength(2);
    const monday = mondayOf(businessDateFromInstant());
    expect(
      within(sheet).getByText(new RegExp(`Semana de ${dayMonth(monday)}`)),
    ).toBeInTheDocument();
    expect(within(pages[0] as HTMLElement).getByText('Maria das Dores')).toBeInTheDocument();
    expect(within(pages[0] as HTMLElement).getAllByText('Folga')).toHaveLength(2);
    expect(within(pages[0] as HTMLElement).getAllByText('08:00–17:00')).toHaveLength(5);
    expect(within(pages[0] as HTMLElement).getAllByText('almoço 12:00–13:00')).toHaveLength(5);

    window.dispatchEvent(new Event('afterprint'));
    await waitFor(() => expect(screen.queryByTestId('schedule-print')).not.toBeInTheDocument());
    expect(document.documentElement).not.toHaveClass('printing-schedule');
  });
});
