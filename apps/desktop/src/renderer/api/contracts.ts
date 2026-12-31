import { z } from 'zod';
import { uuidSchema } from '@ph-ponto/shared';

export const authUserSchema = z
  .object({
    id: uuidSchema,
    name: z.string().trim().min(1),
    login: z.string().trim().min(1),
    role: z.enum(['ADMIN', 'EMPLOYEE']),
  })
  .strict();

export const managedUserSchema = z
  .object({
    id: uuidSchema,
    name: z.string().trim().min(1),
    login: z.string().trim().min(1),
    role: z.enum(['ADMIN', 'EMPLOYEE']),
    isActive: z.boolean(),
    accessEnabled: z.boolean().default(true),
    hasAvatar: z.boolean(),
    createdAt: z.string().datetime({ offset: true }),
    updatedAt: z.string().datetime({ offset: true }),
  })
  .strict();

export const paginationSchema = z
  .object({
    page: z.number().int().positive(),
    limit: z.number().int().positive(),
    total: z.number().int().nonnegative(),
    totalPages: z.number().int().nonnegative(),
  })
  .strict();

export const userListSchema = z
  .object({
    items: z.array(managedUserSchema),
    pagination: paginationSchema,
  })
  .strict();

const punchKindSchema = z.enum(['CLOCK_IN', 'CLOCK_OUT']);
const attendanceStatusSchema = z.enum([
  'NORMAL',
  'OVERTIME',
  'MISSING_HOURS',
  'INCOMPLETE',
  'HOLIDAY',
  'DAY_OFF',
  'CLOSED',
  'VACATION',
  'ALLOWANCE',
  'MEDICAL_LEAVE',
]);
const workStateSchema = z.enum(['NOT_STARTED', 'WORKING', 'LUNCH', 'OFF_DUTY']);
// Unknown sources from a newer API fall back instead of breaking the whole screen.
const expectationSourceSchema = z
  .enum([
    'WEEKLY_SCHEDULE',
    'HOLIDAY',
    'CLOSED',
    'SPECIAL_HOURS',
    'VACATION',
    'EMPLOYEE_SCHEDULE',
    'SCHEDULE_OVERRIDE',
  ])
  .catch('WEEKLY_SCHEDULE');
const calendarStatusSchema = z.enum([
  'HOLIDAY',
  'DAY_OFF',
  'CLOSED',
  'VACATION',
  'ALLOWANCE',
  'MEDICAL_LEAVE',
]);
const integrityCodeSchema = z.enum([
  'PUNCH_OUTSIDE_BUSINESS_DATE',
  'ADJUSTMENT_SEQUENCE_GAP',
  'ADJUSTMENT_LINEAGE_MISMATCH',
  'ADJUSTMENT_NO_CHANGE',
  'ADJUSTMENT_CROSSES_BUSINESS_DATE',
  'NON_INCREASING_INSTANT',
  'WRONG_FIRST_KIND',
  'REPEATED_KIND',
]);

export const effectivePunchSchema = z
  .object({
    id: uuidSchema,
    kind: punchKindSchema,
    originalOccurredAt: z.string().datetime({ offset: true }),
    effectiveOccurredAt: z.string().datetime({ offset: true }),
    appliedAdjustmentCount: z.number().int().nonnegative(),
  })
  .strict();

const chronologySchema = z
  .object({
    punches: z.array(effectivePunchSchema),
    integrityIssues: z.array(
      z
        .object({
          code: integrityCodeSchema,
          punchId: uuidSchema,
          adjustmentId: uuidSchema.optional(),
        })
        .strict(),
    ),
    intervals: z.array(
      z
        .object({
          clockInPunchId: uuidSchema,
          clockOutPunchId: uuidSchema,
          clockInAt: z.string().datetime({ offset: true }),
          clockOutAt: z.string().datetime({ offset: true }),
          elapsedMilliseconds: z.number().int().positive(),
        })
        .strict(),
    ),
    punchCount: z.number().int().nonnegative(),
    completedIntervalCount: z.number().int().nonnegative(),
    hasOpenInterval: z.boolean(),
    isIncomplete: z.boolean(),
    workedMilliseconds: z.number().int().nonnegative(),
    workedMinutes: z.number().int().nonnegative(),
  })
  .strict();

export const dailyAttendanceSchema = z
  .object({
    businessDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    isFinalized: z.boolean(),
    status: attendanceStatusSchema.nullable(),
    workState: workStateSchema.nullable(),
    expectedMinutes: z.number().int().nonnegative(),
    workedMinutes: z.number().int().nonnegative(),
    balanceMinutes: z.number().int().nullable(),
    punchCount: z.number().int().nonnegative(),
    completedIntervalCount: z.number().int().nonnegative(),
    correctionCount: z.number().int().nonnegative(),
    expectationSource: expectationSourceSchema,
    calendarStatus: calendarStatusSchema.nullable(),
    exceptionName: z.string().nullable(),
    chronology: chronologySchema,
  })
  .strict();

const statusCountsSchema = z
  .object({
    normal: z.number().int().nonnegative(),
    overtime: z.number().int().nonnegative(),
    missingHours: z.number().int().nonnegative(),
    incomplete: z.number().int().nonnegative(),
    holiday: z.number().int().nonnegative(),
    dayOff: z.number().int().nonnegative(),
    closed: z.number().int().nonnegative(),
    vacation: z.number().int().nonnegative().default(0),
  })
  .strict();

const periodTotalsSchema = z
  .object({
    startDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable(),
    endDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable(),
    finalizedDayCount: z.number().int().nonnegative(),
    completeDayCount: z.number().int().nonnegative(),
    incompleteDayCount: z.number().int().nonnegative(),
    provisionalDayCount: z.number().int().nonnegative(),
    expectedMinutes: z.number().int().nonnegative(),
    workedMinutes: z.number().int().nonnegative(),
    balanceMinutes: z.number().int(),
    overtimeMinutes: z.number().int().nonnegative(),
    missingMinutes: z.number().int().nonnegative(),
    knownPartialWorkedMinutes: z.number().int().nonnegative(),
    punchCount: z.number().int().nonnegative(),
    correctionCount: z.number().int().nonnegative(),
    statusCounts: statusCountsSchema,
  })
  .strict();

export const attendancePeriodSchema = z
  .object({ days: z.array(dailyAttendanceSchema), totals: periodTotalsSchema })
  .strict();

export const timesheetReportEmployeeSchema = z
  .object({
    employeeId: uuidSchema,
    name: z.string(),
    login: z.string(),
    isActive: z.boolean(),
    hasAvatar: z.boolean(),
    cpf: z.string().nullable(),
    hireDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable(),
    roleTitle: z.string().nullable(),
    department: z.string().nullable(),
    totals: periodTotalsSchema,
    days: z.array(dailyAttendanceSchema).nullable(),
  })
  .strict();

export const timesheetReportSchema = z
  .object({
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    generatedAt: z.string().datetime({ offset: true }),
    employees: z.array(timesheetReportEmployeeSchema),
    totals: periodTotalsSchema,
  })
  .strict();

export const whatsappStatusSchema = z
  .object({
    state: z.enum([
      'NOT_CONFIGURED',
      'UNAVAILABLE',
      'DISCONNECTED',
      'CONNECTING',
      'WAITING_QR',
      'CONNECTED',
      'ERROR',
    ]),
    phone: z.string().nullable(),
    connectedAt: z.string().nullable(),
  })
  .strict();

export const notificationRecipientSchema = z
  .object({
    userId: uuidSchema,
    name: z.string(),
    login: z.string(),
    whatsappPhone: z.string().nullable(),
    lateArrivalAlerts: z.boolean(),
  })
  .strict();

export const lateArrivalSettingsSchema = z
  .object({
    enabled: z.boolean(),
    /** Tolerance of the Regimento Interno in effect (5 min when none is published). */
    toleranceMinutes: z.number().int(),
    source: z.enum(['REGULATION', 'DEFAULT']),
    regulationVersion: z.number().int().nullable(),
  })
  .strict();

export const notificationSettingsSchema = z
  .object({
    whatsapp: whatsappStatusSchema,
    lateArrival: lateArrivalSettingsSchema,
    recipients: z.array(notificationRecipientSchema),
  })
  .strict();

export const whatsappQrSchema = z
  .object({ qrCode: z.string().nullable(), status: whatsappStatusSchema })
  .strict();

export const notificationOutboxSchema = z.array(
  z
    .object({
      id: uuidSchema,
      kind: z.enum(['LATE_ARRIVAL', 'TEST']),
      status: z.enum(['PENDING', 'SENT', 'FAILED']),
      recipientName: z.string().nullable(),
      subjectName: z.string().nullable(),
      phone: z.string(),
      message: z.string(),
      attempts: z.number().int(),
      lastError: z.string().nullable(),
      createdAt: z.string(),
      sentAt: z.string().nullable(),
    })
    .strict(),
);

export const monthlyAttendanceSchema = z
  .object({
    days: z.array(dailyAttendanceSchema),
    totals: periodTotalsSchema.extend({
      year: z.number().int().min(1).max(9999),
      month: z.number().int().min(1).max(12),
    }),
  })
  .strict();

const timePunchSchema = z
  .object({
    id: uuidSchema,
    employeeId: uuidSchema,
    occurredAt: z.string().datetime({ offset: true }),
    effectiveOccurredAt: z.string().datetime({ offset: true }),
    kind: punchKindSchema,
    origin: z.enum(['EMPLOYEE', 'ADMIN_INSERTION']),
    createdByAdminId: uuidSchema.nullable(),
    insertionReason: z.string().nullable(),
    adjustmentSequence: z.number().int().nonnegative(),
    createdAt: z.string().datetime({ offset: true }),
  })
  .strict();

export const timePunchMutationSchema = z
  .object({
    punch: timePunchSchema,
    dailySummary: dailyAttendanceSchema,
    idempotencyKey: uuidSchema,
  })
  .strict();

export const adminTimePunchMutationSchema = z
  .object({
    punch: timePunchSchema,
    dailySummary: dailyAttendanceSchema,
    idempotencyKey: uuidSchema,
    auditEventId: uuidSchema.optional(),
  })
  .strict();

export const timePunchAdjustmentHistorySchema = z
  .object({
    punchId: uuidSchema,
    originalOccurredAt: z.string().datetime({ offset: true }),
    kind: punchKindSchema,
    origin: z.enum(['EMPLOYEE', 'ADMIN_INSERTION']),
    insertionReason: z.string().nullable(),
    createdByAdmin: z
      .object({
        id: uuidSchema,
        name: z.string(),
        login: z.string(),
      })
      .nullable(),
    createdAt: z.string().datetime({ offset: true }),
    adjustments: z.array(
      z.object({
        id: uuidSchema,
        sequence: z.number().int().nonnegative(),
        previousOccurredAt: z.string().datetime({ offset: true }),
        correctedOccurredAt: z.string().datetime({ offset: true }),
        reason: z.string(),
        admin: z.object({
          id: uuidSchema,
          name: z.string(),
          login: z.string(),
        }),
        createdAt: z.string().datetime({ offset: true }),
      }),
    ),
  })
  .strict();

export type TimePunchAdjustmentHistory = z.infer<typeof timePunchAdjustmentHistorySchema>;

// Overview / Dashboard schemas
export const employeeTodayStatusSchema = z
  .object({
    id: uuidSchema,
    name: z.string(),
    login: z.string(),
    hasAvatar: z.boolean(),
    status: attendanceStatusSchema.nullable(),
    workState: workStateSchema.nullable(),
    workedMinutes: z.number().int().nonnegative(),
    expectedMinutes: z.number().int().nonnegative(),
    balanceMinutes: z.number().int().nullable(),
    punchCount: z.number().int().nonnegative(),
    completedIntervalCount: z.number().int().nonnegative(),
    correctionCount: z.number().int().nonnegative(),
    lastPunchAt: z.string().datetime({ offset: true }).nullable(),
    lastPunchKind: punchKindSchema.nullable(),
  })
  .strict();

export const recentPunchSchema = z
  .object({
    id: uuidSchema,
    employeeId: uuidSchema,
    employeeName: z.string(),
    occurredAt: z.string().datetime({ offset: true }),
    effectiveOccurredAt: z.string().datetime({ offset: true }),
    kind: punchKindSchema,
    origin: z.enum(['EMPLOYEE', 'ADMIN_INSERTION']),
    adjustmentSequence: z.number().int().nonnegative(),
  })
  .strict();

export const recentAdjustmentSchema = z
  .object({
    id: uuidSchema,
    timePunchId: uuidSchema,
    employeeName: z.string(),
    adminName: z.string(),
    previousOccurredAt: z.string().datetime({ offset: true }),
    correctedOccurredAt: z.string().datetime({ offset: true }),
    reason: z.string(),
    createdAt: z.string().datetime({ offset: true }),
  })
  .strict();

export const attendanceOverviewSchema = z
  .object({
    businessDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    totalActiveEmployees: z.number().int().nonnegative(),
    clockedInTodayCount: z.number().int().nonnegative(),
    currentlyWorkingCount: z.number().int().nonnegative(),
    incompleteCount: z.number().int().nonnegative(),
    notClockedInCount: z.number().int().nonnegative(),
    employees: z.array(employeeTodayStatusSchema),
    recentPunches: z.array(recentPunchSchema),
    recentAdjustments: z.array(recentAdjustmentSchema),
  })
  .strict();

export const incompleteAttendanceDayItemSchema = z
  .object({
    employeeId: uuidSchema,
    employeeName: z.string(),
    employeeLogin: z.string(),
    hasAvatar: z.boolean(),
    businessDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    month: z.string().regex(/^\d{4}-\d{2}$/),
    punchCount: z.number().int().nonnegative(),
    status: attendanceStatusSchema.nullable(),
    workState: workStateSchema.nullable(),
    workedMinutes: z.number().int().nonnegative(),
    expectedMinutes: z.number().int().nonnegative(),
    punches: z.array(effectivePunchSchema),
    lastPunchAt: z.string().datetime({ offset: true }).nullable(),
    lastPunchKind: punchKindSchema.nullable(),
  })
  .strict();

export const incompleteAttendanceSchema = z
  .object({
    month: z.string().regex(/^\d{4}-\d{2}$/),
    totalIncompleteDays: z.number().int().nonnegative(),
    totalAffectedEmployees: z.number().int().nonnegative(),
    items: z.array(incompleteAttendanceDayItemSchema),
  })
  .strict();

// Schedules schemas
export const scheduleDaySchema = z
  .object({
    weekday: z.enum(['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY']),
    isOpen: z.boolean(),
    openingMinute: z.number().int().nullable(),
    closingMinute: z.number().int().nullable(),
    lunchEnabled: z.boolean(),
    lunchStartMinute: z.number().int().nullable(),
    lunchEndMinute: z.number().int().nullable(),
    expectedMinutes: z.number().int().nonnegative().optional(),
  })
  .strict();

export const scheduleVersionSchema = z
  .object({
    id: uuidSchema,
    effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    note: z.string().nullable(),
    createdAt: z.string().datetime({ offset: true }),
    createdBy: z.object({ id: uuidSchema, name: z.string(), login: z.string() }).strict(),
    days: z.array(scheduleDaySchema),
  })
  .strict();

export const scheduleListSchema = z
  .object({
    items: z.array(scheduleVersionSchema),
    pagination: paginationSchema,
  })
  .strict();

// Calendar exceptions schemas
export const exceptionRevisionSchema = z
  .object({
    id: uuidSchema,
    sequence: z.number().int().positive(),
    operation: z.enum(['UPSERT', 'RETRACT']),
    kind: z.enum(['HOLIDAY', 'CLOSED', 'SPECIAL_HOURS']).nullable(),
    name: z.string().nullable(),
    openingMinute: z.number().int().nullable(),
    closingMinute: z.number().int().nullable(),
    lunchEnabled: z.boolean(),
    lunchStartMinute: z.number().int().nullable(),
    lunchEndMinute: z.number().int().nullable(),
    expectedMinutes: z.number().int().nullable().optional(),
    createdAt: z.string().datetime({ offset: true }),
    createdBy: z.object({ id: uuidSchema, name: z.string(), login: z.string() }).strict(),
  })
  .strict();

export const calendarExceptionSchema = z
  .object({
    id: uuidSchema,
    businessDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    isActive: z.boolean().optional(),
    latestRevision: exceptionRevisionSchema.optional(),
    revisionCount: z.number().int().optional(),
    revisions: z.array(exceptionRevisionSchema).optional(),
    effectiveRevision: exceptionRevisionSchema.nullable().optional(),
    createdAt: z.string().datetime({ offset: true }),
  })
  .strict();

export const calendarExceptionListSchema = z
  .object({
    items: z.array(calendarExceptionSchema),
    pagination: paginationSchema,
  })
  .strict();

// Audit log schemas
export const auditLogItemSchema = z
  .object({
    id: uuidSchema,
    action: z.string(),
    outcome: z.enum(['SUCCESS', 'FAILURE']),
    targetType: z.string(),
    targetId: z.string().nullable(),
    requestId: z.string().nullable(),
    beforeState: z.unknown().nullable(),
    afterState: z.unknown().nullable(),
    metadata: z.unknown().nullable(),
    createdAt: z.string().datetime({ offset: true }),
    actor: z
      .object({
        id: uuidSchema,
        name: z.string(),
        login: z.string(),
      })
      .nullable(),
  })
  .strict();

export const auditLogListSchema = z
  .object({
    items: z.array(auditLogItemSchema),
    pagination: paginationSchema,
  })
  .strict();

// Connected systems (identity clients) schemas
const identityClientActorSchema = z.object({ id: uuidSchema, name: z.string() }).strict();

export const identityClientSchema = z
  .object({
    id: uuidSchema,
    name: z.string(),
    keyPrefix: z.string(),
    createdBy: identityClientActorSchema,
    createdAt: z.string().datetime({ offset: true }),
    lastUsedAt: z.string().datetime({ offset: true }).nullable(),
    revokedAt: z.string().datetime({ offset: true }).nullable(),
    revokedBy: identityClientActorSchema.nullable(),
  })
  .strict();

export const createdIdentityClientSchema = z
  .object({ client: identityClientSchema, key: z.string().min(1) })
  .strict();

export type IdentityClient = z.infer<typeof identityClientSchema>;
export type CreatedIdentityClient = z.infer<typeof createdIdentityClientSchema>;

// Adjustment requests schemas
export const adjustmentRequestStatusSchema = z.enum(['PENDING', 'APPROVED', 'REJECTED']);

export const adjustmentRequestAuthorSchema = z
  .object({
    id: uuidSchema,
    name: z.string(),
    login: z.string(),
  })
  .strict();

export const adjustmentRequestSchema = z
  .object({
    id: uuidSchema,
    timePunchId: uuidSchema,
    employeeId: uuidSchema,
    employee: adjustmentRequestAuthorSchema,
    status: adjustmentRequestStatusSchema,
    punchKind: punchKindSchema,
    currentOccurredAt: z.string().datetime({ offset: true }),
    requestedOccurredAt: z.string().datetime({ offset: true }),
    currentSequence: z.number().int().nonnegative(),
    reason: z.string(),
    reviewedById: uuidSchema.nullable(),
    reviewedBy: adjustmentRequestAuthorSchema.nullable(),
    reviewComment: z.string().nullable(),
    reviewedAt: z.string().datetime({ offset: true }).nullable(),
    timeAdjustmentId: uuidSchema.nullable(),
    createdAt: z.string().datetime({ offset: true }),
    updatedAt: z.string().datetime({ offset: true }),
  })
  .strict();

export const adjustmentRequestListSchema = z
  .object({
    items: z.array(adjustmentRequestSchema),
    pagination: paginationSchema,
  })
  .strict();

export const pendingCountSchema = z
  .object({
    pendingCount: z.number().int().nonnegative(),
  })
  .strict();

export const reviewAdjustmentResponseSchema = z
  .object({
    request: adjustmentRequestSchema,
    punchMutation: adminTimePunchMutationSchema.optional(),
  })
  .strict();

export const vacationAuthorSchema = z
  .object({
    id: uuidSchema,
    name: z.string(),
    login: z.string(),
  })
  .strict();

export const vacationSchema = z
  .object({
    id: uuidSchema,
    employeeId: uuidSchema,
    employee: vacationAuthorSchema,
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    daysCount: z.number().int().positive(),
    note: z.string().nullable(),
    createdById: uuidSchema,
    createdBy: vacationAuthorSchema,
    createdAt: z.string().datetime({ offset: true }),
    updatedAt: z.string().datetime({ offset: true }),
  })
  .strict();

export const vacationListSchema = z
  .object({
    items: z.array(vacationSchema),
    pagination: paginationSchema,
  })
  .strict();

const businessDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Abono (one day) or atestado médico (one or more days) excusing an absence. */
export const absenceJustificationKindSchema = z.enum(['ALLOWANCE', 'MEDICAL_CERTIFICATE']);

export const justificationAttachmentSchema = z
  .object({
    id: uuidSchema,
    fileName: z.string(),
    mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
    byteSize: z.number().int().positive(),
    createdAt: z.string().datetime({ offset: true }),
    uploadedBy: vacationAuthorSchema,
  })
  .strict();

export const absenceJustificationSchema = z
  .object({
    id: uuidSchema,
    employee: vacationAuthorSchema,
    kind: absenceJustificationKindSchema,
    startDate: businessDateSchema,
    endDate: businessDateSchema,
    daysCount: z.number().int().positive(),
    reason: z.string(),
    createdBy: vacationAuthorSchema,
    createdAt: z.string().datetime({ offset: true }),
    revokedAt: z.string().datetime({ offset: true }).nullable(),
    revokedBy: vacationAuthorSchema.nullable(),
    revokeReason: z.string().nullable(),
    attachments: z.array(justificationAttachmentSchema),
  })
  .strict();

export const absenceJustificationListSchema = z
  .object({ items: z.array(absenceJustificationSchema) })
  .strict();

export const createVacationInputSchema = z
  .object({
    employeeId: uuidSchema,
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    note: z.string().max(255).optional(),
  })
  .strict();

export type AuthUser = z.infer<typeof authUserSchema>;
export type ManagedUser = z.infer<typeof managedUserSchema>;
export type UserList = z.infer<typeof userListSchema>;
export type DailyAttendance = z.infer<typeof dailyAttendanceSchema>;
export type AttendancePeriod = z.infer<typeof attendancePeriodSchema>;
export type MonthlyAttendance = z.infer<typeof monthlyAttendanceSchema>;
export type AttendancePeriodTotals = AttendancePeriod['totals'];
export type TimesheetReportEmployee = z.infer<typeof timesheetReportEmployeeSchema>;
export type TimesheetReport = z.infer<typeof timesheetReportSchema>;
export type WhatsappStatus = z.infer<typeof whatsappStatusSchema>;
export type NotificationRecipient = z.infer<typeof notificationRecipientSchema>;
export type LateArrivalSettings = z.infer<typeof lateArrivalSettingsSchema>;
export type NotificationSettings = z.infer<typeof notificationSettingsSchema>;
export type WhatsappQr = z.infer<typeof whatsappQrSchema>;
export type NotificationOutboxItem = z.infer<typeof notificationOutboxSchema>[number];
export type TimePunchMutation = z.infer<typeof timePunchMutationSchema>;
export type AttendanceOverview = z.infer<typeof attendanceOverviewSchema>;
export type EmployeeTodayStatus = z.infer<typeof employeeTodayStatusSchema>;
export type RecentPunch = z.infer<typeof recentPunchSchema>;
export type RecentAdjustment = z.infer<typeof recentAdjustmentSchema>;
export type ScheduleVersion = z.infer<typeof scheduleVersionSchema>;
export type ScheduleList = z.infer<typeof scheduleListSchema>;
export type CalendarException = z.infer<typeof calendarExceptionSchema>;
export type CalendarExceptionList = z.infer<typeof calendarExceptionListSchema>;
export type AuditLogItem = z.infer<typeof auditLogItemSchema>;
export type AuditLogList = z.infer<typeof auditLogListSchema>;
export type EffectivePunch = z.infer<typeof effectivePunchSchema>;
export type ScheduleDay = z.infer<typeof scheduleDaySchema>;
export type AdjustmentRequestStatus = z.infer<typeof adjustmentRequestStatusSchema>;
export type AdjustmentRequest = z.infer<typeof adjustmentRequestSchema>;
export type AdjustmentRequestList = z.infer<typeof adjustmentRequestListSchema>;
export type ReviewAdjustmentResponse = z.infer<typeof reviewAdjustmentResponseSchema>;
export type Vacation = z.infer<typeof vacationSchema>;
export type VacationList = z.infer<typeof vacationListSchema>;
export type CreateVacationInput = z.infer<typeof createVacationInputSchema>;
export type AbsenceJustificationKind = z.infer<typeof absenceJustificationKindSchema>;
export type AbsenceJustification = z.infer<typeof absenceJustificationSchema>;
export type JustificationAttachment = z.infer<typeof justificationAttachmentSchema>;
export interface CreateAbsenceJustificationInput {
  employeeId: string;
  kind: AbsenceJustificationKind;
  startDate: string;
  endDate: string;
  reason: string;
}
export type IncompleteAttendanceDayItem = z.infer<typeof incompleteAttendanceDayItemSchema>;
export type IncompleteAttendance = z.infer<typeof incompleteAttendanceSchema>;

export {
  companySchema,
  updateCompanySchema,
  setupItemStatusSchema,
  setupStatusSchema,
  jobRoleVersionSchema,
  jobRoleSchema,
  createJobRoleSchema,
  updateJobRoleSchema,
  createJobRoleVersionSchema,
  employeeRoleAssignmentSchema,
  assignEmployeeRoleSchema,
  employeeProfileSchema,
  updateEmployeeProfileSchema,
  toggleEmployeeAccessSchema,
  type CompanyDto,
  type UpdateCompanyDto,
  type SetupItemStatusDto,
  type SetupStatusDto,
  type JobRoleVersionDto,
  type JobRoleDto,
  type CreateJobRoleDto,
  type UpdateJobRoleDto,
  type CreateJobRoleVersionDto,
  type EmployeeRoleAssignmentDto,
  type AssignEmployeeRoleDto,
  type EmployeeProfileDto,
  type UpdateEmployeeProfileDto,
  type ToggleEmployeeAccessDto,
  documentTypeSchema,
  type DocumentTypeDto,
  renderJobStatusSchema,
  type RenderJobStatusDto,
  documentDraftSchema,
  saveDocumentDraftSchema,
  prepareDocumentDraftSchema,
  confirmDocumentDraftSchema,
  renderJobSchema,
  generatedDocumentSchema,
  listDocumentsQuerySchema,
  voidDocumentSchema,
  documentListSchema,
  type DocumentDraftDto,
  type SaveDocumentDraftDto,
  type PrepareDocumentDraftDto,
  type ConfirmDocumentDraftDto,
  type RenderJobDto,
  type GeneratedDocumentDto,
  type ListDocumentsQueryDto,
  type VoidDocumentDto,
  type DocumentListDto,
  cultureValueSchema,
  culturePayloadSchema,
  cultureProfileVersionSchema,
  cultureProfileSchema,
  type CultureValueDto,
  type CulturePayloadDto,
  type CultureProfileVersionDto,
  type CultureProfileDto,
  regulationCompanyInfoSchema,
  type RegulationCompanyInfoDto,
  regulationWorkScheduleSchema,
  type RegulationWorkScheduleDto,
  regulationConductEthicsSchema,
  type RegulationConductEthicsDto,
  regulationTechnologyPolicySchema,
  type RegulationTechnologyPolicyDto,
  regulationDisciplineRulesSchema,
  type RegulationDisciplineRulesDto,
  regulationClauseSchema,
  type RegulationClauseDto,
  regulationPayloadSchema,
  type RegulationPayloadDto,
  companyRegulationVersionSchema,
  type CompanyRegulationVersionDto,
  companyRegulationSchema,
  type CompanyRegulationDto,
  roleMapPayloadSchema,
  type RoleMapPayloadDto,
  interviewRecommendationSchema,
  type InterviewRecommendationDto,
  interviewCriterionScoreSchema,
  type InterviewCriterionScoreDto,
  interviewPayloadSchema,
  type InterviewPayloadDto,
  hiringInterviewSchema,
  type HiringInterviewDto,
  acknowledgmentTypeSchema,
  type AcknowledgmentTypeDto,
  acknowledgmentRegulationPayloadSchema,
  type AcknowledgmentRegulationPayloadDto,
  acknowledgmentRolePayloadSchema,
  type AcknowledgmentRolePayloadDto,
  employeeDocumentAcknowledgmentSchema,
  type EmployeeDocumentAcknowledgmentDto,
  acknowledgmentStatusSummarySchema,
  type AcknowledgmentStatusSummaryDto,
  employmentEventTypeSchema,
  type EmploymentEventTypeDto,
  terminationReasonSchema,
  type TerminationReasonDto,
  createEmploymentEventSchema,
  type CreateEmploymentEventDto,
  terminateEmployeeSchema,
  type TerminateEmployeeDto,
  reactivateEmployeeSchema,
  type ReactivateEmployeeDto,
  employmentEventSchema,
  type EmploymentEventDto,
  paginatedEmploymentEventsSchema,
  type PaginatedEmploymentEventsDto,
  timelineCategorySchema,
  type TimelineCategoryDto,
  employeeTimelineItemSchema,
  type EmployeeTimelineItemDto,
  paginatedTimelineSchema,
  type PaginatedTimelineDto,
  disciplinaryActionTypeSchema,
  type DisciplinaryActionType,
  disciplinaryProgressionStageSchema,
  type DisciplinaryProgressionStage,
  disciplinaryWitnessSchema,
  type DisciplinaryWitnessDto,
  disciplineVerbalPayloadSchema,
  type DisciplineVerbalPayloadDto,
  disciplineWrittenPayloadSchema,
  type DisciplineWrittenPayloadDto,
  disciplineSuspensionPayloadSchema,
  type DisciplineSuspensionPayloadDto,
  disciplinaryActionSchema,
  type DisciplinaryActionDto,
  disciplinaryProgressionSummarySchema,
  type DisciplinaryProgressionSummaryDto,
  voidDisciplinaryActionSchema,
  type VoidDisciplinaryActionDto,
  CANONICAL_PERFORMANCE_CRITERIA,
  PERFORMANCE_CLASSIFICATION_LABELS,
  PERFORMANCE_CLASSIFICATION_DESCRIPTIONS,
  PERFORMANCE_CLASSIFICATION_BADGES,
  performanceClassificationSchema,
  type PerformanceClassification,
  performanceCriterionScoreSchema,
  type PerformanceCriterionScoreDto,
  performanceReviewPayloadSchema,
  type PerformanceReviewPayloadDto,
  performanceReviewSchema,
  type PerformanceReviewDto,
  performanceCriteriaResponseSchema,
  type PerformanceCriteriaResponseDto,
  listPerformanceReviewsQuerySchema,
  type ListPerformanceReviewsQueryDto,
  supersedePerformanceReviewSchema,
  type SupersedePerformanceReviewDto,
  calculatePerformanceMean,
} from '@ph-ponto/shared';

import { hiringInterviewSchema, employeeDocumentAcknowledgmentSchema } from '@ph-ponto/shared';

export const paginatedInterviewsSchema = z.object({
  items: z.array(hiringInterviewSchema),
  total: z.number().int(),
  limit: z.number().int(),
  offset: z.number().int(),
});
export type PaginatedInterviewsDto = z.infer<typeof paginatedInterviewsSchema>;

export const paginatedAcknowledgmentsSchema = z.object({
  items: z.array(employeeDocumentAcknowledgmentSchema),
  total: z.number().int(),
  limit: z.number().int(),
  offset: z.number().int(),
});
export type PaginatedAcknowledgmentsDto = z.infer<typeof paginatedAcknowledgmentsSchema>;
