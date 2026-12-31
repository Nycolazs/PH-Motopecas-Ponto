import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { REPEATED_PUNCH_WINDOW_MINUTES } from '@ph-ponto/shared';
import { AlertCircle, Clock } from 'lucide-react';

import { ApiClientError } from '../api/client.js';
import { useAuth } from '../auth/use-auth.js';
import { formatDateBR, formatInstantTime } from '../lib/format.js';
import { Modal } from './modal.js';
import { useToast } from './toast-context.js';
import { HelpHint } from '../help/help-hint.js';

interface RequestAdjustmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  punch: {
    id: string;
    originalOccurredAt: string;
    effectiveOccurredAt: string;
    kind: 'CLOCK_IN' | 'CLOCK_OUT';
  } | null;
  businessDate: string;
  /**
   * The person forgot an earlier punch and wants to punch again right after this one: this punch
   * takes the time of the forgotten one and `onRequested` registers the new punch.
   */
  forgotten?: { previousPunchAt: string | null; onRequested: () => void } | undefined;
}

export function RequestAdjustmentModal({
  isOpen,
  onClose,
  punch,
  businessDate,
  forgotten,
}: RequestAdjustmentModalProps): React.JSX.Element | null {
  const { api } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [timeValue, setTimeValue] = useState('');
  const [reason, setReason] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isForgotten = forgotten !== undefined;

  // Set initial time from punch when opening
  useEffect(() => {
    if (punch) {
      setTimeValue(isForgotten ? '' : formatInstantTime(punch.effectiveOccurredAt));
      setReason('');
      setErrorMessage(null);
    }
  }, [punch, isForgotten]);

  const mutation = useMutation({
    mutationFn: async () => {
      if (!punch) return;
      if (!timeValue) {
        throw new Error('Informe o horário correto do ponto.');
      }
      if (!reason.trim()) {
        throw new Error('Informe a justificativa do ajuste.');
      }

      // Construct ISO timestamp with -03:00 timezone for São Paulo
      const requestedOccurredAt = `${businessDate}T${timeValue}:00-03:00`;
      if (forgotten !== undefined) {
        const requested = Date.parse(requestedOccurredAt);
        const latest =
          Date.parse(punch.effectiveOccurredAt) - REPEATED_PUNCH_WINDOW_MINUTES * 60_000;
        if (requested > latest) {
          throw new Error(
            `Informe a hora da batida que você esqueceu, pelo menos ${REPEATED_PUNCH_WINDOW_MINUTES} minutos antes das ${formatInstantTime(punch.effectiveOccurredAt)}.`,
          );
        }
        if (
          forgotten.previousPunchAt !== null &&
          requested <= Date.parse(forgotten.previousPunchAt)
        ) {
          throw new Error(
            `A hora precisa ser depois da sua batida das ${formatInstantTime(forgotten.previousPunchAt)}.`,
          );
        }
      }

      try {
        return await api.createAdjustmentRequest({
          timePunchId: punch.id,
          requestedOccurredAt,
          reason: reason.trim(),
        });
      } catch (error) {
        // The answer of an earlier attempt was lost: the request is there, so go on to the punch
        // and let the server decide.
        const alreadySent =
          error instanceof ApiClientError && error.code === 'PENDING_REQUEST_EXISTS';
        if (isForgotten && alreadySent) return;
        throw error;
      }
    },
    onSuccess: () => {
      showToast(
        'success',
        'O administrador avaliará seu pedido de ajuste.',
        'Solicitação enviada!',
      );
      void queryClient.invalidateQueries({ queryKey: ['attendance'] });
      void queryClient.invalidateQueries({ queryKey: ['my-adjustment-requests'] });
      if (!isForgotten) onClose();
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Não foi possível enviar a solicitação.';
      setErrorMessage(msg);
      showToast('error', msg, 'Erro ao solicitar ajuste');
    },
  });

  if (!punch) return null;

  const currentFormattedTime = formatInstantTime(punch.effectiveOccurredAt);
  const kindLabel = punch.kind === 'CLOCK_IN' ? 'Entrada' : 'Saída';

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        if (!mutation.isPending) onClose();
      }}
      title={isForgotten ? 'Ajustar e bater o ponto' : 'Solicitar Ajuste de Ponto'}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setErrorMessage(null);
          // On the call, not on the mutation: it must not run after this person leaves the screen,
          // or the punch would go to whoever signs in next on the shared computer.
          mutation.mutate(undefined, { onSuccess: () => forgotten?.onRequested() });
        }}
        className="space-y-4"
      >
        {isForgotten ? (
          <p className="text-sm text-slate-600 dark:text-slate-300">
            A batida das {currentFormattedTime} passa a ser a que você esqueceu. Informe a que horas
            ela deveria ter sido e o motivo. O pedido vai para o administrador e a sua batida de
            agora é registrada.
          </p>
        ) : (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Caso tenha registrado o horário incorretamente, informe o horário real e a justificativa
            para avaliação da administração.
            <HelpHint
              article="pedir-ajuste"
              section="esqueci"
              title="E se eu não bati nenhuma vez?"
            >
              Este pedido corrige uma batida que existe. Se você não bateu, avise o administrador
              para ele inserir a batida que faltou.
            </HelpHint>
          </p>
        )}

        {errorMessage && (
          <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded-lg flex items-start gap-2 text-sm text-rose-700 dark:text-rose-300">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 p-3 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700/60 text-sm">
          <div>
            <span className="text-slate-400 block text-xs">Data:</span>
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              {formatDateBR(businessDate)}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block text-xs">Tipo de Ponto:</span>
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              {kindLabel} (Registrado: {currentFormattedTime})
            </span>
          </div>
        </div>

        <div>
          <label
            htmlFor="request-adjustment-modal-horario"
            className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1"
          >
            {isForgotten ? 'Hora da batida esquecida:' : 'Horário Correto Pretendido:'}
          </label>
          <div className="relative">
            <input
              id="request-adjustment-modal-horario"
              type="time"
              required
              value={timeValue}
              onChange={(e) => setTimeValue(e.target.value)}
              className="w-full pl-10 pr-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-amber-500 focus:border-amber-500 font-medium"
            />
            <Clock className="w-5 h-5 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
          </div>
        </div>

        <div>
          <label
            htmlFor="request-adjustment-modal-justificativa-motivo-do-ajuste"
            className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1"
          >
            Justificativa / Motivo do Ajuste:
          </label>
          <textarea
            id="request-adjustment-modal-justificativa-motivo-do-ajuste"
            required
            rows={3}
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Exemplo: Esqueci de bater na entrada após o almoço, comecei às 13:00."
            className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:ring-2 focus:ring-amber-500 focus:border-amber-500 text-sm"
          />
          <div className="flex justify-end text-xs text-slate-400 mt-1">
            {reason.length}/500 caracteres
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            disabled={mutation.isPending}
            className="px-4 py-2 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-medium transition"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={mutation.isPending}
            className="px-4 py-2 bg-amber-500 hover:bg-amber-600 active:bg-amber-700 text-slate-950 rounded-lg text-sm font-bold shadow-sm transition disabled:opacity-50"
          >
            {mutation.isPending
              ? 'Enviando...'
              : isForgotten
                ? 'Pedir ajuste e bater o ponto'
                : 'Enviar Solicitação'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
