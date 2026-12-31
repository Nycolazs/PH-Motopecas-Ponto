import type { PrismaService } from '../src/database/prisma.service.js';

export async function clearApplicationData(prisma: PrismaService): Promise<void> {
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      "identity_clients",
      "schedule_overrides",
      "employee_schedule_days",
      "employee_schedule_versions",
      "absence_justification_attachments",
      "absence_justifications",
      "notification_outbox",
      "admin_notification_preferences",
      "app_settings",
      "audit_logs",
      "time_adjustments",
      "time_punches",
      "idempotency_records",
      "calendar_exception_revisions",
      "calendar_exceptions",
      "business_schedule_days",
      "business_schedule_versions",
      "refresh_sessions",
      "avatars",
      "users"
    CASCADE
  `);
}
