import { PRODUCT_NAME } from '@ph-ponto/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Link2, Plus, RefreshCw, TriangleAlert, Unplug } from 'lucide-react';
import { useRef, useState } from 'react';

import type { CreatedIdentityClient, IdentityClient } from '../../api/contracts.js';
import { useApiClient } from '../../auth/use-auth.js';
import { FeedbackPanel } from '../../components/feedback-panel.js';
import { Modal } from '../../components/modal.js';
import { PageHeader, headerButton } from '../../components/page-header.js';
import { StatusBadge } from '../../components/status-badge.js';
import { useToast } from '../../components/toast-context.js';
import { copyField } from '../../lib/copy-field.js';
import { formatInstantDateTime } from '../../lib/format.js';

const QUERY_KEY = ['identity-clients'];

export function ConnectedSystemsPage(): React.JSX.Element {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const [connectOpen, setConnectOpen] = useState(false);
  const [disconnecting, setDisconnecting] = useState<IdentityClient | null>(null);
  const systems = useQuery({
    queryKey: QUERY_KEY,
    queryFn: ({ signal }) => api.getIdentityClients(signal),
  });
  const refresh = (): void => void queryClient.invalidateQueries({ queryKey: QUERY_KEY });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sistemas conectados"
        icon={Link2}
        help={{
          article: 'sistemas-conectados',
          section: 'o-que-e',
          title: 'O que é um sistema conectado?',
          text: `É outro sistema da empresa que usa o login do ${PRODUCT_NAME}. Senha nova ou acesso desativado aqui vale lá também.`,
        }}
        description={`Sistemas da empresa que usam o login e a senha do ${PRODUCT_NAME}.`}
        actions={
          <button
            type="button"
            onClick={() => setConnectOpen(true)}
            className={headerButton.primary}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Conectar sistema
          </button>
        }
      />

      {systems.isPending ? (
        <div className="p-12 flex flex-col items-center justify-center space-y-3 text-slate-500 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
          <RefreshCw className="w-6 h-6 animate-spin text-blue-600" aria-hidden="true" />
          <p className="text-sm font-medium">Carregando sistemas...</p>
        </div>
      ) : systems.isError ? (
        <FeedbackPanel error={systems.error} onRetry={() => void systems.refetch()} />
      ) : systems.data.length === 0 ? (
        <div className="py-16 px-8 text-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs">
          <Link2
            className="w-12 h-12 text-slate-300 dark:text-slate-700 mx-auto mb-3"
            aria-hidden="true"
          />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Nenhum sistema conectado
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
            Conecte outro sistema da empresa para as pessoas entrarem nele com o login daqui.
          </p>
        </div>
      ) : (
        <SystemsTable systems={systems.data} onDisconnect={setDisconnecting} />
      )}

      {connectOpen && (
        <ConnectSystemModal onClose={() => setConnectOpen(false)} onConnected={refresh} />
      )}
      {disconnecting && (
        <DisconnectSystemModal
          system={disconnecting}
          onClose={() => setDisconnecting(null)}
          onDisconnected={refresh}
        />
      )}
    </div>
  );
}

function SystemsTable({
  systems,
  onDisconnect,
}: {
  systems: IdentityClient[];
  onDisconnect: (system: IdentityClient) => void;
}): React.JSX.Element {
  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="py-3.5 px-4">Sistema</th>
              <th className="py-3.5 px-4">Situação</th>
              <th className="py-3.5 px-4">Último uso</th>
              <th className="py-3.5 px-4">Conectado por</th>
              <th className="py-3.5 px-4 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
            {systems.map((system) => (
              <tr
                key={system.id}
                className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
              >
                <td className="py-3.5 px-4">
                  <div className="font-bold text-slate-900 dark:text-white">{system.name}</div>
                  <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    {system.keyPrefix}…
                  </div>
                </td>
                <td className="py-3.5 px-4">
                  <StatusBadge status={system.revokedAt ? 'DISCONNECTED' : 'CONNECTED'} />
                  {system.revokedAt && system.revokedBy && (
                    <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {formatInstantDateTime(system.revokedAt)} por {system.revokedBy.name}
                    </div>
                  )}
                </td>
                <td className="py-3.5 px-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  {system.lastUsedAt ? formatInstantDateTime(system.lastUsedAt) : 'Ainda não usado'}
                </td>
                <td className="py-3.5 px-4 text-xs text-slate-500 dark:text-slate-400">
                  <div className="text-slate-700 dark:text-slate-300">{system.createdBy.name}</div>
                  <div className="whitespace-nowrap">{formatInstantDateTime(system.createdAt)}</div>
                </td>
                <td className="py-3.5 px-4 text-right">
                  {!system.revokedAt && (
                    <button
                      type="button"
                      onClick={() => onDisconnect(system)}
                      aria-label={`Desconectar ${system.name}`}
                      className={headerButton.danger}
                    >
                      <Unplug className="h-4 w-4" aria-hidden="true" />
                      Desconectar
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ConnectSystemModal({
  onClose,
  onConnected,
}: {
  onClose: () => void;
  onConnected: () => void;
}): React.JSX.Element {
  const api = useApiClient();
  const [name, setName] = useState('');
  // The key lives only in this dialog: it is never cached and disappears when it closes.
  const [created, setCreated] = useState<CreatedIdentityClient | null>(null);
  const connect = useMutation({
    mutationFn: () => api.createIdentityClient(name.trim()),
    gcTime: 0,
    onSuccess: (result) => {
      setCreated(result);
      onConnected();
    },
  });

  if (created) {
    return <NewKeyModal created={created} onClose={onClose} />;
  }

  return (
    <Modal
      isOpen
      onClose={() => {
        // Closing now would throw away the only chance to see the key.
        if (!connect.isPending) onClose();
      }}
      title="Conectar sistema"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          connect.mutate();
        }}
        className="space-y-4"
      >
        {connect.isError && (
          <div
            role="alert"
            className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg text-xs text-rose-700 dark:text-rose-300"
          >
            {connect.error.message}
          </div>
        )}
        <div>
          <label
            htmlFor="connected-system-name"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
          >
            Nome do sistema
          </label>
          <input
            id="connected-system-name"
            type="text"
            autoFocus
            required
            minLength={2}
            maxLength={80}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Ex: Sistema de vendas"
            className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white text-sm focus:outline-hidden focus:ring-2 focus:ring-blue-500"
          />
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            No próximo passo aparece a chave para colocar nesse sistema.
          </p>
        </div>
        <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            disabled={connect.isPending}
            className={headerButton.secondary}
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={connect.isPending || name.trim().length < 2}
            className={headerButton.primary}
          >
            {connect.isPending ? 'Conectando...' : 'Conectar'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function NewKeyModal({
  created,
  onClose,
}: {
  created: CreatedIdentityClient;
  onClose: () => void;
}): React.JSX.Element {
  const toast = useToast();
  const field = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);

  const handleCopy = async (): Promise<void> => {
    if (!field.current) return;
    if (await copyField(field.current)) {
      setCopied(true);
      toast.success('Chave copiada.');
    } else {
      toast.error('Não foi possível copiar sozinho. A chave está selecionada: use Ctrl+C.');
    }
  };

  const handleClose = (): void => {
    if (
      copied ||
      confirm('Você já guardou a chave? Ela não aparece de novo depois que esta janela fechar.')
    ) {
      onClose();
    }
  };

  return (
    <Modal isOpen onClose={handleClose} title={`Chave de ${created.client.name}`} maxWidth="lg">
      <div className="space-y-4">
        <div className="flex gap-2.5 p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg text-xs text-amber-800 dark:text-amber-200">
          <TriangleAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
          <p>
            <strong>Copie agora: esta chave aparece só uma vez.</strong> Coloque-a apenas no
            servidor do outro sistema e não mande por mensagem. Quem tem a chave vê o nome e o login
            de todos.
          </p>
        </div>
        <div>
          <label
            htmlFor="connected-system-key"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
          >
            Chave de acesso
          </label>
          <div className="flex items-center gap-2">
            <input
              id="connected-system-key"
              ref={field}
              type="text"
              readOnly
              value={created.key}
              onFocus={(event) => event.target.select()}
              className="min-w-0 flex-1 px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white text-xs font-mono focus:outline-hidden focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="button"
              onClick={() => void handleCopy()}
              className={headerButton.primary}
            >
              <Copy className="h-4 w-4" aria-hidden="true" />
              Copiar
            </button>
          </div>
        </div>
        <div className="flex justify-end pt-3 border-t border-slate-100 dark:border-slate-800">
          <button type="button" onClick={handleClose} className={headerButton.secondary}>
            Concluir
          </button>
        </div>
      </div>
    </Modal>
  );
}

function DisconnectSystemModal({
  system,
  onClose,
  onDisconnected,
}: {
  system: IdentityClient;
  onClose: () => void;
  onDisconnected: () => void;
}): React.JSX.Element {
  const api = useApiClient();
  const toast = useToast();
  const disconnect = useMutation({
    mutationFn: () => api.revokeIdentityClient(system.id),
    onSuccess: () => {
      toast.success(`${system.name} foi desconectado.`);
      onDisconnected();
      onClose();
    },
  });

  return (
    <Modal isOpen onClose={onClose} title={`Desconectar ${system.name}?`}>
      <div className="space-y-4">
        {disconnect.isError && (
          <div
            role="alert"
            className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg text-xs text-rose-700 dark:text-rose-300"
          >
            {disconnect.error.message}
          </div>
        )}
        <div className="space-y-2 text-sm text-slate-600 dark:text-slate-300">
          <p>A chave deixa de valer na hora. A partir daí, nesse sistema:</p>
          <ul className="list-disc pl-5 space-y-1">
            <li>quem usa o login do {PRODUCT_NAME} não consegue mais entrar;</li>
            <li>senha nova e acesso desativado aqui não chegam mais lá;</li>
            <li>quem já está dentro pode continuar até sair.</li>
          </ul>
          <p>Para voltar, conecte de novo e troque a chave no outro sistema.</p>
        </div>
        <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
          <button type="button" onClick={onClose} className={headerButton.secondary}>
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => disconnect.mutate()}
            disabled={disconnect.isPending}
            className={headerButton.danger}
          >
            {disconnect.isPending ? 'Desconectando...' : 'Desconectar'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
