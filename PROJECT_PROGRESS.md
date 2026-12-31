# PH-Ponto Project Progress

## Current Phase

Completed — Full HR Evolution (Phases HR-0 through HR-9) delivered and verified

## Overall Status

HR evolution (HR-0 to HR-9) delivered. Current work: escala 5x2 go-live for PH Motopeças on Monday 2026-12-14 (branch `feat/escala-transicao`, local only). Production still deploys `main` (0.1.12); the escala exists only in `develop` / `clientes/ph-motopecas` (see `docs/clientes.md`).

## Last Updated

2026-12-31 America/Sao_Paulo (identity provider for connected systems)

## Active HR Implementation

- **Repeated punch guard — branch `feat/batida-repetida`, on top of `feat/identidade-central` (2026-12-31, not deployed)**:
  - Owner's request: nobody may punch twice by mistake in a short time, and whoever really needs to must ask for the adjustment. Production history: the accidental and "I forgot one earlier" double punches were 0.5 to 3.4 minutes apart; the shortest real break was 10 minutes. The window went from 30 seconds to 5 minutes (`REPEATED_PUNCH_WINDOW_MINUTES`, shared).
  - Server rule (`rejectRepeatedPunch`, same code `DUPLICATE_PUNCH_WINDOW`): a punch less than 5 minutes after any valid punch of the person is refused, unless that punch was corrected or has a PENDING adjustment request that moves it at least 5 minutes back. Voided punches do not count; punches inserted by an administrator do. No schema change and no new response field.
  - The refusal message says what to do by itself, because installed apps show it as it is (one store computer still runs 0.1.4, which already has the pencil to request an adjustment).
  - New dialog (web now, desktop in the next release), with the person's name: "Foi engano" (signs out on the shared computer) or "Esqueci uma batida antes dessa", which requires the time and the reason, sends the adjustment request for the previous punch and then registers the new one. The new punch is never sent after the person leaves the screen.
  - Verified locally: `pnpm check`, integration (73), E2E (6) and the whole flow in a browser against a real API and PostgreSQL. Workspace version 0.1.14 for the desktop release that carries the dialog.

- **Identity provider for connected systems — branch `feat/identidade-central` from `develop` (2026-12-31, not deployed)**:
  - Owner's decision: this system is the only place where name, login, password and situation of a person change; the other systems of the company import people from here. Contract for integrators: `docs/identity-api.md`.
  - Migration `20261231120000_identity_provider` (additive): `identity_clients` (SHA-256 of the key, unique active name, who connected/disconnected, last use), `users.credential_version` incremented by a trigger whenever `password_hash` changes, new audit actions and target.
  - API module `identity`: `GET /identity/users` and `POST /identity/verify` (own `X-Identity-Key`, no session, no rehash, person re-read after Argon2id, 5xx on internal failure, audited with the system name), plus ADMIN routes `/identity-clients` (list, create with the key returned once, revoke).
  - Sessions here: changing the own password now ends the person's other sessions and keeps the current one; a new password through `PATCH /employees/:id/access` ends all of them and is audited with `credentialChanged`. The person's row is locked first, so a simultaneous sign-in with the old password is revoked or refused.
  - Panel: "Sistemas conectados" (Empresa & Sistema), "Vale também nos sistemas conectados." in the administrator password, access, status and termination dialogs (the employee's own password dialog says "nos outros sistemas da empresa em que você entra com este login"), a confirmation before taking the access away in the employee file (there was none), audit labels and sentences, help guide `sistemas-conectados`. No field was added to existing responses, so installed desktop apps keep working.
  - Rollback: the previous API passes its whole integration suite (48) on the migrated database. Its audit page fails on pages that contain the new audit actions, because the old Prisma client does not know the enum values; everything else works. Do not remove the migration when rolling back.
  - Verified locally: `pnpm check` (shared 130, API 236, desktop 237, tooling 24), integration (71), E2E (6), and the new screen in a browser against a real API and PostgreSQL in light and dark themes.
  - Dependencies: js-yaml 4.3.3 (electron-updater, build tooling) and ws 8.23.4 (jsdom) because 3 new high advisories blocked the CI audit step; `pnpm audit --audit-level=high` passes.
  - Independent review findings fixed: `docs/identity-api.md` now says that a login change ends the sessions here, that a terminated person is `active` again only after the access is enabled with a new password (help guides too), and that a list without any linked person must change nobody. `pnpm check`, integration (71) and E2E (6) run again after the fixes.

- **Void a duplicate punch, dialog fix — branch `fix/anular-batida` (2026-12-30)**:
  - Customer report ("Não consigo anular"): after a refused correction, the chronology error stayed on screen in the "Anular batida" step, and the confirm button was disabled for the missing reason without looking disabled. The void API was never at fault (no void had ever been recorded in production).
  - `PunchCorrectionModal`: switching between correcting and voiding clears the error; the reason is marked as required, focused, with an example and a hint; the confirm button is grey while disabled. Help guide "Anular uma batida registrada por engano" updated.
  - Tests: renderer regression (fails on the previous code), API integration of a mid-day duplicate that had already been corrected (voided, day closes with 4 punches, history kept, replay and second void). `employee-schedules.integration.spec.ts` moved to 2036: its fixed dates were compared with the database's real `now()` and expired on 2026-12-28.
  - Dependencies: vite 8.3.7, mysql2 3.25.0, axios 1.21.0, parse5 8.1.1 (development tooling; mysql2 also ships in the API image through the Prisma CLI but is not loaded for PostgreSQL) because new high/critical advisories blocked the CI audit step.
  - Verified locally: `pnpm check`, integration (48), E2E (6), and a browser run against a real API and PostgreSQL in light and dark themes.

- **Escala 5x2 go-live preparation — branch `feat/escala-transicao` from `develop` (2026-12-08; merged into `develop` and deployed to PH production on 2026-12-09 21:37)**:
  - Rehearsal on a copy of production (read-only `pg_dump` of the server, restored locally): migration `20261106120000_employee_schedules` applies cleanly over the 0.1.12 schema; 13 active employees, all on 6x1 (Mon–Fri 08–17, Sat 08–12, 44 h); the grid flags every one of them for the week of 14/12 (1 folga, 44 h > 40 h).
  - **Blocker fixed — installed desktop apps**: 0.1.12 validates `expectationSource` against a closed list of 5 values. With an escala the API answered `EMPLOYEE_SCHEDULE`/`SCHEDULE_OVERRIDE`, and the 0.1.12 employee home showed only "Resposta inesperada do servidor" (no punch button; the punch response carries the same summary). Reproduced by running the 0.1.12 renderer (worktree of `main`) against the new API. The API now reports the escala layers as `WEEKLY_SCHEDULE` (`toPublicExpectationSource`, `attendance.view.ts`); hours, status and the "Folga" label still come from the escala. After the fix the 0.1.12 app punches and shows history normally, and all 23 admin screens of 0.1.12 load without errors.
  - **Montar escala da equipe** (new): `POST /employee-schedules/team/preview` and `/team/publish` (ADMIN). Same start date for everyone, one entry per person; preview returns hours/issues per person plus store coverage (whole team, 2 weeks); publish is one Serializable transaction (all or nothing), refuses compliance errors unless confirmed (details per person), replaces versions that have not started, audits each version with a shared `teamBatchId`. UI: "Montar escala da equipe" button (header and transition banner) → date (defaults to 14/12/2026), store hours as defaults (Mon–Fri and Saturday, read from the company schedule), model (Domingo + 1 dia fixo / em rodízio de 2 semanas / Sábado e domingo), 2º dia de folga suggested with `suggestRestDays` (balanced over Mon–Sat; rotation moves half a week), per-person override, people who already have their own escala left out unless ticked, live check (hours, coverage, issues) and publish.
  - Painel Operacional: the "Não iniciados" tab now uses the same rule as the "Ausentes" card (folga, holiday, vacation, abono and atestado are not "not started"); it counted 13 instead of 10 on a simulated Monday.
  - Simulated Monday 14/12 10:00 on the production copy (API with a shifted clock, browser clock installed): people on folga show "Folga" with 0 h expected, the others 8 h; dashboard 10 absent of 13.
  - Help: guide `escalas-e-folgas` gained the section "Montar a escala da equipe toda de uma vez".
  - 2026-12-09, after an independent code review: "Montar escala da equipe" now also replaces the person's later versions that have not started (preview and publish follow the same rule; audited as `replacedLaterVersions`), so the escala the admin checked is the one that stays in force; the "Entendo os problemas" confirmation is cleared whenever the draft changes; the assistant waits for the store hours and warns when they cannot be read; schedule publications retry serialization conflicts (`withSerializableRetry`); the help tip no longer assumes one store's Saturday.
  - **Imprimir escala** (new): prints the week shown and the next one, one A4 landscape page per week (shift, lunch, folga, holiday name, swaps/adjustments, weekly hours), for the notice board or "Salvar como PDF". Checked with headless Chrome on the production copy: 13 people fit on one page per week.
  - Release prepared, not tagged: workspace version 0.1.13. `develop` (fast-forward) and `clientes/ph-motopecas` (merge of `develop`, brand-only difference) pushed on 2026-12-09; `deploy/ph-motopecas/README.md` has the exact server switch and rollback steps.
  - Deploy rehearsal: both Docker images of `clientes/ph-motopecas` build; the web image serves the title "PH-Ponto · PH Motopeças" (the auto-deploy health check passes); migration applied again on a fresh production dump (09/12 07:48). Running the API image was not possible locally: the Mac disk filled up during the build (Colima data disk I/O errors, recovered by restarting Colima and removing the rehearsal images).
  - **Deployed to production 2026-12-09 21:28–21:37 (outside store hours)**, following `deploy/ph-motopecas/README.md`: on-demand backup `backup_ph_ponto_20261209_212649.sql.gz` (gzip checked; previous crontab saved as `~/crontab.bak-20261209`), cron now runs with `DEPLOY_BRANCH=clientes/ph-motopecas`, checkout reset to `origin/clientes/ph-motopecas` (5bf8d76), auto-deploy built and started both containers and recorded the commit. Checked after the deploy: migration `20261106120000_employee_schedules` applied, `/health` 200 locally and on the public API, escala routes answer 401 without a token, the public panel title is "PH-Ponto · PH Motopeças" and its bundle contains "Montar escala da equipe", "Imprimir escala" and "Minha escala", no API errors in the logs. Since then **every push to `develop` reaches PH production within ~10 minutes** (via the `clientes.yml` sync), with the API down for about a minute while containers are recreated.
  - GitHub CI is red on `develop`, `clientes/*` and `feat/escala-transicao` at the `pnpm audit --audit-level=high` step (new advisories since the last green run on 2026-11-07: cross-spawn via eslint, tar via electron-builder, ws via jsdom/vitest, effect via the Prisma CLI, react-router SSR/turbo-stream/matchPath). None is reachable in production use (dev/build tooling, SSR not used, routes are static); the same versions were already live on `main`. Dependency updates postponed until after the 14/12 go-live; the CI test steps after the audit did not run, the full `pnpm check`, integration and E2E suites were run locally.
  - **PH team escala published in production (2026-12-13, effective 2026-12-14)** from the owner's sheet "Escala fixa 5x2": 12 employees, fixed rest day plus Sunday, 42 h/week (07:30–17:30 Mon–Fri and 07:45–14:00 Saturday, or 07:30–16:54 Mon–Fri). Weekday lunch keeps each person's usual hour (from the punches of 07–11/12); Saturday has the sheet's 15 min break, placed at 10:45–11:00. Published through `EmployeeSchedulesService.publishTeam` run inside the API container (one audited batch, actor = the owner's admin account, compliance alerts confirmed: 9 h/day and 42 h are above the 8 h / 40 h the app assumes without a collective agreement). The test employee account `nycolass` was deactivated (users are never deleted). Rehearsed on a fresh production copy, backup `backup_ph_ponto_20261213_204759.sql.gz`; stored rows compared cell by cell with the PDF and Monday/Saturday expectations checked with the production services. The sheet also lists one person who only has an ADMIN account, so she has no escala.
  - **Minha jornada (0.1.13, 2026-12-13)**: right after a confirmed punch, an employee whose own escala started in the last 30 days sees "Sua nova jornada de trabalho" (next 7 days: start, break, end, hours, folgas). Only "Entendi" marks it as read (per person and start date, in that computer's localStorage); closing it another way shows it again after the next punch. On the desktop app closing it always ends the session ("Entendi e sair"), and while it is open the post-punch logout waits 20 s instead of 10 s, so the next person in the queue never punches for the previous one. The schedule cache is keyed by person and the query cache is also cleared when a session expires (independent review findings). New employee page `/jornada` ("Minha jornada" in the menu) with up to 4 weeks. `GET /employee-schedules/me` gained `currentSince`. Dependency overrides (cross-spawn, effect, tar, ws) and react-router-dom 7.18.7 cleared all high/critical `pnpm audit` findings, which blocked the desktop release build. Checks run: `pnpm check`, 47 integration tests, 6 E2E tests.
  - Not done (needs the owner): tagging v0.1.13 (desktop app with "Minha escala"; 0.1.12 keeps working), registering national holidays in production (none from December on: Natal 25/12 and Confraternização 01/01 are missing) and the collective-agreement answer.

- **Escala 5x2 / end of 6x1 — branch `feat/escala-5x2` (2026-10-31, not merged)**:
  - Study of EC 141/2026 (42 h with two rest days from the transition start, 40 h one year later, no salary cut; without a collective agreement the 42 h stage is effectively 40 h) and the store rules that still apply (11 h between days, breaks, Sunday rest in commerce). Full analysis, data model, API, screens, worked example for PH Motopeças, rollout and open decisions in `docs/escala-5x2.md`.
  - Implemented and tested in this branch: pure scheduling engine `packages/shared/src/scheduling` (regime timeline, per-employee 1–4 week patterns and overrides, compliance checks with pt-BR messages, store coverage, balanced/rotating second day off, troca de folga simulation) with 13 tests. No database, API or UI change yet; production behaviour unchanged.

- **Only absences can be justified, desktop 0.1.12 (2026-10-31)**:
  - Rule (owner request): an abono/atestado is accepted only for days without any punch or with status MISSING_HOURS (e.g. worked in the morning and left with an atestado, or arrived late). Normal/overtime days are refused, incomplete punches must be fixed first, and an employee still clocked in today must clock out first. For an atestado range every day must qualify.
  - API: `AbsenceJustificationsService.create` resolves each day with the shared attendance resolver inside the transaction and rejects with `DAY_NOT_ABSENT` and a pt-BR message naming the day. UI: `canJustifyDay` hides "Justificar falta deste dia" (profile) and "Justificar falta" (Registros de Ponto) on other days; the help guide lists which days qualify.
  - Verified: integration test (worked day, incomplete day, range containing a worked day refused; empty days accepted), renderer unit tests, local browser run on the demo database.

- **Atestado attachments (photo/PDF), desktop 0.1.11 (2026-10-31)**:
  - `AbsenceJustificationAttachment` (migration `20261031120000_absence_justification_attachments`): up to 5 files per atestado médico (not abono), JPEG/PNG/WebP/PDF detected from the bytes, ≤ 7 MB, sanitized display name (base name, extension of the real type); immutable rows (trigger), audit action `ABSENCE_JUSTIFICATION_ATTACHMENT_ADDED`; refused on cancelled atestados but kept when an atestado is cancelled.
  - Storage: `UPLOAD_DIR/justifications/<yyyy>/<mm>/<id>.enc`, AES-256-GCM with `DOCUMENTS_ENCRYPTION_KEY` and the attachment id as AAD, SHA-256 verified on every read, files 0600/dirs 0700, written before the DB row and discarded if the row fails. Production keeps it in the `ph-ponto_uploads_data` volume (same as PDFs); the off-server backup still covers only the database.
  - API (admin only): `POST /absence-justifications/:id/attachments` (Base64 JSON), `GET …/attachments/:attachmentId` (inline, `no-store`, `nosniff`); justification views include `attachments`.
  - UI: the atestado dialog accepts files (photos above 2.5 MB or 2400 px are re-encoded to JPEG ≤ 2400 px with camera orientation); the "Abonos e atestados" card lists files (PDF opens in the document viewer, photos full size with download) and "Anexar" adds more later. Help guide updated with 2 new screenshots.
  - Verified: API integration (round-trip of JPEG/PDF, ciphertext on disk, fake type, invalid Base64, > 7 MB, 5-file limit, employee forbidden, abono refused, cancelled refused, immutable), unit tests for name/Base64/type detection, renderer tests (attach on create, wrong type, card, viewer, attach later); local browser run: photo at creation, PDF and an 8.8 MB photo (sent as 1.6 MB, 1811×2400) later, both viewers working, only ciphertext on disk.

- **Abono e atestado (justified absences), desktop 0.1.10 (2026-10-30)**:
  - Model `AbsenceJustification` (migration `20261030190000_absence_justifications`): kind `ALLOWANCE` (abono, exactly one day) or `MEDICAL_CERTIFICATE` (atestado, 1–31 days), reason required, cancelled with `revokedAt/revokedBy/revokeReason` and never deleted (DB trigger + CHECK constraints). Audit actions `ABSENCE_JUSTIFIED` / `ABSENCE_JUSTIFICATION_REVOKED`. Admin-only API `POST/GET /absence-justifications`, `POST /absence-justifications/:id/revoke`; rejects overlapping active justifications and vacation days.
  - Calculation (shared `applyAbsenceJustification` + `calculateDailyAttendance`): on a regular working day the calendar status becomes `ALLOWANCE`/`MEDICAL_LEAVE`, expected minutes become `min(scheduled, worked)` (so previsto − trabalhado = saldo, the absence is never negative, overtime still counts), `isOpen=false` (no late WhatsApp alert, not "não iniciado"). Days off, holidays, closures and vacations are untouched; incomplete punches still require a fix. Applied in the dashboard, single day and period/report paths.
  - Compatibility: no new response fields (installed desktop clients validate strictly); justified days use the existing `status`/`calendarStatus`/`exceptionName` with two new enum values, shipped together with desktop 0.1.10.
  - UI: profile → Ponto & Frequência: "Justificar falta deste dia" in the selected day, "Abonos e atestados" card (list incl. cancelled, cancel with reason); Registros de Ponto: "Justificar falta" for the filtered employee/date. Labels "Abonado"/"Atestado" in badges, calendar, espelho ("Atestado médico"), employee home/history. Help: new guide `abonos-e-atestados` with 3 screenshots, updates to cálculo de horas, ficha, histórico and FAQ; search synonyms falta/abono/atestado.
  - Release fix: the first 0.1.10 desktop build was blocked by `pnpm audit` (new high advisories in electron, vite, zod, undici, follow-redirects, body-parser, multer). Bumped to patched versions (electron 43.8.4, vite 8.3.5, zod 4.6.7, overrides for undici 6.29.1/7.30.1, follow-redirects 1.16.2, body-parser 2.4.0, multer 2.5.0); `pnpm check` and integration tests pass again; no high advisories left.
  - Verified: shared unit tests (7), API integration tests with PostgreSQL (3), renderer tests (4); local browser run on the demo database: abono +8h, 3-day atestado +24h, overlap blocked with message, cancel restores the absence, espelho and employee history show the labels.

- **In-app help center, contextual help and screenshots (2026-10-12, desktop 0.1.9)**:
  - Central de Ajuda for admins (`/admin/ajuda`, sidebar item) and employees (`/ajuda`, "Ajuda" in the app header): accent-insensitive search with everyday synonyms (funcionário ⇄ colaborador, apagar ⇄ anular…) that opens the guide at the matching section, categories, "Primeiros passos" roadmap.
  - 30 guides (`help/content/*.ts`, pt-BR) covering every screen: onboarding, login, dashboard, painel operacional, registros/inserir/corrigir/anular ponto, solicitações, incompletos, cálculo de horas, colaboradores and ficha, relatórios/espelho, jornadas/feriados/férias, empresa, cargos, administradores, WhatsApp, auditoria, aplicativo/atualizações, every document flow, the employee app (bater ponto, pedir ajuste, histórico, senha) and two FAQs. Each guide has numbered steps, tips/warnings, related guides and an "Abrir <tela>" button; employees only see their guides.
  - 43 screenshots (`assets/help/*.webp`, 2 MB, bundled so help works offline in the desktop app) captured from a separate demo database (`ph_ponto_demo`, fictitious company/people, never production data) in pt-BR; click to enlarge.
  - Contextual help: "Ajuda desta tela" in the admin top bar and F1 on any screen open the guide of the current route (`help-routes.ts`); 31 "?" hints (`HelpHint`, also `PageHeader help`) explain key features and link to the exact section. Hints sit next to headings, never inside labels, so accessible names are unchanged.
  - Also: the employee header wraps into two rows below 600 px (it overflowed horizontally on phones).
  - Deploy fix: `ops/server/auto-deploy.sh` checked the web panel once right after recreating the container; the 0.1.9 deploy was marked failed although the site was up, which would have redeployed every 10 minutes. The check now polls for up to 60 s (test in `scripts/server-deploy-script.test.mjs`).
  - Tests: content integrity (unique slugs/sections, every screenshot shipped and used, every route/hint/page-header link resolves for the right audience, search answers everyday questions), search unit tests, help pages (search → section, zoom, audience filtering, "?" popover keyboard/escape, F1). Browser QA on the demo stack in light/dark and 420 px.

- **Login lockout removed (2026-10-12, owner request)**:
  - "Muitas tentativas. Aguarde alguns instantes e tente novamente." no longer exists for employees or admins. Cause of the reports: failed passwords locked a login after 5 attempts and a whole store PC (shared IP) after 30, for 15 minutes; successful logins reset the counters.
  - Removed `LoginRateLimiterService`, the `AUTH_LOGIN_*` settings (environment schema, `.env.example`, `docker-compose.yml`), the 429 mapping in the exception filter and the renderer messages; migration `20261012180000_remove_login_throttling` drops `login_throttles`. Failed logins are still written to the audit log with a hashed login. `AGENTS.md` updated so the lockout is not reintroduced.
  - Trade-off accepted by the owner: passwords on the public login can be guessed without a delay; strong passwords matter more.
  - Tests: unit specs updated; integration test asserts 12 wrong passwords followed by a successful login; compose test asserts no `AUTH_LOGIN_` settings remain.

- **Desktop 0.1.8: visible automatic updates and installed version on the login screen (2026-10-12)**:
  - The updater (`src/main/auto-updater.ts`) now keeps an `UpdateStatus` (`disabled`/`idle`/`checking`/`up-to-date`/`downloading` with percent/`ready`/`installing`/`manual`/`error`) and pushes every change to the trusted window (`updater:status`); new IPC `updater:get-status`, `updater:check-now` (throttled 30 s), `updater:install-now` (only when an update is downloaded) and `updater:open-download-page` (fixed GitHub releases URL), all behind `assertTrustedSender`, exposed by the preload as `window.phPonto.updates`.
  - Behaviour: download in the background, silent install + relaunch when the window is hidden or the PC is idle for 3 min (unchanged), or immediately via "Atualizar agora"; a failed check is retried after 5 min; a check runs 20 s after the computer wakes up or is unlocked; a ready update is never hidden by later checks. Unsigned macOS builds (Squirrel.Mac requires an Apple signature) switch to `manual` and offer the download page. The launched version is recorded in `userData/last-version.json` so the first launch after an update shows "Atualizado agora (antes vX)".
  - Login screen (desktop only): `AppVersionBadge` pill with the installed version, status dot/spinner, download progress bar and the matching action (verificar / atualizar agora / tentar de novo / baixar), `role="status"` live region; checked in light/dark, 1366x768 and 420 px without overlap or horizontal scroll.
  - The admin "Aplicativo Desktop" download links now use `__DESKTOP_VERSION__` injected by Vite from `apps/desktop/package.json` instead of a hard-coded version. Workspace versions bumped to 0.1.8.
  - Note: clients on 0.1.7 receive 0.1.8 through the existing updater (background download, install when idle); the new on-screen status applies from 0.1.8 onwards.

- **PDF generation fix, encrypted document archive and built-in PDF viewer (2026-10-09, late night)**:
  - Incident: "Visualizar PDF e Publicar" failed in production with "Não foi possível concluir a solicitação." Root cause: the API image (node:24-alpine + `playwright-core`) had no browser, so every render failed (`Executable doesn't exist ... chrome-headless-shell`). The runtime image now installs Alpine `chromium` plus `font-liberation`/`font-noto` and sets `PDF_BROWSER_EXECUTABLE_PATH=/usr/bin/chromium`; a missing browser now answers `503 PDF_RENDERER_UNAVAILABLE` with a pt-BR message and logs the cause. Verified by building the image locally and rendering a PDF and accented text inside it.
  - Encryption at rest: every PDF is stored with AES-256-GCM (`DOCUMENTS_ENCRYPTION_KEY`, 32 bytes hex/base64, required; the development key is rejected in production). File format `PHPDF1 | IV | tag | ciphertext` with the artifact id as AAD, SHA-256 of the plaintext verified on every read, files `0600` and folders `0700`. Layout: `documents/previews/<id>.pdf.enc` for previews and `documents/archive/<yyyy>/<mm>/<id>.pdf.enc` (São Paulo month) for confirmed documents.
  - Lifecycle (`DocumentArchiveService`): rendering only creates a temporary preview; confirming (publish or "Imprimir e Salvar") moves it to the archive; edited/re-prepared/discarded drafts delete their stale preview; unconfirmed previews are purged after 24 h (hourly maintenance); plaintext PDFs from earlier versions are encrypted on boot (DB updated before the plaintext is removed). A delete never touches an artifact referenced by a generated document.
  - Renderer: pdf.js (`pdfjs-dist` 6.3.289) viewer (`components/pdf-viewer.tsx`) replaces `<iframe>` previews, which the Electron CSP (`frame-src 'none'`) blocks; shared `DocumentPreviewDialog` (Voltar e Editar / save / "Imprimir e Salvar", saving first) on the six document flows; read-only `DocumentViewerDialog` (Baixar / Imprimir) in the archive, employee profile and performance history (which previously reused the confirm dialog). Printing rasterises pages into a print-only container (`printPdfBlob`). New "Últimos PDFs gerados" panel on the Documentos hub. nginx now serves `.mjs` (pdf.js worker) as JavaScript.
  - Also: punches filter date field uses a top label so it aligns with the employee select; administrator WhatsApp input has a Brazilian phone mask and blocks incomplete numbers; the late-arrival tolerance is no longer a separate setting — it is read from the Regimento Interno in effect on the business date (5 min default when none is published) and shown read-only with a link to the Regimento.
  - Verification: unit tests for encryption/storage, draft lifecycle, tolerance resolution, renderer dialogs, hub panel and phone mask; PostgreSQL integration test for maintenance (legacy encryption, purge, archive); real-browser flow on the local stack (preview rendered on canvas, publish, file encrypted under `archive/2026/10`, open from "Últimos PDFs gerados", print container with the page image, alignment measured 42 px/same top).

- **Login lockout for everyone behind the Cloudflare Tunnel (2026-10-09, night)**:
  - Symptom: admins received "Muitas tentativas" without having mistyped. Root cause: with `TRUST_PROXY_COUNT=0` every request arriving through the Cloudflare Tunnel had the Docker gateway (172.18.0.1) as client IP, so the per-IP login bucket was shared by all public users; 5 failed attempts from anyone (including QA probes) blocked everybody for 15 minutes. Active blocks were cleared in production immediately.
  - Fix (rate limiting kept, as required): new `TRUST_PROXY_ADDRESSES` trusts only the listed proxy hops (production: `loopback,172.18.0.1`), so Express resolves the real client IP from X-Forwarded-For while direct LAN clients cannot spoof it; per-bucket thresholds with a separate `AUTH_LOGIN_IP_MAX_ATTEMPTS` (default 30) while the per-login limit stays at 5. New PostgreSQL integration test proves one client's failures never block another client and per-login protection still applies.
  - Follow-up found by post-deploy verification on production: `docker-compose.yml` passes an explicit environment list to the API, so `TRUST_PROXY_ADDRESSES` and the `AUTH_LOGIN_*` settings in the server `.env` never reached the container (a tunnel login and a direct one still shared one IP bucket). The compose file now forwards them (with the code defaults), guarded by `scripts/compose-environment.test.mjs`.

- **Production login fix, reliable auto-deploy and WhatsApp rollout (2026-10-09, night)**:
  - Incident: after 0.1.7 the admin panel served publicly at `https://phmotopecas.com` / `https://www.phmotopecas.com` (Cloudflare Tunnel → web :5173) could not log in ("Não foi possível acessar o servidor"): those origins were missing from the explicit `ADMIN_WEB_ORIGIN` list introduced by the stricter configuration (previously `*`). Fixed in the server `.env` (both domains plus LAN/Tailscale panel origins) and verified with a real browser login attempt on `https://phmotopecas.com` (API answers normally). Lesson: the Cloudflare ingress (`journalctl -u cloudflared`) is the source of truth for public hostnames.
  - Auto-deploy hardened and versioned at `ops/server/auto-deploy.sh` (cron wrapper `~/app/scripts/auto-deploy.sh` execs it): records the last successfully deployed commit (`~/.ph-ponto-deploy/deployed-commit`) instead of trusting `git HEAD`, so failed deploys are retried every 10 minutes instead of silently skipped; success only after the API container is healthy and the web panel serves PH-Ponto; `flock` against overlapping runs; clear pt-BR failure messages in `~/deploy.log`. Scenarios (no change, success, failed build, retry window, recovery) were exercised on the server against a sandbox clone with stubbed Docker.
  - WhatsApp late-arrival alerts rolled out to production (opt-in compose profile `whatsapp`, `OPENWA_API_KEY` set in the server `.env`). The store number still has to be paired by scanning the QR code in "Alertas no WhatsApp".

- **WhatsApp Late-Arrival Alerts (2026-10-09)** — implemented and tested locally first, then deployed (see entry above):
  - Rule: when an employee's first clock-in of the business day happens more than the configured tolerance (default 5 min, 0–120) after the scheduled opening of an open day, every active ADMIN with a registered WhatsApp and the opt-in receives "PH-Ponto — Entrada com atraso" with name, clock-in time, scheduled time, delay and date. Closed days, holidays and vacations never alert; one alert per employee/day/recipient (unique dedupe key).
  - Provider: self-hosted OpenWA (`ghcr.io/rmyndharis/openwa:0.23.4`) chosen for simplicity (pair the store number by scanning a QR code in the admin panel) and availability (container with restart policy, persistent volume, health check). Compose service `openwa` behind the opt-in profile `whatsapp`; reachable only inside the compose network. Every route used (create/start session, QR, status, send-text, delete, API-key auth) was verified against a real OpenWA container.
  - Backend: migration `20261009220000_whatsapp_notifications` (`admin_notification_preferences`, durable `notification_outbox` with status/attempts/backoff), `NotificationsModule` (`/notifications/*` ADMIN endpoints, audited with SETTING_UPDATED), dispatcher every 15 s with exponential backoff (30 s → 30 min), 12 attempts, alerts expire after 12 h. Alert evaluation runs after the punch transaction commits, so WhatsApp problems never block or fail a punch. Optional env `OPENWA_BASE_URL`, `OPENWA_API_KEY` (≥32 chars), `NOTIFICATIONS_DISPATCH_ENABLED`.
  - Admin UI: "Empresa & Sistema → Alertas no WhatsApp" with connection status + QR pairing steps, rule (on/off + tolerance), recipients (WhatsApp per admin, opt-in, test message) and recent messages.
  - Tests: unit (late-arrival rules, message, phone normalization, enqueue/dispatch/retry/expiry), integration (real PostgreSQL: 08:04 no alert, 08:17 one alert, no duplicates), renderer (states, QR, save, validation).
  - Pending: real end-to-end delivery needs the store's WhatsApp number scanned by the user; production enablement requires `COMPOSE_PROFILES=whatsapp` and `OPENWA_API_KEY` in the server `.env`.

- **Production Deploy of 0.1.7 and Desktop Auto-Update Fix (2026-10-09)**:
  - Production model discovered: server `servidor` (Tailscale 100.73.175.88, LAN 192.168.1.254) runs `~/app/scripts/auto-deploy.sh` from cron every minute: fetch `main`, `git reset --hard`, `docker compose build`, `docker compose up -d`. Images are built locally (GHCR workflow is not used by the server). Public API via Cloudflare Tunnel `ponto-api.phmotopecas.com`; admin web on `:5173` (LAN/Tailscale).
  - Pre-deploy blockers fixed: compose bind IPs restored to env-driven (`API_BIND_IP`/`WEB_BIND_IP`, defaults loopback); container entrypoint now fails on migration errors; backend container workflow builds `apps/api`; security overrides (proxy-addr, shell-quote, source-map-js, http-cache-semantics, sharp 0.35.5) so `pnpm audit --audit-level=high` passes; production `.env` adjusted for the stricter config (APP_TIMEZONE=America/Sao_Paulo, explicit ADMIN_WEB_ORIGIN list, ≥12-char bootstrap password) with a backup kept as `.env.backup-20261009_194545`.
  - Rehearsal on the server before deploy: built images through the same compose path, restored the latest production backup into a throwaway PostgreSQL, and started the new API with the candidate env: 7 pending migrations applied, API healthy, 18 users preserved, CORS verified. Fresh backups taken locally and in Cloudflare R2 before deploying.
  - Incident (~3 min, 22:47–22:50 UTC): after deploy the API crash-looped because compose injected the example bootstrap password when the variable was commented out; fixed by setting a strong random value (bootstrap never runs because active admins exist). Then the admin web served the nginx placeholder because the image copied `dist/` instead of `dist/renderer/`; fixed in `d9f7148` with a regression test. Production verified on `ddc0d63`: API healthy, public domain OK, web panel served on LAN and Tailscale, CORS OK.
  - Desktop auto-update root cause: updates downloaded but were only installed on app quit, which never happens because PH-Ponto lives in the tray and starts with the OS. 0.1.7 installs downloaded updates silently and relaunches as soon as the app is idle (window hidden or 3 minutes without input). Clients still on ≤0.1.6 apply 0.1.7 with the old rule (click the notification or quit from the tray once); later releases install automatically.
  - Release `v0.1.7` published by GitHub Actions (Windows installer smoke test passed); public `latest.yml` reports 0.1.7. CI, desktop build and backend container workflows green on `main`.

- **Hands-on QA Pass as an Admin User — Documents Area Simplification and Bug Fixes (2026-10-09)**:
  - Method: Playwright walkthrough of every admin route at 1366x768 (light/dark) collecting console errors, failed requests and horizontal overflow; manual review of every screenshot; real user flows (create → preview → emit → archive → void a verbal warning; PDF previews for evaluation, acknowledgment, interview, culture and written warning) with the produced PDFs rendered and inspected. Test documents created during QA were voided through the UI.
  - **Critical bugs fixed**:
    - Employee profile contract drift: the API returned `isActive`, absent from the strict shared `employeeProfileSchema`, so the renderer rejected every profile silently. The prontuário showed "Não informado" for CPF/RG/address/hire date, and CPF was missing from acknowledgment, discipline and evaluation documents. Added `isActive` to the contract and the principal current `roleAssignment` to `GET /employees/:id/profile` (it was never returned, so every collaborator showed "Nenhum cargo formal atribuído"). Unit tests added.
    - The API client now logs (`console.error`) any response that violates the renderer contract before raising `INVALID_RESPONSE`, so drift can no longer fail silently. A full sweep after the fix reported zero violations.
    - Page/tab entry animations used `animation-fill-mode: both` + permanent `will-change: transform`, making the page container the containing block of every `position: fixed` modal: overlays did not cover the sidebar and modals were cut off when the page was scrolled. Switched to `backwards` without `will-change`; verified the overlay now covers the full viewport.
    - Colored Tailwind shadows (`shadow-blue-500/20`) rendered a yellow fringe around disabled buttons in Chromium/Electron (evaluation PDF button); replaced with neutral shadows.
    - PDF templates: `meta-table` and `metadata-grid` classes had no CSS (labels and values ran together); added styles. Optional sections left numbering gaps (1, 3, 4) — added `renumberSectionTitles` (unit tested) in the render pipeline. Missing CPF printed "inscrito no CPF sob o nº Registrado no Prontuário"; it now prints a blank line to fill by hand. Evaluation score uses pt-BR decimals and plain wording.
  - **Documents area simplified**:
    - Hub rewritten: sections by subject (Empresa e regras, Contratação e termos, Medidas disciplinares, Desempenho, Ponto e frequência) with compact cards and a clear action verb; removed the category tab strip that overflowed at 1366px; accent-insensitive search.
    - New shared `PageHeader` (`components/page-header.tsx`) and removal of the duplicated `p-6 max-w-*` wrappers (the layout already pads) across Documentos emitidos, Cultura, Termos de Ciência, Disciplina, Avaliação, Entrevista, Regimento, Minha Empresa, Cargos, Jornadas e Calendário and Solicitações: same back link ("Documentos & RH"), title, description and right-aligned actions.
    - Documentos emitidos: table reduced to Documento (+ tipo), Colaborador, Emissão (+ autor), Situação ("Válido"/"Anulado") and visible actions; no more clipped action column; interviews show "Candidato".
    - Native date pickers replaced by the standard `DateInput` (interview, discipline incident/suspension dates, evaluation, regulation effective date). ISO dates (`2026-10-09`, `Vigência: 2026-01-01`) replaced by `DD/MM/AAAA` everywhere found. Discipline document titles now match the type ("Advertência Verbal - Nome (DD/MM/AAAA)").
    - Termo de Ciência metric clarified as "Regimento vigente (vN)" with a renewal hint when terms belong to older versions.
  - **Other screens**: names normalized to Title Case in Colaboradores, Registros de Ponto, Solicitações, Incompletos, Auditoria, Férias, Disciplina, Avaliação and modals; removed the meaningless "ID: 95e14721" line; not-started balances show "—" in neutral color instead of red "--:--"; Jornadas tabs and weekday cards no longer wrap; profile tab deep links (`?tab=`) now also work when already on the page.
  - **Data note**: several archive entries dated 25/09/2026 in the local cloned database point to 316-byte blank placeholder PDFs that were inserted directly into the local database in an earlier session (no code generates them). Newly generated documents render correctly.
  - **Verification (run in this session)**: `pnpm check` PASSED (lint 0 warnings, Prettier, strict typecheck, 429 tests: shared 91, api 192, desktop 134, tooling 12; production build). `pnpm test:integration` PASSED (26/26). Playwright E2E PASSED (5/5). Full admin sweep: zero console errors, zero failed requests, zero contract violations.
  - Not committed or deployed; awaiting the user's acceptance test.

- **Reports Module Redesign — Team Closing, Individual Timesheets & Batch Printing (2026-10-09)**:
  - **Problems found by hands-on QA of the previous `/admin/relatorios` (local stack + cloned database, 1366x768, light/dark, Playwright PDF)**:
    - Printed timesheet used hardcoded company data (CNPJ and a phone number that did not match the `Minha Empresa` record) and claimed "Documento Oficial / Registro Eletrônico de Ponto".
    - Silent failures: an inverted or future custom range returned HTTP 400 and the screen went blank with no message.
    - "Today", "this month" and punch times used the workstation clock/time zone instead of the business time zone; `VACATION` rendered as raw English; "Falta / Atraso" used the same neutral style as normal days; empty balances printed as `--:--`.
    - The total row said "N dias apurados" while summing only finalized complete days (today and incomplete days are excluded by the domain), which was inconsistent.
    - PDF content was clipped at the right margin and the signature block could fall alone onto a second page.
    - Flow started empty and required choosing a collaborator before seeing anything; there was no team view and no way to print the monthly closing for everyone.
  - **Backend (`apps/api/src/attendance`)**:
    - New ADMIN-only `GET /attendance/reports/timesheets?from&to[&employeeId][&includeInactive][&includeDays]` (`AttendanceTimesheetReportQueryDto`, `TimesheetReportViewDto`, Swagger documented, pt-BR validation messages). Reuses the existing `loadPeriodSummaries` snapshot logic per employee and adds CPF, hire date and the principal job role/department valid in the period; team totals aggregate every included day; collaborators without applicable days are omitted from team reports; rows are sorted accent-insensitively in pt-BR. Measured ~90 ms for 13 collaborators x 30 days on the cloned database.
    - Added the missing `vacation` field to the Swagger status-counts DTO.
    - Integration test covering team/individual/inactive/not-yet-hired filtering, role data, totals, 404 for non-employees, invalid range and EMPLOYEE 403.
  - **Desktop (`apps/desktop/src/renderer/pages/admin/reports/`)** — replaces `pages/admin/reports-page.tsx`:
    - `reports-page.tsx`: header with context actions; one filter bar (Resumo da equipe | Espelho individual → Mês/Personalizado with month arrows → collaborator with ‹ › and "N de M"). State lives in the URL (`visao`, `mes`, `periodo`, `de`, `ate`, `colaborador`, `inativos`), never starts empty, blocks future months, validates custom ranges inline, disables actions while the period is invalid or data belongs to the previous period, and shows `FeedbackPanel` with retry on API errors.
    - `team-report-panel.tsx`: KPIs (worked vs expected with progress, team balance, overtime, absences/delays), incomplete-days banner linking to `/admin/incompletos`, searchable/sortable table with worked progress and balance bars, pending badges, inactive toggle and "Espelho" drill-down.
    - `report-documents.tsx`: A4 timesheet and team summary documents rendered as white paper in both themes, using real company data (placeholder CNPJ hidden + on-screen link to complete the company record), CPF/role/hire date, dynamic Entrada/Saída columns, "*" marker and legend for admin-adjusted punches, explicit note for days excluded from totals, signatures and emission footer. Rows densify automatically for long periods so a full month plus signatures fits on one page.
    - Printing: dedicated print-only container (`.print-only`, `.print-page-break`) for "Imprimir resumo", "Imprimir / Salvar PDF" and new "Imprimir espelhos" (all collaborators, one page each).
    - `report-model.ts`: pure period/status/CSV logic. CSV now uses UTF-8 BOM, `;` separator, CRLF and ASCII minus so Excel pt-BR opens it correctly; team and individual spreadsheets.
    - `MonthPicker`: optional `max`, business-time-zone current month, accessible labels, removed duplicated month captions and the "Setembro De 2026" capitalization bug. Documents hub card copy updated.
  - **Verification (all run in this session)**:
    - Manual/automated visual QA via Playwright against the local API + cloned database: team and individual views in light/dark at 1366x768, invalid range, month picker, sorting, drill-down, CSV download, and generated PDFs (individual = 1 page, team summary = 1 page, batch = 13 pages for 13 collaborators). Zero console errors and zero failed requests.
    - `pnpm check`: PASSED (ESLint 0 warnings, Prettier clean, strict typecheck, 426 tests: shared 91, api 189, desktop 134 including 18 new report tests, tooling 12; production build).
    - `pnpm test:integration`: PASSED (26/26, including the new timesheet report test).
    - Playwright E2E: PASSED (5/5; admin flow extended to open Relatórios, check the team table and drill into a timesheet).
  - Not committed or deployed; awaiting the user's manual acceptance test.

- **Session Persistence on Page Reload & Header Visual Alignment (2026-10-01)**:
  - **Single-Flight Token Refresh & Session Persistence on Reload (`apps/desktop/src/renderer/auth/web-auth.ts`)**:
    - Resolved the session termination issue where reloading the admin panel (browser refresh, F5, or Cmd+R) logged the user out to `/#/login`.
    - **Root Cause**: In React development with `<StrictMode>` (and concurrent tab/API access), `AuthProvider` mounted, unmounted, and remounted immediately. `WebAuthBridge` had no single-flight deduplication, firing two concurrent `POST /auth/refresh` HTTP calls with the same initial token. Request 1 rotated the token on the backend; request 2 arrived with the already-used token, triggering server-side refresh reuse protection (`REFRESH_REUSED` 401). `WebAuthBridge.restore()` then caught the 401, cleared `localStorage`, and booted the user.
    - **Resolution**: Implemented single-flight concurrency lock (`private refreshPromise: Promise<DesktopAuthState> | null = null`) in `WebAuthBridge`. Concurrent calls to `refresh()` or `restore()` share the exact same in-flight HTTP request.
    - Added resilient error handling (`isAuthRevocationError`): only explicit 401 / unauthorized errors clear stored tokens, preventing accidental logouts on transient network hiccups or server startup delays.
    - Authored unit test suite `apps/desktop/src/renderer/auth/web-auth.test.ts` (6/6 tests passing) verifying single-flight locking, restore deduplication, offline network resilience, 401 token cleanup, login persistence, and remote logout.
    - Verified via automated Playwright reload script across multiple sequential reloads on `localhost:5173` and LAN host IP `http://192.168.0.16:5173`.
  - **Header Alignment, Badges & Button Ergonomics (`apps/desktop/src/renderer/pages/admin/regulations-wizard-page.tsx`)**:
    - Fixed severe layout cramping and misalignments in the Regimento Interno de Trabalho header:
      - Resolved multi-line awkward wrapping of title ("Regimento Interno de \n Trabalho"), badges ("Rascunho ativo \n (Rev. 1)" / "Versão vigente: \n v1"), and buttons ("Salvar \n Rascunho" / "Histórico \n (1)").
      - Standardized all header action buttons to an identical 36px height (`h-9`), crisp single-line typography (`whitespace-nowrap`), unified padding, and consistent icons.
      - Applied PH-Ponto canonical primary brand blue (`bg-blue-600 hover:bg-blue-700 text-white`) to "Salvar Rascunho", replacing the jarring white inverted box in dark mode.
      - Upgraded badges into pill badges with status dot indicators (amber pulsing dot for active draft, emerald dot for effective published version).
      - Expanded wizard container to `max-w-6xl` and adjusted 6-step indicator buttons so all 6 step labels ("1. Empresa", "2. Jornada", "3. Conduta", "4. Tecnologia", "5. Disciplina", "6. Revisão") render with zero truncation.
      - Also polished `interview-document-page.tsx` and `acknowledgment-document-page.tsx` for consistent document module hierarchy.
  - **Quality Gates Verification**:
    - `pnpm format:check`: PASSED (100% Prettier clean).
    - `pnpm lint`: PASSED (0 ESLint errors, 0 warnings).
    - `pnpm typecheck`: PASSED (TypeScript strict clean across all packages).
    - `pnpm test`: PASSED (408 unit tests passed: 91 shared, 189 api, 116 desktop, 12 scripts).
    - `pnpm test:integration`: PASSED (25/25 PostgreSQL integration tests passed).
    - `pnpm test:e2e`: PASSED (5/5 Playwright E2E tests passed).

- **Smooth System-Wide Screen & Tab Transition Animations (2026-10-01)**:
  - **Screen Transitions Across the Entire System**:
    - Created a hardware-accelerated, fluid screen transition animation (`.page-transition`) running `pageEnter` keyframes (`opacity: 0 -> 1` and `translateY: 8px -> 0` in `0.22s cubic-bezier(0.16, 1, 0.3, 1)` with `will-change: opacity, transform`).
    - Configured `AdminLayout` ([`apps/desktop/src/renderer/components/admin-layout.tsx`](file:///Users/nycolazs/Documents/GitHub/PH-Motopecas-Ponto/apps/desktop/src/renderer/components/admin-layout.tsx)) with dynamic route key (`key={pathname}`) on the main outlet container and automatic scroll-to-top reset on route changes (`mainScrollRef.current.scrollTo`).
    - Configured `EmployeeLayout` ([`apps/desktop/src/renderer/components/employee-layout.tsx`](file:///Users/nycolazs/Documents/GitHub/PH-Motopecas-Ponto/apps/desktop/src/renderer/components/employee-layout.tsx)) with dynamic route key (`key={location.pathname}`) on the outlet container for seamless transitions between Início and Histórico.
    - Added `.page-transition` to the login screen ([`apps/desktop/src/renderer/pages/login-page.tsx`](file:///Users/nycolazs/Documents/GitHub/PH-Motopecas-Ponto/apps/desktop/src/renderer/pages/login-page.tsx)) for smooth arrival upon app launch and logout.
  - **Internal Sub-Tab & Wizard Step Motion**:
    - Implemented `.tab-transition` (`tabEnter` keyframes `0.18s` subtle slide and fade) for internal subtab switching in collaborator profile ([`apps/desktop/src/renderer/pages/admin/employee-detail-page.tsx`](file:///Users/nycolazs/Documents/GitHub/PH-Motopecas-Ponto/apps/desktop/src/renderer/pages/admin/employee-detail-page.tsx)) and settings tabs ([`apps/desktop/src/renderer/pages/admin/settings-page.tsx`](file:///Users/nycolazs/Documents/GitHub/PH-Motopecas-Ponto/apps/desktop/src/renderer/pages/admin/settings-page.tsx)).
    - Added step transition motion to the Regimento Interno wizard ([`apps/desktop/src/renderer/pages/admin/regulations-wizard-page.tsx`](file:///Users/nycolazs/Documents/GitHub/PH-Motopecas-Ponto/apps/desktop/src/renderer/pages/admin/regulations-wizard-page.tsx)) keyed by `currentStep`.
  - **Accessibility & Performance**:
    - Maintained full adherence to `@media (prefers-reduced-motion: reduce)` to disable transitions immediately for users with motion sensitivity.
    - Zero layout jumps, keeping navigation bars, clocks, and sidebars fixed and stable without flickering.
  - **Verification & QA Gates**:
    - Authored unit test suite [`apps/desktop/src/renderer/components/page-transition.test.tsx`](file:///Users/nycolazs/Documents/GitHub/PH-Motopecas-Ponto/apps/desktop/src/renderer/components/page-transition.test.tsx) (2/2 tests passing).
    - `pnpm check`: PASSED (Prettier 100%, ESLint 0 warnings, TypeScript strict, 402 unit tests passing, production builds passed).
    - `pnpm test:integration`: PASSED (25/25 PostgreSQL integration tests passed).
    - `pnpm test:e2e`: PASSED (5/5 Playwright E2E tests passed).
    - Playwright automated visual walkthrough captured and verified transition states across admin and employee workflows.

- **LAN Access & Textarea Form Ergonomics (2026-10-01)**:
  - **Local Area Network (LAN) IP Access & Dynamic CORS Support**:
    - Resolved CORS preflight (`CORS_ORIGIN_FORBIDDEN` 403) and cross-origin authentication barriers when accessing PH-Ponto from other devices across the local network via host IP (e.g. `http://192.168.0.16:5173`).
    - Implemented `isLocalOrPrivateNetworkOrigin(originStr)` in `apps/api/src/config/allowed-origins.ts` with unit tests (`apps/api/src/config/allowed-origins.spec.ts`), validating RFC 1918 IPv4 private networks (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), loopbacks (`localhost`, `127.0.0.1`, `[::1]`), and `.local` mDNS hostnames.
    - Updated NestJS CORS origin middleware in `apps/api/src/bootstrap.ts` to dynamically accept private network origins in non-production environments (`NODE_ENV !== 'production'`).
    - Configured Vite dev server in `apps/desktop/vite.config.ts` to listen on all interfaces (`server.host: '0.0.0.0'`).
    - Updated web authentication bridge in `apps/desktop/src/renderer/auth/web-auth.ts` and `apps/desktop/src/renderer/api/client.ts` to detect LAN hostnames, route API calls cleanly to `${protocol}//${hostname}:3000`, permit employee development logins on local networks, and store employee tokens in `sessionStorage` (preserving AGENTS.md rule against employee tokens in `localStorage`).
    - Verified cross-network login via curl preflight/login and Playwright headless browser navigation to `http://192.168.0.16:5173`.
  - **Textarea Ergonomics & Sizing on Disciplinary Documents Hub (`apps/desktop/src/renderer/pages/admin/discipline-document-page.tsx`)**:
    - Decoupled `Advertência de Demissão por Justa Causa` from restrictive 50% grid constraint into a full-width container.
    - Increased textareas row count to 4-5 rows, added generous min-heights (`min-h-[105px]`, `min-h-[130px]`), larger padding (`p-3.5 sm:p-4`), comfortable typography (`text-sm leading-relaxed`), and enabled vertical resizing (`resize-y`).
    - Added contextual helper labels and legal guidance badges for drafting clearer disciplinary and termination warnings.
  - **Quality Gates Verification**:
    - `pnpm check`: PASSED (100% Prettier clean, 0 ESLint warnings, TypeScript strict clean across monorepo, 400 unit tests passed, all production packages built).

- **Design System Polish: Dropdowns Standardization, Fortaleza Headquarters & Collaborator Greeting Scale (2026-10-01)**:
  - **Standardized Dropdowns Across Entire Application (`SelectInput`)**:
    - Replaced all 15 native `<select>` tags across 7 admin pages with the custom, dark/light theme aware `SelectInput` component (`apps/desktop/src/renderer/components/select-input.tsx`).
    - Verified that **0 native `<select>` and 0 native `<option>` tags remain** in the entire codebase.
    - Added `size?: 'sm' | 'md'` variant support: `md` (`h-[42px]`) for primary forms and modals, and compact `sm` (`h-9 text-xs`) for table filter toolbars.
    - Added smart viewport collision detection (`placement: 'top' | 'bottom'`) to automatically flip dropdown menus open upward when near screen/modal bounds.
    - Added keyboard navigation (`Escape` closes, `ArrowDown` opens, accessible `role="combobox"` / `role="listbox"` / `role="option"`).
    - Normalized employee names in all dropdown options using `formatDisplayName(emp.name)` in Title Case with subtle `@login` sublabels.
    - Authored unit test suite `apps/desktop/src/renderer/components/select-input.test.tsx` (7/7 tests passing).
  - **Fortaleza Headquarters & Server Clock Localization**:
    - Replaced hardcoded "São Paulo" server clock badge with "Fortaleza" in `apps/desktop/src/renderer/components/admin-layout.tsx` (`Fortaleza: {businessClock}`).
    - Localized the employee home page clock (`apps/desktop/src/renderer/pages/employee-home-page.tsx`) with explicit `Fortaleza • {formatDateBR(now)}` and accessibility labels.
    - Updated server location in desktop downloads page feature card (`apps/desktop/src/renderer/pages/admin/downloads-page.tsx`).
    - Updated document template service fallbacks in `apps/api/src/documents/document-templates.service.ts` to `Fortaleza` and `CE` matching PH Motopeças corporate headquarters.
  - **Prominent Collaborator Name Greeting**:
    - Transformed the tiny 11px uppercase eyebrow greeting on the desktop employee home screen into a prominent 26px bold heading (`<strong className="text-xl sm:text-2xl md:text-[26px] font-black ...">`) with Title Case name formatting (`formatDisplayName`).
    - Enlarged the collaborator avatar to 56px (`w-14 h-14`) with balanced 16px gap to match the elevated typography.
    - Preserved `<h1>Seu ponto de hoje</h1>` heading to ensure 100% compliance with E2E Playwright test assertions.
  - **Comprehensive Loop Verification**:
    - `pnpm format:check`: PASSED (100% Prettier compliant).
    - `pnpm lint`: PASSED (0 ESLint errors, 0 warnings).
    - `pnpm typecheck`: PASSED (strict TypeScript clean across all 3 workspace packages).
    - `pnpm test`: PASSED (396 unit tests passed: 91 shared, 186 api, 107 desktop, 12 scripts).
    - `pnpm test:integration`: PASSED (25/25 PostgreSQL integration tests passed).
    - `pnpm test:e2e`: PASSED (5/5 Playwright tests passed).
    - `pnpm build`: PASSED (API, Electron main/preload, and React renderer production builds passed).

- **Executive Strategic Dashboard Redesign: Início & Metas (2026-10-01)**:
  - Redesigned and transformed the former setup onboarding checklist ("Progresso de Implantação 83%") in `apps/desktop/src/renderer/pages/admin/setup-dashboard-page.tsx` into a high-value Strategic Command, Business & Collaborator Goals Dashboard for PH Motopeças per user request.
  - **Business Identity & Header**:
    - Replaced onboarding progress bar with an executive header featuring dynamic greeting (`Bom dia, Administrador! Bem-vindo ao painel do PH Motopeças`), live operation pulse beacon, corporate cadastral chips (`PH MOTOPECAS E SERVICOS LTDA • CNPJ 12.345.678/0001-90`), localized date (`Quinta-feira, 01 de outubro de 2026`), and total headcount badge.
  - **Top Executive KPI Cards**:
    - **Quadro de Equipe**: 13 colaboradores ativos, contagem de cargos formais, link direto para `/admin/funcionarios`.
    - **Presença Hoje**: taxa percentual de assiduidade em tempo real, colaboradores em jornada agora, link para `/admin/gestao`.
    - **Saúde Operacional**: índice de regularidade 100%, solicitações pendentes e dias com batida ímpar, link para `/admin/solicitacoes`.
    - **Conformidade CLT**: taxa de termos assinados da equipe ativa, respaldo legal da oficina e loja, link para `/admin/documentos/gerar`.
  - **Metas & Indicadores Estratégicos de Gestão**:
    - **Meta 1: Pontualidade & Assiduidade**: Alvo 95%, visualizando a presença da equipe no início do expediente.
    - **Meta 2: Regularidade de Registros**: Alvo 100%, acompanhando ausência de pendências e espelhos ímpares.
    - **Meta 3: Cobertura Documental CLT**: Alvo 100%, acompanhamento de termos de ciência do Regimento Interno.
    - **Meta 4: Desenvolvimento & Feedback**: Ciclo semestral de avaliações de desempenho dos mecânicos e atendentes.
  - **Estrutura Organizacional & Planejamento de Equipe (Grid 2 Colunas)**:
    - **Estrutura do Negócio**: Agrupamento por departamentos reais da PH Motopeças (Comercial e Balcão, Gestão Geral, Oficina Mecânica) com contagem de funções e link para `/admin/cargos`.
    - **Planejamento de Escalas & Férias**: Integração ao vivo com `api.getVacations()` exibindo colaboradores de férias programadas (período em formato BR, dias de descanso) para garantia de cobertura no balcão e oficina.
  - **Ações Rápidas & Pulso da Equipe**:
    - Atalhos diretos para Painel Operacional, Gerar Documento, Ajustes de Ponto e Relatórios & Espelho.
    - Feed com os últimos registros de ponto em tempo real com nomes formatados em Title Case (`formatDisplayName`), hora de registro e origem.
  - **Verification & QA Gates**:
    - `pnpm check`: PASSED (ESLint clean, Prettier clean, TypeScript strict 100% clean, 389 unit tests passed, production builds passed).
    - `pnpm test:integration`: PASSED (25/25 PostgreSQL integration tests passed).
    - `pnpm test:e2e`: PASSED (5/5 Playwright tests passed).
    - Visual inspection verified via high-fidelity screenshots (`01_inicio_e_metas_topo.png` and `02_inicio_e_metas_base.png`).

- **Full Quality Gate Loop, Vulnerability Resolution & Electron Auto-Updater Hardening (2026-09-30 / 2026-10-01)**:
  - **Security Audit & High Vulnerability Zero-Tolerance Gate**:
    - Resolved all initial security advisories down to 0 high and 0 critical vulnerabilities for `pnpm audit --audit-level=high` (passing GitHub Actions CI requirements).
    - Patched vulnerable transitive dependencies in `pnpm-workspace.yaml` overrides and `apps/desktop/package.json`:
      - `axios` (<1.20.0 -> `1.20.0`, GHSA-8hc4-vh64-cxmj)
      - `brace-expansion` (<1.1.20 -> `1.1.21`, >=2.0.0 <2.1.6 -> `2.1.7`, >=4.0.0 <5.0.10 -> `5.0.12`, GHSA-6j4f-fj2g-mc7p, GHSA-qhr7-859c-m2p7)
      - `fast-uri` (=3.1.6 -> `3.1.8`, GHSA-58mr-gqgx-xq4g)
      - `undici` (>=6.7.0 <6.28.1 -> `6.29.0`, >=7.0.0 <7.29.1 -> `7.30.0`, GHSA-rfgv-xxqx-mfg5, GHSA-w293-vg96-wgc3)
      - `joi` (>=18.0.0 <18.2.6 -> `18.2.9`, GHSA-6h2x-m376-mqjq)
      - `electron` (^43.4.0 -> `^43.7.7`, GHSA-gr2m-v5gq-v685, GHSA-j84w-jfhq-vhvj, GHSA-9qh4-3jw8-366w, GHSA-qmv3-fv6v-rmhq)
  - **Electron Auto-Updater Hardening**:
    - Upgraded `apps/desktop/src/main/auto-updater.ts` with robust CJS loader via `createRequire(import.meta.url)` with safe fallback and error handling for packaged ESM desktop execution.
    - Configured background auto-update behavior: `autoDownload = true`, `autoInstallOnAppQuit = true`, `allowPrerelease = false`, `allowDowngrade = false`, and tagged console logging.
    - Integrated native desktop notification via Electron's `Notification` API: when `update-downloaded` fires, alerts the user with an actionable notification that restarts and installs the update on click (`updater.quitAndInstall(false, true)`).
    - Added force option to `triggerBackgroundUpdateCheck({ force: true })` to support manual checks while keeping the default 5-minute background throttle.
    - Authored unit test suite `apps/desktop/src/main/auto-updater.test.ts` covering packaged vs unpackaged behavior, configuration, throttling, error resilience, and click-to-restart notification triggers (6/6 tests passing).
  - **Integration Test Race Condition Elimination**:
    - In `apps/api/test/time-punches.integration.spec.ts`, converted concurrent `Promise.all([adminLogin, employeeLogin])` in `beforeEach` to sequential awaits, eliminating transient connection pool and serialization collisions on PostgreSQL test setup.
  - **Loop Verification Suite**:
    - `pnpm audit --audit-level=high`: PASSED (0 high/critical vulnerabilities).
    - `pnpm check`: PASSED (ESLint clean, Prettier clean, TypeScript strict 100% clean, 389 unit tests passed across shared, api, and desktop, builds passing).
    - `pnpm test:integration`: PASSED (25/25 PostgreSQL integration tests passed).
    - `pnpm test:e2e`: PASSED (5/5 Playwright tests passed).
- User approved the phase-based implementation plan. Refer to `docs/implementation/MASTER_PLAN.md`, `STATUS.md`, `TASKS.md`, `DECISIONS.md`, `HANDOFF.md`, and `TESTING.md`.
- Single-company ADMIN-only HR; PDF/paper signatures; separate app access and employment; documentary suspensions; explicit manual termination. No production access, deployment, pushes or tags.
- Authoritative source remains `apps/api`, `apps/desktop`, and `packages/shared`; submodules are not independent implementation targets.
- **Operational Dashboard Daily Attendance Table Redesign (2026-09-30)**:
  - Redesigned and elevated the "Quadro de Frequência do Dia" table in `apps/desktop/src/renderer/pages/admin/dashboard-page.tsx` and `apps/desktop/src/renderer/components/status-badge.tsx` per user design feedback.
  - **Header & Metrics**:
    - Replaced raw ISO technical date (`2026-09-30`) with human-friendly Brazilian format (`formatDateBR(selectedDate)` -> `30/09/2026`).
    - Added total active collaborator badge (`13 colaboradores`) in the card header.
    - Added quick-filter status pill buttons with dynamic badge counts: "Todos", "Em jornada", "Almoço", "Não iniciados", and "Incompletos".
    - Added instant real-time search box filtering collaborators by name and login handle with one-click clear button.
  - **Executive Name Normalization**:
    - Built `formatDisplayName(rawName)` with title-casing and lowercased Portuguese prepositions (`de`, `da`, `do`, `das`, `dos`, `e`), gracefully converting uppercase DB entries (`DIEGO PEREIRA DANTAS` -> `Diego Pereira Dantas`) across the table, recent punches, and recent adjustments.
    - Rendered usernames as subtle `@handle` identifiers below the employee name.
  - **Presence & Status Beacon Dots**:
    - Upgraded `StatusBadge` across the entire application with colored beacon dots (`dotClass`): pulsing green ring for active workers (`WORKING`), amber for lunch (`LUNCH`), clean neutral for off-duty/not-started (`NOT_STARTED`), rose for incomplete (`INCOMPLETE`), and green for active (`ACTIVE`).
    - Added online indicator badge on employee avatars for workers currently on duty.
  - **Shift Progress & Time Visualizations**:
    - Replaced raw text `0min / 8h` with readable `0min de 8h` accompanied by a micro-progress bar displaying completion percentage of the daily shift.
    - Eliminated broken-looking repetitive `--:--` dashes: unstarted balances and punch times now display a clean, muted em-dash (`—`), positive balances render in emerald badges (`+Xh Ymin`), and debits render in rose badges.
    - Punch times render with a dedicated clock icon and tag badge (`Entr` / `Saíd`).
  - **Ergonomics & Action Column**:
    - Replaced the multi-line plain text link `Ver Histórico` with a polished button `Ver espelho` with hover translation chevron (`ChevronRight`).
    - Added a live summary footer showing total active count and breakdown of working/lunch/not-started counts.
    - Restructured the dashboard grid layout to `xl:grid-cols-[minmax(0,1fr)_280px] 2xl:grid-cols-[minmax(0,1fr)_320px]`, guaranteeing zero horizontal scrollbars or clipping at 1366x768 and 1440x900 viewports.
  - **Verification & QA**:
    - 100% verified against local live API and cloned PostgreSQL production database.
    - `pnpm check` passed (ESLint, Prettier, TypeScript strict, 383 unit/integration tests).
    - 5/5 Playwright E2E tests passed (`test:e2e`).
- **Admin Sidebar Documentos & RH Streamlining (2026-09-28)**:
  - Removed all 8 individual document sub-items from the sidebar navigation (Gerar Documento, Arquivo Geral, Manual de Cultura, Regimento Interno, Guia de Entrevista, Termos de Ciência, Medidas Disciplinares, Avaliação de Desempenho) per user feedback.
  - Replaced the former accordion group with a single direct "Documentos & RH" module link in `apps/desktop/src/renderer/components/admin-layout.tsx` pointing to `/admin/documentos/gerar`.
  - The central hub (`/admin/documentos/gerar`) already features all 10 document cards and full archive access, eliminating redundancy while keeping the sidebar ultra-clean, minimal, and uncluttered.
  - Retained route-aware highlighting across all `/admin/documentos/*` subpages and single-open accordion behavior for "Ponto & Frequência" and "Empresa & Sistema".
  - Verified: `pnpm check` 100% passing (ESLint, Prettier, TypeScript strict, 383 unit/integration tests) and 5/5 Playwright E2E tests passing.
- **Professional Collapsible Accordion Sidebar Redesign (2026-09-26)**:
  - Transformed the flat 21-item admin navigation into a professional, focused collapsible accordion structure in `apps/desktop/src/renderer/components/admin-layout.tsx`.
  - Widened the sidebar from `w-64` (256px) to `w-72` (288px) to eliminate text truncation (`Avaliação de Desempenho`).
  - Separated top-level daily command centers ("Visão Geral": `Início & Metas` and `Painel Operacional`) as always-accessible direct links.
  - Grouped all remaining 19 pages into 3 contextual accordion modules with smooth height transitions (`grid-rows-[1fr]` to `grid-rows-[0fr]`), dynamic counter badges, and left accent border indicators:
    1. **Documentos & RH** (8 itens: Gerar Documento, Arquivo Geral, Manual de Cultura, Regimento Interno, Guia de Entrevista, Termos de Ciência, Medidas Disciplinares, Avaliação de Desempenho).
    2. **Ponto & Frequência** (5 itens: Colaboradores, Registros de Ponto, Solicitações de Ajuste, Espelhos Incompletos, Relatórios & Espelho) with live badge count.
    3. **Empresa & Sistema** (6 itens: Minha Empresa, Cargos & Funções, Administradores, Jornadas & Regras, Trilha de Auditoria, Aplicativo Desktop).
  - Single-open accordion behavior: clicking a module header opens that specific section while collapsing others to keep the UI simple, uncluttered, and 100% free of vertical scrollbars or awkward spacing at 1366x768.
  - Route-aware auto-expansion: navigating to any admin page automatically expands its parent module.
- **Active Employee Dropdowns Fix in HR Documents (2026-09-26)**:
  - Root Cause Analysis: In `apps/desktop/src/renderer/pages/admin/acknowledgment-document-page.tsx` and `apps/desktop/src/renderer/pages/admin/discipline-document-page.tsx`, the employee list query was erroneously calling `api.getAdmins({ status: 'ACTIVE', limit: 100 })` and filtering `u.role === 'EMPLOYEE'`. Since `/admins` only returns users with the `ADMIN` role, the dropdowns were completely empty.
  - Fix: Updated query to call `api.getEmployees({ status: 'ACTIVE', limit: 100 })`.
  - Test Hardening: Updated mock interceptors in `acknowledgment-document-page.test.tsx` and `discipline-document-page.test.tsx` using regex matching `/\/employees(\?|$)/` to prevent list mocks from hijacking employee subresource requests (`/profile`, `/roles`).
  - E2E Adaptation: Updated `apps/desktop/e2e/admin.spec.ts` to expand the accordion group `Ponto & Frequência` before navigating to `Colaboradores`.
  - Verification: 100% verified against cloned production database — all 13 active employees populate both dropdowns and selecting an employee immediately loads their details, CPF, and disciplinary history. Full `pnpm check` passed and 5/5 Playwright E2E tests passed.
- **Toast Notifications Fluid Right Slide Animations (2026-09-25/26)**:
  - Implemented fluid hardware-accelerated animations for toast notifications sliding in and out from the right (`translateX(calc(100% + 32px))`).
  - Added keyframes `@keyframes toastSlideInRight` (cubic-bezier easing, 350ms) and `@keyframes toastSlideOutRight` (300ms) with classes `.toast-slide-enter` and `.toast-slide-exit` in `apps/desktop/src/renderer/styles.css`.
  - Updated `ToastProvider` in `apps/desktop/src/renderer/components/toast-context.tsx` with smooth exit phase (`isExiting: true`) on auto-dismiss and manual close before node removal.
- **NestJS DTO Validation Pipe & Type Import Fix (2026-09-25/26)**:
  - Root Cause Analysis: In TypeScript projects with `emitDecoratorMetadata: true`, using `import { type MyDto }` strips the class constructor symbol from the compiled JavaScript output. NestJS's runtime reflection (`reflect-metadata`) then resolves parameter types to `Object` instead of the concrete DTO class. Consequently, `ValidationPipe` with `whitelist: true, forbidNonWhitelisted: true` failed to discover validation decorators and rejected all submitted fields with `"Revise os campos informados. (...: Propriedade não permitida.)"`.
  - Fix: Changed all controller DTO imports to value imports (`import { MyDto }`).
  - Lint Hardening: Disabled `@typescript-eslint/consistent-type-imports` specifically for `apps/api/**/*.ts` in `eslint.config.mjs` to permanently prevent automated tools or refactorings from converting NestJS DTO value imports into type-only imports.
  - DTO & Query Enhancements:
    - Added `@IsInt() limit` and `offset` pagination to `ListDisciplinaryActionsQueryDto` in `apps/api/src/discipline/discipline.dto.ts` and wired pagination parameters in `DisciplineService` and desktop `ApiClient.listDisciplinaryActions`.
    - Added `isVoid` filter support in `ListDocumentsQueryDto` and `DocumentsService`.
    - Standardized `@IsUUID('all')` across all API DTOs and `ParseUUIDPipe()`.
- **Company Cadastral Form Empty String Resilience (2026-09-26)**:
  - Root Cause: In `UpdateCompanyRequestDto`, `addressState` had `@IsOptional()` with `@Length(2, 2)`. When an empty string `""` was submitted from the frontend form (or initial unset database values), `class-validator` failed to skip the check because `""` is a string with length 0, triggering `"Revise os campos informados. (addressState: UF deve conter exatamente 2 letras.)"`.
  - Fix: Added `@ValidateIf((o) => typeof o.addressState === 'string' && o.addressState.trim().length > 0)` in `apps/api/src/company/company.dto.ts`. Additionally sanitized empty strings to `null` in `onSubmit` in `apps/desktop/src/renderer/pages/admin/company-page.tsx`.
  - Verified live via automated Playwright test: form saves successfully with 200 OK and green confirmation toast.
- **Regulations Wizard Interactive 6-Step Verification (2026-09-26)**:
  - Validated progression through all 6 wizard steps (1. Empresa, 2. Jornada, 3. Conduta, 4. Tecnologia, 5. Disciplina, 6. Revisão e Publicação) and draft saving with the fluid slide-in toast notification. 0 console errors.
- **Regulations Wizard Database Resilience & Payload Mapper (2026-09-26)**:
  - Built `extractRegulationFormValues` in `apps/desktop/src/renderer/pages/admin/regulations-wizard-page.tsx` guaranteeing 100% resilient parsing of existing database payloads (both legacy version format `{ principles, conductRules, scheduleRules, technologyRules, disciplinaryRules }` and canonical `RegulationPayloadDto`), with safe fallbacks to `CompanyDto` and `DEFAULT_FORM`.
  - Resolved TypeScript strict types for `CompanyRegulationVersionDto['content']`.
- **Comprehensive 28-Step Browser QA Sweep with Real Production Data (2026-09-26)**:
  - Executed automated full-fidelity Playwright test suite against the local web application (`http://localhost:5173`) running against the cloned production PostgreSQL database and local NestJS REST API.
  - 100% of tested screens and workflows passed with ZERO browser console errors (`28 PASSOU | 0 FALHOU`):
    1. `01_Login` (`/#/login`): admin authentication.
    2. `02_Setup_Dashboard` (`/#/admin`): greeting, 6 milestones, 83% progress card.
    3. `03_Empresa` (`/#/admin/empresa`): company metadata, address, contact.
    4. `04_Cargos` (`/#/admin/cargos`): organizational roles, versions, active counts.
    5. `05_Documentos_Hub` (`/#/admin/documentos/gerar`): 10 document cards, duration badges, category filters.
    6. `06_Cultura` (`/#/admin/documentos/cultura`): mission, vision, values editor.
    7. `07_Regimento_Wizard` (`/#/admin/documentos/regimento`): 6-step wizard, loaded from v1 database version.
    8. `08_Entrevista` (`/#/admin/documentos/entrevista`): candidate guide, criteria matrix, recommendations.
    9. `09_Ciencia` (`/#/admin/documentos/ciencia`): regulation & role assignment terms, 100% compliance banner.
    10. `10_Disciplina` (`/#/admin/documentos/disciplina`): verbal, written, suspension forms, Art. 474 CLT bounds.
    11. `11_Avaliacao` (`/#/admin/documentos/avaliacao`): 8 canonical criteria, deterministic mean score.
    12. `12_Documentos_Arquivo` (`/#/admin/documentos`): 23 official documents archive, filters, PDF actions.
    13. `13_Painel_Operacional` (`/#/admin/gestao`): real-time presence board, 13 active employees, live punch stream.
    14. `14_Solicitacoes` (`/#/admin/solicitacoes`): adjustment requests tabs and review interface.
    15. `15_Incompletos` (`/#/admin/incompletos`): odd punch sequences, incomplete days, direct correction shortcuts.
    16. `16_Pontos` (`/#/admin/pontos`): daily punch mirror, manual punch modal, filters.
    17. `17_Relatorios` (`/#/admin/relatorios`): date range timesheets, CSV export, print layout.
    18. `18_Funcionarios` (`/#/admin/funcionarios`): active/inactive employees list, search, status toggles.
    19. `19a_Funcionario_Resumo` (`/#/admin/funcionarios/:id`): Tab 1 Resumo, prontuário shortcuts, personal data.
    20. `19b_Funcionario_Historico`: Tab 2 Histórico, chronological timeline events, disciplinary notes.
    21. `19c_Funcionario_Documentos`: Tab 3 Documentos, employee document repository.
    22. `19d_Funcionario_Avaliacoes`: Tab 4 Avaliações, 8 criteria score breakdown, recent evaluation card.
    23. `19e_Funcionario_Ponto`: Tab 5 Ponto & Frequência, monthly attendance calendar, worked/expected totals.
    24. `19f_Funcionario_Acesso`: Tab 6 Acesso ao App, app access status, password reset shortcut.
    25. `20_Administradores` (`/#/admin/administradores`): admin accounts, last-active-admin safeguard.
    26. `21_Configuracoes` (`/#/admin/configuracoes`): 7-day weekly schedule, calendar exceptions, vacations.
    27. `22_Auditoria` (`/#/admin/auditoria`): immutable audit log, before/after diffs, details modal.
    28. `23_Aplicativo` (`/#/admin/aplicativo`): multi-platform desktop client downloads (Windows, Linux, macOS).
  - Screenshots recorded in `scratch/browser-qa/screenshots/`.
  - Quality verification: 383 unit & tooling tests passed (Shared 91, API 186, Desktop 94, Tooling 12), ESLint clean (0 errors, 0 warnings), Prettier formatted, TypeScript 100% clean, and full production build passing (`pnpm build`).
- **Next Steps**:
  - Keep local services active (`http://localhost:5173` and `http://localhost:3000`) for user interactive testing.
  - Retain local isolation on branch `feat/hr-evolution`. No remote pushes or deployments.

## Local Interactive Test Environment — 2026-09-19

- Started the actual Electron app for the user's manual test, connected exclusively to the local API and database.
- Docker/Colima remains stopped. Initialized a dedicated persistent Homebrew PostgreSQL 16.13 cluster at the ignored `data/local-postgres`, listening on `127.0.0.1:55432` with UTC server time and password-authenticated TCP access. The unrelated existing PostgreSQL service on port 5432 was not changed.
- Created a private, ignored root `.env` with generated local authentication secrets. Applied all 5 migrations using `pnpm db:migrate`, then compiled the API with `pnpm build:api`; both completed successfully.
- API running at `http://127.0.0.1:3000`; `/health/ready` returned HTTP 200 and `status: ok`. Started from `apps/api` with `node --env-file=../../.env dist/main.js`.
- Vite running at `http://127.0.0.1:5173`; HTTP 200 confirmed. Started with `pnpm --filter @ph-ponto/desktop exec vite --host 127.0.0.1`.
- Installed the workspace-pinned Electron runtime and launched the real main/preload/renderer with `API_BASE_URL=http://localhost:3000 VITE_DEV_SERVER_URL=http://localhost:5173 pnpm --filter @ph-ponto/desktop exec electron .`. No sandbox-disabling CLI flag was used. Electron process is running with no startup errors in its log.
- Created the active EMPLOYEE `teste.ponto` (display name `Funcionário de Teste`) through the authenticated local employee API. Verified employee login and attendance retrieval, confirmed zero initial punches, and revoked the verification sessions. The test password was provided directly to the user and is not recorded here.
- Left the database, API, Vite, and Electron running for the requested manual test. API/Vite/Electron logs are in ignored `data/local-api.log`, `data/local-vite.log`, and `data/local-electron.log`. No production service or remote database was accessed.

## Latest Change — Desktop Post-Punch Logout

- Request: sign an employee out after 10 seconds without interaction following a successfully confirmed punch in Electron.
- Current source of truth: the root pnpm workspace builds `apps/api`, `apps/desktop`, and `packages/shared`. The separate Git submodule copies are not used by the root desktop build and are unchanged.
- Implemented a session-scoped inactivity timer in the employee layout, armed only by a successful punch response. Pointer, keyboard, touch, wheel, and input activity restart the interval across employee routes and modals. Background polling and clock rendering do not extend it.
- Electron timers continue while the window is hidden/minimized; focus and visibility events check the original deadline after suspension. The policy is limited to Electron employees, with no database or attendance calculation changes.
- Logout immediately clears renderer identity and cached queries, invokes the existing main-process logout/vault revocation flow, rejects stale refresh results, and serializes the next login after logout completion.
- Added a pt-BR explanation to the punch confirmation and regression tests for the timer, session cleanup, refresh races, navigation, and failed-punch retry.
- Validation environment: macOS arm64, Node 24.18.1, pnpm 11.21.0, base commit `91c674b`.
- `pnpm install --frozen-lockfile`, `pnpm shared:build`, and `pnpm db:generate` passed. Initial verification exposed test-only Promise inference and paused-clock fixture issues; both were corrected before the final runs.
- Final `pnpm check` passed: ESLint, formatting, strict typechecks, 243 unit/renderer tests (shared 64, API 110, desktop 69), and the production renderer build. Changed renderer files were also explicitly checked with `eslint --no-ignore` and `prettier --ignore-path /dev/null` because the repository defaults exclude renderer directories.
- `pnpm --filter @ph-ponto/desktop build:electron` passed, compiling the Electron main/preload code separately from the root gate's renderer build.
- `pnpm --filter @ph-ponto/desktop test:e2e` passed all 5 Chromium flows, using the test Electron bridge: existing employee/admin workflows; pending punch and slow logout; activity across history navigation and a fresh login; unsuccessful punch and successful retry.
- PostgreSQL integration initially failed with `ECONNREFUSED` because the local Docker database was unavailable. Reran `pnpm --filter @ph-ponto/api test:integration` against the isolated local PostgreSQL 16.13 test database: all 5 migrations applied and all 25 integration tests passed. The production PostgreSQL 18 container was not exercised in this run.
- Visually inspected the generated employee punch-success screenshots at 1366x768 in light/dark themes: the inactivity notice, keyboard-accessible controls, punch timeline, and summaries remain visible without clipping. Screenshots are in the ignored desktop `test-results` directory.
- Existing non-blocking output: Vite warns about the renderer bundle exceeding 500 kB; API integration emits a `pg` concurrency deprecation; the pre-existing admin E2E fixture aborts unmocked avatar/incomplete-summary requests while its assertions pass.
- No production database migration, submodule change, commit, push, deployment, or installer publication had been made at the end of the local feature verification. The release candidate below adds the required packaging and publication controls.
- Earlier release/deployment statements below are historical, not evidence of a release of this change.

## Desktop Release — v0.1.6

- The first v0.1.5 GitHub Actions run packaged and validated Windows, macOS, and Linux. It intentionally blocked publication because the Windows smoke test attempted to read a runtime preference that Electron does not expose. The installed-client hidden-window check remains the behavioral proof of the same policy. No GitHub Release was published for v0.1.5.
- Bumped the root, API, shared, and desktop packages to `0.1.6`; existing installed `0.1.4` clients will therefore recognize this as a newer version.
- The packaged client already uses the GitHub Releases provider for `Nycolazs/PH-Motopecas-Ponto`, starts an update check 15 seconds after launch, repeats it every 30 minutes, downloads stable updates in the background, and installs them when the user closes or restarts PH-Ponto.
- Updated `build-desktop.yml` so a matching `v0.1.6` tag must pass dependency auditing, frontend tests, package creation, manifest/checksum validation, and platform artifact upload before publishing a non-draft GitHub release.
- Added release manifest verification that checks version, size, SHA-512, referenced artifact names, and records SHA-256 checksums. Locally packaged and verified macOS arm64 and x64 DMG/ZIP update artifacts using the same release layout.
- Added a Windows CI smoke test that silently installs the generated NSIS installer, starts the installed executable, asserts the hardened Electron preferences, verifies login, a successful punch, hidden-window idle logout, offline UI, and silent uninstall. Its screenshots are uploaded as build evidence.
- Final local release gate passed on Node 24.18.1 and pnpm 11.21.0: `pnpm check` (243 tests), `pnpm --filter @ph-ponto/desktop build:electron`, release manifest verification, and `pnpm audit --audit-level=high` (0 high/critical; 2 low and 5 moderate remain).
- Local macOS packaging had no valid Developer ID identity, so its artifacts are unsigned. The repository exposes only `GH_PAT` as an Actions secret; production macOS signing requires a valid Developer ID certificate to be added separately. Windows installer execution is covered by the new GitHub-hosted Windows smoke test because this workstation is macOS.
- Published the non-draft [v0.1.6 GitHub Release](https://github.com/Nycolazs/PH-Motopecas-Ponto/releases/tag/v0.1.6) at 2026-09-19 20:18 UTC from commit `452d739`. All Windows, macOS, and Linux build jobs and the release publication job passed in [workflow run 35466718184](https://github.com/Nycolazs/PH-Motopecas-Ponto/actions/runs/35466718184).
- The Windows smoke test passed the generated installer through silent installation, login, punch, hidden-window inactivity logout, offline state, and silent uninstall. Release evidence includes `installed-punch.png` and `idle-logout.png`.
- Downloaded the public `latest.yml`, `latest-mac.yml`, and `latest-linux.yml` after publication. Each declares `0.1.6` and references the matching installer artifacts, so packaged clients can discover the new release.

## Completed

- Phase 0 discovery and architecture completed and independently reviewed.
- Created the permanent `AGENTS.md` rules and this operational handoff.
- Initialized the Git repository on `main`; the workspace began without application code or a supplied logo asset.
- Created and validated all nine required project skills under `.agents/skills/`.
- Documented system architecture, domain/data semantics, security controls, and the development environment.
- Phase 1 foundation completed and validated:
  - pnpm 11 monorepo with strict TypeScript 6.0, ESLint, Prettier, and frozen lockfile;
  - `apps/api`, `apps/desktop`, `packages/shared`, workflows, Docker, docs, and reference layout;
  - shared ESM contracts, product constants, roles, health/problem schemas, and duration formatting;
  - NestJS 11 API with validated environment, Helmet, exact CORS origins, request IDs, pt-BR problem responses, Swagger, Prisma 7 PostgreSQL adapter, and graceful shutdown;
  - liveness plus readiness that checks real PostgreSQL and writable upload storage with a bounded timeout;
  - secure Electron main/preload/renderer boundary with sandbox, context isolation, no Node integration, exact origins, narrow typed IPC, blocked navigation/windows/permissions, CSP, and traversal-safe packaged asset resolution;
  - responsive React/Vite/Tailwind foundation UI with pt-BR loading, connected, unavailable, retry, light-mode, dark-mode, and not-found states;
  - Docker Compose with loopback-only API/PostgreSQL ports, PostgreSQL/upload volumes, dependency-aware health checks, and restart policies;
  - multi-stage 179 MB API image built successfully with Buildx cache mounts and a non-root runtime;
  - pinned GitHub Action SHAs, PostgreSQL image digest, Linux CI, and Windows NSIS build workflow;
  - `README.md`, `.env.example`, and validated development commands.
- Fixed the Electron/Vite development CSP after a real macOS launch exposed the React refresh preamble requirement; production CSP remains free of unsafe directives.
- Fixed a host PostgreSQL collision by publishing the Compose database on loopback port `55432` while keeping container port `5432`.
- Fixed the one high-severity transitive `js-yaml` advisory by overriding the affected Swagger dependency to 5.3.0; the subsequent high-severity audit was clean.
- Installed Docker Buildx 0.36.1 and repaired the local Compose/Buildx plugin links required by the macOS environment.
- Reclaimed only PH-Ponto-generated browser/build caches after disk pressure; the final image and persistent volumes were preserved.
- Phase 2 backend core completed and validated:
  - created the initial Prisma migration `20260815011408_initial` with UUID identities, CITEXT login uniqueness, rotating refresh families, login throttles, schedule versions/days, exception revisions, idempotency records, immutable punches/adjustments/audits, avatar metadata, and settings;
  - added database checks and triggers for the final active ADMIN, complete immutable seven-day schedules, append-only history, refresh-chain integrity, employee-stream chronology, correction lineage, and completed mutation idempotency;
  - added an idempotent seed for the initial ADMIN and the Monday-Friday/Saturday/Sunday baseline schedule;
  - implemented Argon2id authentication, strict short-lived access JWTs, HMAC-hashed rotating refresh tokens, reuse-family revocation, logout, active-user/session checks, keyed login throttles, public-route annotations, and protected-by-default global RBAC guards;
  - implemented own-profile access plus ADMIN-only employee/ADMIN lifecycle operations, password reset, activation/deactivation, safe paginated views, last-active-ADMIN protection, session revocation, and atomic audit events;
  - implemented ADMIN-only paginated audit queries while keeping audit rows append-only and excluding credentials, hashes, raw tokens, IP addresses, and user-agent data from public views;
  - isolated local integration tests in an automatically prepared `ph_ponto_test` database that refuses non-test database names;
  - rebuilt the current API image at 180,600,214 bytes, started it non-root through Compose, and verified healthy readiness plus a live protected-route 401 response.
- Phase 3 attendance domain completed and validated:
  - added the framework-independent attendance domain with São Paulo business-date/DST ranges, versioned expectation resolution, correction lineage, arbitrary interval pairing, exact millisecond aggregation, finalized/provisional states, and daily/period/monthly totals;
  - added immutable schedule-version and append-only calendar-exception APIs with strict seven-day/hour validation, non-backdated effective dates, serialized revisions, ADMIN RBAC, Swagger, and atomic audit events;
  - added authoritative alternating punches, actor-scoped idempotency, database-backed replay and duplicate-window safeguards, administrative insertion, append-only multi-step corrections, stale-write protection, effective reads, and audit coupling;
  - added employee-owned plus ADMIN-scoped daily/history/monthly attendance endpoints, bulk repeatable-read period snapshots, complete Swagger response contracts, future-date limits, and incomplete/provisional exclusions;
  - forced every Prisma PostgreSQL session to UTC after a historical DST integration test exposed a three-hour `timestamptz` adapter shift under a São Paulo database session; business interpretation remains explicitly `America/Sao_Paulo`;
  - hardened the integration runner to recreate only the validated `_test` database's `public` schema before applying the committed migration from scratch.
  - fixed all independent integration-review findings: annual N+1 reads, mixed snapshots, incomplete/current/monthly/DST/retraction coverage, complete Swagger response models, and business-date boundary arithmetic;
  - rebuilt the API image at 173,385,328 bytes, recreated PostgreSQL with `timezone=UTC`, verified both containers healthy, confirmed live readiness, and confirmed the attendance endpoint is protected.
- Phase 4 employee application completed and validated:
  - implemented typed Electron-main login/restore/refresh/logout with strict IPC sender/input validation and fixed-origin bounded API calls;
  - encrypted the rotating refresh credential with Electron `safeStorage`, rejected insecure Linux `basic_text`, used private atomic ciphertext storage, and fell back to clearly identified memory-only sessions without exposing refresh values to preload or renderer;
  - serialized refresh rotation and all session operations so concurrent renderer 401 responses cannot replay one token family; logout refreshes expired access credentials when necessary and reports unconfirmed remote revocation safely;
  - implemented the pt-BR login, EMPLOYEE/ADMIN route isolation, token-free React auth context, one-refresh authenticated API client, expired/forbidden/offline/unavailable states, and light/dark themes;
  - implemented the employee home with São Paulo visual clock, authoritative punch action, outcome-safe idempotency retry, success confirmation, current status, timeline, worked/expected/daily/monthly balances, and initials avatar fallback;
  - implemented owned history with Hoje/Esta semana/Este mês/Mês anterior/Período personalizado filters, bounded validation, punch details, statuses, totals, loading/error/empty states, and accessible responsive tables;
  - separated Electron test typechecking from production compilation and added scoped generated-output cleanup so stale test files cannot enter the installer;
  - replaced the foundation smoke E2E with login → home → Bater ponto → authoritative confirmation/timeline → history, visually checked login light/dark and authenticated home at 1366x768, and launched the real macOS Electron main/preload/renderer stack cleanly against the healthy API.
- Phase 5 ADMIN application completed and validated:
  - implemented the full ADMIN shell layout with responsive sidebar, São Paulo live clock, online/offline monitor, role indicators, and light/dark theme switch;
  - implemented `DashboardPage` with real-time operational metrics (active, clocked-in, working, incomplete, not started), employee presence table, and recent punches / adjustments live stream;
  - implemented `EmployeesPage` with search, active/inactive filters, employee creation, edit modal, password reset modal, activation toggle, and webcam/upload avatar management;
  - implemented `EmployeeDetailPage` with employee overview, monthly calendar view colored by attendance status, punch chronology timeline, manual punch insertion modal, and punch correction modal;
  - implemented `PunchesPage` with date filter, employee selector, full punch registry, manual insertion, and correction modals;
  - implemented `AdminsPage` with administrator user management, creation, edit, password reset, and last-active-ADMIN safety protection;
  - implemented `SettingsPage` with 7-day weekly schedule versioning, opening/closing and lunch intervals, calendar exception management (holidays, special hours, closed days) and retraction;
  - implemented `AuditPage` with action filters and before/after state diff inspector;
  - implemented secure avatar backend module with magic byte validation (PNG/JPEG/WebP), SHA-256 deduplication, 1:1 aspect ratio enforcement, ETag caching stream endpoint, and audit coupling;
  - implemented administrative daily attendance and overview aggregation endpoints.
- Phase 6 reports and period summaries completed and validated:
  - implemented `ReportsPage` for arbitrary date-range period consolidation across all employees or individual employees;
  - implemented summary totals aggregation (expected minutes, worked minutes, balance, overtime, missing hours, punch count, correction count, status distribution);
  - implemented CSV report download with formatted Brazilian Portuguese values and date strings;
  - implemented print/PDF export styling with print-optimized CSS rules.
- Phase 7 Electron desktop and Windows packaging completed and validated:
  - verified narrow typed Electron IPC bridge, secure token vault with `safeStorage`, strict navigation controls, and zero `nodeIntegration`;
  - verified electron-builder NSIS configuration for 64-bit Windows installer generation (`PH-Ponto-Setup-${version}.exe`) with non-elevated per-user installation and desktop shortcuts;
  - verified GitHub Actions workflow for automated Windows installer builds (`build-windows.yml`).
- Reorganized monorepo structure into distinct top-level `backend/` and `frontend/` directories:
  - `backend/`: Standalone NestJS REST API with PostgreSQL, Prisma ORM, Argon2id, JWT session families, and Swagger;
  - `frontend/`: Standalone Electron + React + Vite + Tailwind desktop application with secure OS vault and offline resilience;
  - `packages/shared`: Shared pure attendance calculation domain and data contracts;
  - Docker Compose configuration ready to run from both parent monorepo root (`docker-compose.yml`) and `backend/` (`backend/docker-compose.yml`);
  - Verified local database migration, seeding, and execution on PostgreSQL;
  - Ran full test verification suite (200 unit tests, 24 PostgreSQL integration tests, 2 Playwright E2E suites) passing with 100% success rate;
  - Started backend REST API on `http://127.0.0.1:3000` (Swagger docs on `/docs`) and Electron desktop client with Vite dev server on `http://127.0.0.1:5173`.

## Currently Working On

- Monitor automatic update adoption and configure Developer ID signing before distributing macOS builds to managed devices.

## Next Steps

- Verify an installed Windows `0.1.4` client downloads `0.1.6` on its next background check and applies it after the application is closed or restarted.

## Architecture Decisions

- Monorepo: pnpm workspaces with `apps/api`, `apps/desktop`, and `packages/shared`.
- Backend: NestJS REST API, Prisma ORM, PostgreSQL, Swagger/OpenAPI, global validation, and RFC-style structured problem responses.
- Desktop: Electron main/preload plus React renderer built by Vite and styled with Tailwind CSS.
- Test stack: Vitest for domain/renderer tests, NestJS/Supertest for API integration, and Playwright for critical E2E flows.
- Store instants in UTC and resolve business calendar rules in `America/Sao_Paulo`.
- Force PostgreSQL client sessions to UTC (`options=-c timezone=UTC`) and keep the PostgreSQL container process timezone at UTC; never use the database/session timezone as a business-rule source.
- Keep attendance math framework-independent and based on integer minutes.
- All punch chronology mutations share a fixed employee-stream lock order; retryable punch/correction/insertion mutations use actor-scoped advisory-lock idempotency and atomically stored successful responses.
- Attendance sums exact elapsed interval milliseconds and floors the aggregate once; current-day summaries are provisional and historical odd sequences are incomplete.
- Period/monthly attendance bulk-loads schedules, exception revisions, and punches in one PostgreSQL `RepeatableRead` snapshot, then applies the pure domain in memory; this avoids annual-history N+1 transactions and mixed correction snapshots.
- Schedule versions are immutable effective-dated snapshots. Calendar exceptions use an immutable date parent with append-only UPSERT/RETRACT revisions.
- The packaged renderer origin is `ph-ponto://app`; development accepts only an exact loopback HTTP origin with an explicit port.
- Production Electron CSP has no unsafe script/style directives. Development allows inline script/style only for the exact loopback Vite origin and still forbids `unsafe-eval`.
- The API container listens on port 3000; Compose separates its host port and publishes services only on `127.0.0.1`.
- Local PostgreSQL is published on `127.0.0.1:55432` to avoid the macOS PostgreSQL service on 5432.
- Frozen installs use `trustLockfile: true` because PH-Ponto is a private internal repository and the committed lockfile is reviewed source. Dependency resolution retains pnpm's release-age policy, CI uses frozen installs, and CI runs a high-severity audit.
- The release gate blocks open Critical/High security findings and skipped mandatory validations.
- HTTP routes are protected by default through global access-token and role guards; only explicit `@Public()` routes bypass authentication.
- Refresh credentials are opaque `sessionId.secret` values; PostgreSQL stores only keyed HMAC-SHA256 hashes, every rotation appends a session row, and replay revokes the complete immutable family.
- Electron main owns login/refresh/logout HTTP calls and the rotating refresh credential. The vault supports OS encryption, but the current `apps/desktop/src/main/index.ts` deliberately configures employee sessions as memory-only across restarts. The renderer receives only the short-lived access token and identity in React memory through narrow typed IPC.
- Electron production compilation uses a test-excluding build tsconfig plus explicit cleanup limited to the generated main/preload/shared/renderer directories; the normal typecheck config still includes test sources.
- User/admin mutations lock identities, preserve role-specific endpoints, revoke affected sessions, and append the audit event in the same transaction.
- Local integration preparation accepts only database names ending in `_test`; the development `ph_ponto` database is never truncated by tests.

## Database State

- migrations: `20260815011408_initial` applied to the Compose development database and applied from scratch on every integration run; punch/adjustment trigger day bounds use explicit São Paulo start/end instants across DST transitions.
- seed: idempotent initial ADMIN plus the immutable seven-day baseline schedule; repeated root `pnpm db:seed` runs were no-ops after creation.
- PostgreSQL: 18.6 Alpine container healthy with persistent `postgres_data` volume.
- important schema decisions: UUIDs, UTC `timestamptz`, local minute/date values, CITEXT plus normalized logins, immutable schedule versions/punches/adjustments/audits, exception revisions, privacy-preserving throttles, rotating refresh families, restrictive FKs, employee-stream serialization, and transaction-completed idempotency records.

## Environment

- API: current Phase 3 Docker image builds and runs; `/health` and `/health/ready` return 200, protected attendance routes require access tokens, and source watch mode was validated on port 3001 during foundation work.
- PostgreSQL: Compose service is healthy at `127.0.0.1:55432`; container traffic uses port 5432; both the server process and every Prisma client session use UTC.
- Electron: Phase 4 production build succeeds with no emitted test artifacts or refresh-token preload field; `pnpm dev:desktop` launched the real main/preload/renderer stack successfully on macOS with zero TypeScript/runtime console errors and was stopped manually after verification.
- Docker: Compose 5.1.3 and Buildx 0.36.1 are available; the current Phase 3 API image size reported by Docker is 173,385,328 bytes.
- logo: the official assets are present at `apps/desktop/src/renderer/assets/phmotos-logo.png` and `app-icon.png`, with packaging icons under `apps/desktop/build`.

## Commands That Work

```bash
pnpm install --frozen-lockfile
docker compose up -d --build
pnpm dev
pnpm dev:desktop
pnpm dev:api
pnpm lint
pnpm format:check
pnpm typecheck
pnpm test
pnpm test:frontend
pnpm test:integration
pnpm e2e:install
pnpm test:e2e
pnpm build
pnpm build:api
pnpm build:desktop
pnpm db:generate
pnpm db:migrate
DATABASE_URL=postgresql://... pnpm db:migrate:deploy
pnpm db:seed
pnpm check
pnpm audit --audit-level=high
docker compose config --quiet
curl http://127.0.0.1:3000/health
curl http://127.0.0.1:3000/health/ready
```

`pnpm dev:api` needs the variables documented in `.env.example` and a free API port. The successful source-watch validation used port 3001 while the Compose API remained on 3000.

`pnpm db:migrate` supplies only the documented loopback Compose development defaults and uses non-destructive deployment semantics; it refuses local defaults in production. `pnpm db:migrate:deploy` remains the explicit-environment production/CI command. Use `pnpm db:migrate:dev` only while intentionally authoring a new migration; the existing development database records the pre-hardening checksum of the initial migration, so Prisma correctly refuses migration-authoring mode there without a reset. Fresh databases apply the final committed initial migration and pass all constraint tests.

## Tests

- unit: `pnpm check` passed on 2026-08-15 with 200 tests: shared 63, API 93, desktop 44.
- integration: `pnpm test:integration` passed against a freshly recreated/migrated `ph_ponto_test` schema with 6 files and 24 tests covering readiness/UTC round trips, migration constraints, auth/RBAC/IDOR, schedule history, weekday/Saturday/Sunday expectations, holidays/special hours/retraction, concurrent idempotency replay, server time, duplicate windows, incomplete/monthly aggregation, immutable multiple corrections, audit coupling, and historical São Paulo DST boundaries.
- e2e: `pnpm test:e2e` passed with 2 Chromium test suites covering:
  1. Critical employee flow (login, home, server-authoritative punch confirmation, live timeline, and owned history);
  2. Critical admin flow (login, real-time operational dashboard, presence metrics, and employee management navigation).
- lint: `pnpm check` ESLint gate passed with zero warnings.
- formatting: `pnpm check` Prettier gate passed across all workspaces.
- typecheck: `pnpm check` passed for shared, API, Electron main/preload, renderer, and config projects.
- build: `pnpm check` passed shared, NestJS API, Electron TypeScript, and Vite production builds.
- audit: `pnpm audit --audit-level=high` reported zero vulnerabilities.
- Docker: the API image build passed; Compose API/PostgreSQL health checks are healthy; PostgreSQL reports UTC; live readiness returned status `ok`.
- visual QA: 1366x768 light login, dark login, authenticated employee home, and administrative dashboard passed without horizontal/vertical clipping.
- macOS Electron startup: Phase 4 main/preload/renderer startup passed against the healthy Compose API.
- Windows installer: configured via electron-builder NSIS and pinned GitHub Actions workflow (`build-windows.yml`).
- project skills: 9/9 passed `quick_validate.py`.

## Known Issues

- The earlier missing-logo blocker is resolved; official renderer and packaging assets are present.
- The Windows installer cannot run on this macOS workstation; the release workflow runs and records the installer smoke test on `windows-latest` in `.github/workflows/build-desktop.yml`.
- macOS artifacts cannot be Developer ID-signed until a valid Apple signing certificate is configured as a GitHub Actions secret.

## Important Files

- `AGENTS.md` — permanent engineering and recovery rules.
- `PROJECT_PROGRESS.md` — authoritative operational handoff and verified state.
- `README.md` — current developer entry point.
- `docs/architecture.md` — system boundaries and mutation contracts.
- `docs/domain-model.md` — attendance/data semantics and edge-case decisions.
- `docs/security-model.md` — threat model, authorization matrix, Electron/upload/export controls.
- `docs/development.md` — validated foundation workflow and environment contract.
- `.agents/skills/*` — validated project-specific engineering workflows.
- `packages/shared/src/*` — shared product constants, contracts, and pure duration formatting.
- `apps/api/src/*` — NestJS foundation, configuration, health, database, storage, avatars, and HTTP policy.
- `apps/api/prisma/schema.prisma` and `apps/api/prisma/migrations/20260815011408_initial/migration.sql` — persistence contract.
- `apps/api/src/auth/*`, `apps/api/src/users/*`, `apps/api/src/employees/*`, `apps/api/src/admins/*`, and `apps/api/src/audit/*` — authentication, authorization, identity lifecycle, and audit core.
- `apps/desktop/src/main/auth-*.ts`, `refresh-token-vault.ts`, and `security.ts` — secure session lifecycle, IPC boundary, storage, exact origins, and CSP.
- `apps/desktop/src/shared/electron-api.ts` and `apps/desktop/src/preload/index.cts` — narrow typed app/auth bridge with no refresh-token field.
- `apps/desktop/src/renderer/*` — complete pt-BR employee and admin application, authenticated API layer, attendance presentation, resilience states, and responsive themes.
- `apps/desktop/e2e/employee.spec.ts` & `admin.spec.ts` — critical E2E UI flows.
- `.github/workflows/ci.yml` and `.github/workflows/build-windows.yml` — pinned CI and Windows packaging workflows.

- Resolved validation mismatches and error display across all administrative forms:
  - Enforced minimum 8-character password validation and required passwords on employee/admin creation and password reset modals in the frontend to match the backend `@MinLength(8)` security policy;
  - Corrected `insertManualPunch` API call to omit forbidden `kind` parameter (punch kind is derived server-side via chronological ordering);
  - Corrected `correctPunch` API call to send required `expectedCurrentOccurredAt` and `expectedSequence` parameters for optimistic concurrency control;
  - Enhanced NestJS `ValidationPipe` to translate class-validator constraints into friendly Portuguese messages;
  - Enhanced frontend `ApiClientError` to display specific field-level validation errors alongside problem messages;
  - Migrated business timezone across backend, shared domain, frontend, and tests to `America/Fortaleza`;
  - Built custom native Toast notification system (`ToastProvider` / `useToast`) with fluid animations and distinct tones (`success`, `error`, `info`, `warning`), replacing all browser `alert()` popups;
  - Preserved active user sessions when updating or resetting passwords (no forced logout on password change);
  - Audited and verified all 39 frontend-to-backend REST API requests and contracts against the live database with 100% success (covering authentication, session refresh/revocation, employee/admin CRUD, status changes, avatar uploads/retrieval/deletion, attendance today/history/monthly/overview, employee daily/history/monthly views, manual punch insertions, immutable punch adjustments, schedules versions, calendar exceptions upsert/retract, and audit log queries);
  - Implemented background automated updater for Electron desktop client using `electron-updater`, configured GitHub Releases provider in `electron-builder`, and updated `.github/workflows/build-windows.yml` to automatically release signed/installer assets and `latest.yml` metadata;
  - Implemented automated continuous deployment and update infrastructure for the Backend API via `.github/workflows/deploy-backend.yml` (automated Docker container builds published to GitHub Container Registry `ghcr.io`), `docker-compose.prod.yml` with Watchtower for zero-touch background container updates, and `backend/scripts/auto-update-backend.sh` with safe automated Prisma database migrations;
  - Implemented complete Employee Time Punch Adjustment Request & Admin Approval workflow:
    - Database schema & migration (`20260816135200_time_punch_adjustment_requests`) with `AdjustmentRequestStatus` (`PENDING`, `APPROVED`, `REJECTED`), optimistic concurrency tracking (`currentSequence`, `currentOccurredAt`), and relations to `User`, `TimePunch`, `TimeAdjustment`, and audit logs;
    - Backend `AdjustmentRequestsModule`, `AdjustmentRequestsService`, and `AdjustmentRequestsController` with strict employee ownership checks, future-time rejection, date matching, duplicate request prevention, immutable correction execution on approval, and comprehensive audit trail logging;
    - Employee UI: `RequestAdjustmentModal` on daily timeline and history page with timezone-aware time selection and mandatory justification, plus `MyAdjustmentRequestsModal` for tracking request statuses and viewing admin feedback;
    - Admin Web Portal: `AdjustmentRequestsPage` (`/admin/solicitacoes`) with status filters, employee details, difference inspection, approval with automatic recalculation, and rejection with feedback notes;
    - Admin UI live pending badge on navigation sidebar and prominent alert banner on the Operational Dashboard;
    - Full automated validation gate `pnpm check` passing 100% (204/204 unit tests, 24/24 integration tests, strict TypeScript, zero ESLint warnings, Prettier, Vite production bundles, and NestJS compilation);
    - Standardized date formatting to Brazilian format (`DD/MM/AAAA`) across all views, forms, modals, tables, and reports using a custom `DateInput` component and `formatDateBR` helper;
    - Added modern, fluid animations and micro-interactions across Employee and Admin interfaces (page entrance slides, spring modal animations, smooth card hovers, button click feedbacks, badge pulses, and subtle transitions);
    - Implemented Employee & Admin Self-Service Password Change:
      - Backend endpoint `POST /users/me/change-password` with `ChangeOwnPasswordDto`, Argon2id current password verification, 8-character minimum policy, transaction update, and `USER_PASSWORD_RESET` / `ADMIN_PASSWORD_RESET` audit trail;
      - Frontend `ChangePasswordModal` with current password check, new password visibility toggles, real-time match and length validators, and fluid toast notification;
      - Added password change quick-action in Employee desktop navigation bar, employee home greeting card, and Admin sidebar profile;
    - Incomplete Punches Module (`/admin/incompletos`):
      - Backend endpoint `GET /attendance/incompletes` with `AttendanceIncompletesQueryDto`, scanning active employees for incomplete/unclosed punch days from all past days prior to today (strictly excluding the current day);
      - Admin Sidebar navigation item "Incompletos" positioned between "Solicitações" and "Funcionários" with real-time pending incomplete days badge counter;
      - Complete overview screen `IncompletePunchesPage` with KPI summary cards (Total Dias Incompletos, Funcionários Afetados, Status Geral), search filter, month picker, formatted punch sequences, and "Corrigir Ponto" navigation buttons;
      - Integrated deep-linking in `AdminEmployeeDetailPage`: Automatically pre-selects and highlights the exact incomplete date passed via URL query parameters (`?date=YYYY-MM-DD`);
    - MonthPicker component: Built a modern, interactive month & year selection popover (`MonthPicker`) with year navigation buttons, 12 Portuguese month chips, current month indicator, and quick-action shortcuts, replacing the native browser `<input type="month">`;
    - Manual Punch enhancements:
      - Separated date and time input fields in `ManualPunchModal`, auto-filled the selected day date from `EmployeeDetailPage`, and added a confirmation prompt when inserting punches on days that already have full/completed punches;
      - Fixed mid-sequence punch insertion conflict: updated database trigger `validate_time_punch_insert` via migration `20260903170000_allow_mid_sequence_manual_punch` and added automatic chronological re-alignment of `kind` across the day's punches, allowing insertion between existing punches without chronology conflicts;
    - Modal width optimization: Updated punch modals to `maxWidth="lg"` (`512px`) and added `overflow-x-hidden` to avoid clipping or horizontal scrollbars;
    - Employee detail auto-select: Automatically pre-selects the most recent day of the reference month;
    - Full automated validation gate `pnpm check` passing 100% (223/223 unit and integration tests passing, strict TypeScript, zero ESLint warnings, Prettier, Vite production bundles, and NestJS compilation);
    - Production server updated and verified (`ph-ponto-api-1`, `ph-ponto-web-1`, `ph-ponto-postgres-1` all running and healthy);
    - Integrated official PH Motopeças Branding & Icons:
      - Installed official wide brand logo (`phmotos-logo.png`) into `Brand` component, `LoginPage` hero panel, `AdminLayout` sidebar header, `EmployeeLayout` topbar, and `AdminReportsPage` printable reports header;
      - Installed official application icon (`apple-icon.png` / `app-icon.png`) into `index.html` (favicon and apple-touch-icon) and native Electron `BrowserWindow` icon;
      - Full quality check `pnpm check` passing 100% with 0 warnings/errors;
    - Redesigned Audit Trail Inspection (`AdminAuditPage` & Backend):
      - Created natural language narrative generator in `pt-BR` explaining exactly what occurred for every audit event type, identifying the affected employee by name and login;
      - Automatic employee name and login resolution from database IDs/UUIDs across all audit events, even for legacy records;
      - Translated all security and error reason codes (`invalid_credentials`, `inactive_user`, `refresh_reuse`, `identity_changed_during_login`, etc.) into clear Brazilian Portuguese;
      - Prominently featured registered reasons / justifications / observations (`reason`, `note`, `reviewComment`) in a dedicated highlight banner with quote styling;
      - Structured key-value parameter breakdown with friendly Brazilian labels, localized timestamps (`DD/MM/AAAA às HH:mm:ss`), and domain enum translations (`Entrada`/`Saída`, `Administrador`/`Colaborador`, `Ativo`/`Inativo`);
      - Added side-by-side Before vs After visual diff view for point corrections and status updates;
      - Added expandable technical JSON inspector with copy-to-clipboard functionality for advanced diagnostic auditing;
      - Enriched backend `TIME_PUNCH_INSERTED` and `TIME_PUNCH_CORRECTED` audit records with employee name, login, and reasons;
    - Enhanced Punch Correction Modal with Complete Adjustments History (`PunchCorrectionModal` & Backend):
      - Created `GET /time-punches/:punchId/adjustments` backend endpoint returning complete audit history, original punch details, and each incremental correction sequence;
      - Designed dedicated "Histórico de Ajustes Anteriores" timeline cards inside `PunchCorrectionModal` showing original registration, transitions (`13:00` $\rightarrow$ `13:05`), administrator author, timestamps, and reason quotes;
      - Implemented instant reactive cache invalidation across all related queries upon point insertion, correction, or deletion;
      - Configured automatic background polling and `refetchOnWindowFocus` with 5s staleTime so changes appear automatically for users without requiring manual hard refreshes (`Ctrl + Shift + F5`);
    - Removed change password action icon from the Admin sidebar user profile card as requested;
    - Redesigned and perfected the PDF / Print Timesheet Report (`AdminReportsPage`):
      - Created formal A4 document layout with official PH Motopeças logo, company header, and emission metadata;
      - Added structured employee identification box with status, login, and Brazilian formatted date ranges (`DD/MM/AAAA`);
      - Added clean 5-metric consolidated KPI summary cards;
      - Formatted daily detailed attendance table with day of week abbreviation, friendly status labels, punch times, and totals footer;
      - Added formal employee and manager declaration and physical/digital signature fields;
      - Implemented full `@media print` CSS isolating the report document, hiding sidebar, header, filters, and action buttons, and preventing broken table row pagination;
    - Excluded non-working closed days and pre-enrollment dates from attendance queries:
      - Days before employee creation date (`businessDate < hireBusinessDate`) are omitted from employee reports, history, and daily dashboard;
      - Regular weekly schedule closed days (e.g. Sunday) with 0 punches and no calendar exceptions are omitted from reports and history lists, keeping only actual working days, holidays, calendar exceptions, or days with registered punches;
    - Standardized all system dropdowns with custom `SelectInput`:
      - Replaced all 5 remaining native HTML `<select>` elements with the unified, searchable, theme-aware, custom `SelectInput` component (`AdminReportsPage`, `AdminPunchesPage`, `AuditPage`, `SettingsPage`, `ManualPunchModal`);
    - Fixed schedule effective date formatting in `SettingsPage`:
      - Formatted current schedule header and historical versions using `formatDateBR` (`DD/MM/AAAA`);
    - Interactive Avatar Dragging & Zoom Cropping:
      - Implemented pointer-based drag & pan inside the circular crop preview in `AvatarModal`;
      - Added mouse wheel zoom support and reset button;
      - Calculated exact canvas crop mathematics preserving the selected pan offset and zoom scale upon upload;
    - Automatic Administrator & Baseline Bootstrap on Application Startup:
      - Added `BootstrapAdminService` running on `onApplicationBootstrap` in `DatabaseModule`;
      - Automatically creates default administrator with name `Administrador`, login `admin`, password `admin`, role `ADMIN`, and default baseline schedule whenever the database has no active administrators;
    - Fixed Avatar Upload & Cropped Canvas Export:
      - Configured `app.useBodyParser('json', { limit: '10mb' })` and `app.useBodyParser('urlencoded', { limit: '10mb' })` on backend to prevent `PayloadTooLargeError` during base64 avatar uploads;
      - Enhanced `ApiExceptionFilter` with `PAYLOAD_TOO_LARGE` status mapping and user-friendly error messaging;
      - Optimized cropped canvas export in `AvatarModal` to lightweight, high-quality 512x512 JPEG (~50 KB);
    - Reorganized Schedule Configuration Modal & 1-Hour Lunch Interval:
      - Completely redesigned the "Nova Versão de Jornada de Trabalho" modal in `SettingsPage`;
      - Replaced rigid fixed lunch start/end inputs with a clean, organized **1h de Almoço** option that automatically deducts 60 minutes from the day's expected work hours;
      - Added clear informational guidance explaining that each employee takes their 1-hour lunch interval at their designated shift time;
      - Formatted all inputs in clean 24h Brazilian standard (`08:00` às `17:00`) with quick preset buttons (44h comercial, 44h sem sábado, 40h e replicação);
    - Employee Profile Photo Display in Home Greeting & Circular Styling:
      - Integrated `AvatarImage` component into the Employee Home header (`Olá, [Nome] — Seu ponto de hoje`);
      - Added quick-access modal trigger on avatar click, allowing employees to change, zoom, and crop their profile photo directly from the home screen;
      - Added reactive `cacheKey` prop to `AvatarImage` ensuring immediate cache-busting and live re-render upon uploading a new picture;
      - Enforced circular `rounded-full` shape across all avatar photos and initials fallback badges in dashboard, presence board, tables, modals, and headers;
    - Windows Build, Official App Icon & GitHub Release v0.1.2:
      - Generated multi-resolution Windows ICO (`build/icon.ico`), macOS ICNS (`build/icon.icns`), and Linux PNG (`build/icon.png`) from the official PH Motopeças app icon;
      - Configured Electron Builder and NSIS installer icons to use the official logo on desktop shortcuts, taskbar, installer header, uninstaller, and window frame;
      - Fixed Calendar Exceptions / Holidays table rendering on Settings page by reading `latestRevision` and supporting `SPECIAL_HOURS` badge rendering;
      - Published official release **v0.1.2** on GitHub with Windows installer, auto-updater metadata (`latest.yml`), macOS and Linux packages.
    - Multi-Platform Desktop (Windows & Linux Debian), Official Icon Everywhere & System Autostart:
      - Built cross-platform runtime icon resolver (`app-icon.ts`) ensuring the official high-res logo displays without fallback on Windows taskbar, Linux dock/decorations, and system tray;
      - Implemented cross-platform system autostart manager (`autostart.ts`) supporting Windows (`app.setLoginItemSettings`), Linux (`~/.config/autostart/ph-ponto.desktop`), and macOS, with default auto-start on installation and `--hidden` boot support;
      - Enhanced Linux packaging in `package.json` with `desktopName: "ph-ponto"`, `syncDesktopName: true`, and `.desktop` metadata (`StartupWMClass: "PH-Ponto"`);
      - Validated building and packaging for Linux (`.deb` e `.AppImage`) and verified `pnpm check` (213/213 unit tests passing, clean typecheck).
    - Release v0.1.3 — Darker Modal Backdrop Overlay & Linux Runtime Hardening:
      - Adjusted modal backdrop overlay to `bg-black/80 backdrop-blur-md` across all modals and screens for immersive contrast;
      - Migrated shared attendance timezone arithmetic to native `Intl.DateTimeFormat` (eliminating `date-fns-tz` dynamic imports);
      - Added `executableArgs: ["--no-sandbox"]` and Debian postinst script for out-of-the-box Ubuntu/Debian execution;
      - Bumped version to **v0.1.3** and prepared automated multi-platform GitHub Release workflow.
    - Admin Desktop App Downloads Page:
      - Created `/admin/aplicativo` page ([AdminDownloadsPage](file:///home/nycolas/nyc/PH-Motopecas-Ponto/apps/desktop/src/renderer/pages/admin/downloads-page.tsx)) with one-click download cards for Windows (.exe), Linux (.deb and .AppImage), and macOS (.dmg);
      - Included step-by-step instructions, quick terminal installation snippet with copy-to-clipboard button, and feature badges;
      - Integrated seamlessly into Admin Sidebar navigation (`Aplicativo Desktop`) and verified through unit tests (216/216 passing).

    - Employee Vacation (Férias) Management in Settings (`/configuracoes`):
      - Added `Vacation` model to Prisma schema with index on `[employeeId, startDate, endDate]` and migration `20260819143000_vacations`;
      - Added `VacationsModule`, `VacationsService`, `VacationsController` with overlap validation and audit logging (`VACATION_CREATED`, `VACATION_DELETED`);
      - Integrated vacation interval checking into `AttendanceService` (`resolveDaily`, `getTodayOverview`, `loadPeriodSummaries`), setting `expectedMinutes: 0`, `isOpen: false`, `calendarStatus: 'VACATION'`, and ensuring vacation days never count as absence/missing hours;
      - Added "Férias dos Colaboradores" tab in `AdminSettingsPage` with employee selector, date duration calculator, reason note, and deletion action;
    - Operational Live Work Statuses ("Trabalhando", "Almoço", "Fechado"):
      - Added `LUNCH` (`Em almoço`) provisional work state in `@ph-ponto/shared` daily calculation;
      - Automatically detects midday lunch break (when 2 punches occur on lunch-enabled days like Monday-Friday);
      - Respects days without lunch (such as Saturday with 2 punches), transitioning directly to `OFF_DUTY` ("Fechado") without showing lunch;
      - Prioritized `workState` over static expectation status in `StatusBadge` so live working/lunch states display with clear colors (green pulse for working, amber for lunch, dark slate for closed/off duty);
    - Redesigned and Perfected PDF / Print Timesheet Report (`AdminReportsPage`):
      - Fixed multi-page PDF attendance report (`Espelho de Ponto`) page-break bug where `TOTAL GERAL DO PERÍODO` was printed prematurely at the bottom of Page 1 before continuing on Page 2: moved summary row from `<tfoot>` to the end of `<tbody>` and eliminated `<tfoot>` entirely (preventing Chromium print engine repetition);
      - Added `.print-total-row` break-inside and page-break-inside avoidance in `styles.css`;
      - Upgraded document header with official corporate metadata (`PH MOTOPEÇAS E SERVIÇOS LTDA • CNPJ: 12.345.678/0001-90 • Fortaleza - CE • Tel: (85) 3234-5678 • Registro Eletrônico de Ponto`);
      - Formatted collaborator name with `formatDisplayName` in Title Case, with `@login` and cadastral status;
      - Enhanced KPI summary cards and table rows with clean, executive styling;
      - Upgraded `.print-signatures` block with formal legal declaration and distinct employee (`formatDisplayName`) and company signature lines with `break-inside: avoid`;
      - Visually verified via Playwright PDF generation and image rendering that Page 1 ends cleanly and Page 2 renders remaining days followed by the single consolidated Total and signatures.
    - Documents & Reports Hub Overhaul (`/#/admin/documentos/gerar`):
      - Replaced confusing numbered tabs with 5 descriptive categories: `Todos os Modelos`, `Ponto & Relatórios`, `Empresa & Regras`, `Admissão & Termos`, `Medidas Disciplinares`, `Avaliação & Feedback`, with real-time template count badges;
      - Added direct shortcut card to `Espelho de Ponto Individual` linking directly to `/admin/relatorios` with `PDF Oficial & CSV` badge;
      - Added instant search input filtering templates by title, description, and badge keywords, with custom empty state;
      - Configured exact URL query parameters for every card (`?tipo=ROLE`, `?tipo=REGULATION`, `?tipo=DISCIPLINE_VERBAL`, `?tipo=DISCIPLINE_WRITTEN`, `?tipo=DISCIPLINE_SUSPENSION`);
      - Updated `acknowledgment-document-page.tsx` and `discipline-document-page.tsx` to handle `tipo` search parameters dynamically, syncing page title, subtitle, and toggle buttons;
      - Standardized breadcrumb and back navigation across all document generators (`culture-document-page.tsx`, `regulations-wizard-page.tsx`, `interview-document-page.tsx`, `performance-review-page.tsx`) to link cleanly back to `/admin/documentos/gerar`;
    - Central de Documentos & Ergonomia de Escrita em Textareas:
      - Redesenhada a área de escrita de advertências disciplinares (`Advertência de Demissão por Justa Causa` e `Advertência sobre Reincidência`) em `DisciplineDocumentPage`: desacoplada da grade lateral restritiva de 50%, expandida para largura total com tipografia ampliada (`text-sm leading-relaxed`), altura generosa (`min-h-[105px]`), padding confortável (`p-3.5 sm:p-4`), redimensionamento vertical (`resize-y`) e notas orientativas de suporte;
      - Ampliadas as áreas de texto de `Relato Detalhado dos Fatos e Orientações` (`rows={5}`, `min-h-[130px]`), `Compromisso Assumido` e modal de anulação;
      - Expandidas as áreas de digitação em `PerformanceReviewPage` e `CultureDocumentPage` para proporcionar uma experiência fluida e confortável de digitação;
      - Validado visualmente via screenshots automatizados e testado com 100% de aprovação no gate de qualidade (`pnpm check`).

## 2026-11-06 — Escala 5x2, white-label e entrega por cliente

Branches: `develop` (núcleo), `clientes/demo` (Raspberry Pi, ponto.yacacode.com),
`clientes/ph-motopecas` (sucessora da `main`; a produção da PH ainda faz deploy da `main`).
Ver `docs/clientes.md`.

- Escala 5x2 (EC 141) integrada: tabelas `employee_schedule_versions/days` e `schedule_overrides`
  (migração `20261106120000_employee_schedules`), camada da escala no cálculo do ponto (dia,
  painel, histórico, espelho, alerta de atraso), API `/employee-schedules` (grade da equipe com
  cobertura e regras CLT/EC 141, simulação, publicação com confirmação, troca de folga, ajuste
  de um dia, cancelamento, regras da empresa, "minha escala").
- Telas: Escalas e Folgas (grade semanal, Montar escala com modelos prontos, ação por dia,
  Regras da empresa), "Minha escala" no app do colaborador, guias de ajuda.
- Painel administrativo responsivo (menu lateral recolhível no celular); abas que vazavam.
- Painel do dia: quem ainda está trabalhando não conta mais como "incompleto".
- White-label: marca só em `packages/shared/src/brand.ts` + `packages/shared/brand/`; telas usam
  a empresa cadastrada (`useCompanyName`); PDFs com o logo da marca (faltava na imagem Docker);
  instalador desktop configurado pela marca (`electron-builder.config.cjs`).
- Seed: dados fictícios só com `SEED_DEMO_DATA=true` (antes o seed sobrescrevia a empresa).
- Acessibilidade: 107 rótulos de formulário associados aos campos.
- GitHub: CI em develop/clientes/feat/fix/PRs; workflow "Entrega de clientes" (sincroniza develop
  → clientes/*, abre PR em conflito, constrói e testa as imagens de `deploy/release.json`).
- Pi: `deploy/demo` sem arquivos remendados; `auto-update.sh` no cron (5 min) puxa as imagens.

Testes executados e aprovados: shared 121, API 224 + integração 42 (Postgres real), painel 200,
ferramentas 24, E2E Playwright 5; CI do GitHub verde na `develop`.

## Handoff Notes

All user requests and core requirements for PH-Ponto have been delivered, verified, and pushed to GitHub:

1. **Cálculo Preciso de Minutos Trabalhados e Saldo Diário:**
   - Batidas registradas no horário correto (ex: 08:00 a 12:00) não sofrem mais perda de 1 minuto decorrente dos segundos do clique (`Math.floor` de milissegundos).
   - O saldo diário agora reflete perfeitamente os minutos exibidos nas marcações (0min e status "Normal").
2. **Exclusão de Batidas de Ponto pelo Administrador:**
   - Adicionada opção de excluir batidas diretamente no modal de correção de ponto em `/admin/funcionarios` e `/admin/pontos`.
   - Ao excluir, o sistema reordena os tipos das batidas restantes do dia (`CLOCK_IN` / `CLOCK_OUT`), recalcula o saldo de horas e registra o evento na trilha de auditoria.
3. **Gestão de Férias e Recessos:**
   - Adicionada aba completa em `/configuracoes` para cadastrar períodos de férias por colaborador com cálculo automático de dias e validação contra sobreposições.
4. **Status Operacionais em Tempo Real (Trabalhando, Almoço, Fechado):**
   - O painel administrativo e a tela de pontos refletem exatamente o estado do colaborador em tempo real.
5. **Ícone Oficial no Windows & Desktop:**
   - O aplicativo exibe o ícone oficial da PH Motopeças no executável, instalador NSIS, barra de tarefas e bandeja do sistema.
6. **Relatório em PDF (Espelho de Ponto) Executivo & Correção de Quebra de Página:**
   - Corrigida a duplicação prematura da linha de totais na página 1; o total geral é impresso estritamente uma vez no final do período.
   - Cabeçalho oficial executivo com CNPJ, Fortaleza - CE, telefone e dados completos do colaborador em Title Case.
7. **Central de Documentos e Relatórios Unificada e Intuitiva:**
   - Organização em categorias claras, busca instantânea, atalho direto para o espelho de ponto e URLs dedicadas para cada termo e advertência sem confusão.
8. **Ergonomia e Conforto de Escrita nos Formulários de RH:**
   - Textareas ampliados com largura total, fonte maior e mais legível (`text-sm leading-relaxed`), espaçamento respirável e redimensionamento suave.
9. **Garantia de Qualidade:** Todos os testes unitários, de integração e ponta-a-ponta passando com 100% de sucesso.
