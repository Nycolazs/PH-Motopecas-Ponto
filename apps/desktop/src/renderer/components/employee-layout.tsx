import { PRODUCT_NAME } from '@ph-ponto/shared';
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  CalendarRange,
  CircleHelp,
  Clock3,
  History,
  KeyRound,
  LogOut,
  RotateCw,
  WifiOff,
} from 'lucide-react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';

import { useAuth } from '../auth/use-auth.js';
import { usePostPunchIdleLogout } from '../auth/use-post-punch-idle-logout.js';
import { Brand } from './brand.js';
import { ChangePasswordModal } from './change-password-modal.js';
import { ThemeButton } from './theme-button.js';
import { useHelpShortcut } from '../help/use-help-shortcut.js';
import { useToast } from './toast-context.js';

function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const goOnline = (): void => setOnline(true);
    const goOffline = (): void => setOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);
  return online;
}

export function EmployeeLayout(): React.JSX.Element {
  useHelpShortcut();
  const { logout, session } = useAuth();
  const location = useLocation();
  const onPunchSuccess = usePostPunchIdleLogout(
    window.phPonto?.auth !== undefined && session?.user.role === 'EMPLOYEE',
    logout,
  );
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const online = useOnline();
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleRefresh = async (): Promise<void> => {
    setIsRefreshing(true);
    try {
      await Promise.all([
        queryClient.invalidateQueries(),
        queryClient.refetchQueries({ type: 'active' }),
      ]);
      showToast('success', 'Todos os dados e solicitações foram atualizados.', 'Atualizado');
    } catch {
      showToast('error', 'Falha ao atualizar dados.', 'Erro ao Atualizar');
    } finally {
      setTimeout(() => setIsRefreshing(false), 500);
    }
  };

  return (
    <div className="app-shell">
      <header className="app-header">
        <Brand compact />
        <nav aria-label="Navegação principal">
          <NavLink to="/" end>
            <Clock3 aria-hidden="true" /> Início
          </NavLink>
          <NavLink to="/jornada">
            <CalendarRange aria-hidden="true" /> Minha jornada
          </NavLink>
          <NavLink to="/historico">
            <History aria-hidden="true" /> Histórico
          </NavLink>
          <NavLink to="/ajuda">
            <CircleHelp aria-hidden="true" /> Ajuda
          </NavLink>
        </nav>
        <div className="header-actions">
          <button
            className={`icon-button ${isRefreshing ? 'opacity-70' : ''}`}
            type="button"
            aria-label="Atualizar dados e solicitações"
            title="Atualizar dados e solicitações"
            disabled={isRefreshing}
            onClick={() => void handleRefresh()}
          >
            <RotateCw
              className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
          </button>
          <button
            className="icon-button"
            type="button"
            aria-label="Alterar minha senha"
            title="Alterar minha senha"
            onClick={() => setIsPasswordModalOpen(true)}
          >
            <KeyRound aria-hidden="true" />
          </button>
          <ThemeButton />
          <button
            className="icon-button"
            type="button"
            aria-label={`Sair do ${PRODUCT_NAME}`}
            title="Sair"
            onClick={() => void logout()}
          >
            <LogOut aria-hidden="true" />
          </button>
        </div>
      </header>
      {!online && (
        <div className="offline-banner" role="status">
          <WifiOff aria-hidden="true" /> Sem conexão. O ponto só será registrado quando o servidor
          estiver disponível.
        </div>
      )}
      <main className="employee-content">
        <div key={location.pathname} className="page-transition w-full">
          <Outlet context={{ employeeName: session?.user.name ?? '', onPunchSuccess }} />
        </div>
      </main>

      <ChangePasswordModal
        isOpen={isPasswordModalOpen}
        onClose={() => setIsPasswordModalOpen(false)}
      />
    </div>
  );
}
