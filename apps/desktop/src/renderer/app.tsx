import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';

import { AuthProvider } from './auth/auth-context.js';
import { useAuth } from './auth/use-auth.js';
import { AdminLayout } from './components/admin-layout.js';
import { EmployeeLayout } from './components/employee-layout.js';
import { ErrorBoundary } from './components/error-boundary.js';
import { LoadingScreen } from './components/loading-screen.js';
import { ToastProvider } from './components/toast-context.js';
import { AdminAuditPage } from './pages/admin/audit-page.js';
import { AdminDashboardPage } from './pages/admin/dashboard-page.js';
import { AdminEmployeeDetailPage } from './pages/admin/employee-detail-page.js';
import { AdminEmployeesPage } from './pages/admin/employees-page.js';
import { AdminPunchesPage } from './pages/admin/punches-page.js';
import { AdminNotificationsPage } from './pages/admin/notifications-page.js';
import { AdminReportsPage } from './pages/admin/reports/reports-page.js';
import { AdminDownloadsPage } from './pages/admin/downloads-page.js';
import { AdminSettingsPage } from './pages/admin/settings-page.js';
import { AdminUsersPage } from './pages/admin/admins-page.js';
import { ConnectedSystemsPage } from './pages/admin/connected-systems-page.js';
import { AdjustmentRequestsPage } from './pages/admin/adjustment-requests-page.js';
import { IncompletePunchesPage } from './pages/admin/incomplete-punches-page.js';
import { TeamSchedulePage } from './pages/admin/schedules/team-schedule-page.js';
import { SetupDashboardPage } from './pages/admin/setup-dashboard-page.js';
import { CompanyPage } from './pages/admin/company-page.js';
import { JobRolesPage } from './pages/admin/job-roles-page.js';
import { CultureDocumentPage } from './pages/admin/culture-document-page.js';
import { RegulationsWizardPage } from './pages/admin/regulations-wizard-page.js';
import { InterviewDocumentPage } from './pages/admin/interview-document-page.js';
import { AcknowledgmentDocumentPage } from './pages/admin/acknowledgment-document-page.js';
import { DocumentsArchivePage } from './pages/admin/documents-archive-page.js';
import { DocumentsHubPage } from './pages/admin/documents-hub-page.js';
import { DisciplineDocumentPage } from './pages/admin/discipline-document-page.js';
import { PerformanceReviewPage } from './pages/admin/performance-review-page.js';
import { EmployeeHomePage } from './pages/employee-home-page.js';
import { HelpArticlePage } from './pages/help/help-article-page.js';
import { HelpCenterPage } from './pages/help/help-center-page.js';
import { HistoryPage } from './pages/history-page.js';
import { MyJourneyPage } from './pages/my-journey-page.js';
import { LoginPage } from './pages/login-page.js';

function AppRoutes(): React.JSX.Element {
  const { state, session } = useAuth();
  if (state === 'RESTORING') return <LoadingScreen />;

  if (state === 'ANONYMOUS' || session === null) {
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  // Admin routes (available in both Desktop and Web)
  if (session.user.role === 'ADMIN') {
    return (
      <Routes>
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<SetupDashboardPage />} />
          <Route path="empresa" element={<CompanyPage />} />
          <Route path="cargos" element={<JobRolesPage />} />
          <Route path="documentos" element={<DocumentsArchivePage />} />
          <Route path="documentos/gerar" element={<DocumentsHubPage />} />
          <Route path="documentos/cultura" element={<CultureDocumentPage />} />
          <Route path="documentos/regimento" element={<RegulationsWizardPage />} />
          <Route path="documentos/entrevista" element={<InterviewDocumentPage />} />
          <Route path="documentos/ciencia" element={<AcknowledgmentDocumentPage />} />
          <Route path="documentos/disciplina" element={<DisciplineDocumentPage />} />
          <Route path="documentos/avaliacao" element={<PerformanceReviewPage />} />
          <Route path="gestao" element={<AdminDashboardPage />} />
          <Route path="solicitacoes" element={<AdjustmentRequestsPage />} />
          <Route path="incompletos" element={<IncompletePunchesPage />} />
          <Route path="funcionarios" element={<AdminEmployeesPage />} />
          <Route path="funcionarios/:id" element={<AdminEmployeeDetailPage />} />
          <Route path="pontos" element={<AdminPunchesPage />} />
          <Route path="escalas" element={<TeamSchedulePage />} />
          <Route path="relatorios" element={<AdminReportsPage />} />
          <Route path="aplicativo" element={<AdminDownloadsPage />} />
          <Route path="administradores" element={<AdminUsersPage />} />
          <Route path="sistemas" element={<ConnectedSystemsPage />} />
          <Route path="configuracoes" element={<AdminSettingsPage />} />
          <Route path="notificacoes" element={<AdminNotificationsPage />} />
          <Route path="auditoria" element={<AdminAuditPage />} />
          <Route path="ajuda" element={<HelpCenterPage />} />
          <Route path="ajuda/:slug" element={<HelpArticlePage />} />
        </Route>
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
    );
  }

  // Employee routes (available in both Desktop and Web)
  return (
    <Routes>
      <Route element={<EmployeeLayout />}>
        <Route index element={<EmployeeHomePage />} />
        <Route path="jornada" element={<MyJourneyPage />} />
        <Route path="historico" element={<HistoryPage />} />
        <Route path="ajuda" element={<HelpCenterPage />} />
        <Route path="ajuda/:slug" element={<HelpArticlePage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export function App(): React.JSX.Element {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: false,
            refetchOnWindowFocus: true,
            staleTime: 5_000,
          },
          mutations: { retry: false },
        },
      }),
  );

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <ToastProvider>
            <HashRouter>
              <AppRoutes />
            </HashRouter>
          </ToastProvider>
        </AuthProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
