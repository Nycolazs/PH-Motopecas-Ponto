import { nextPunchAllowedAt } from '@ph-ponto/shared';

import type { EffectivePunch } from '../api/contracts.js';
import { formatInstantTime } from '../lib/format.js';
import { Modal } from './modal.js';

/** Shown when the server refuses a punch right after another one. Nothing was registered. */
export function RepeatedPunchModal({
  punch,
  employeeName,
  sharedComputer,
  onClose,
  onForgotten,
}: {
  /** The punch already registered, or null while there is nothing to ask. */
  punch: EffectivePunch | null;
  /** Always shown: a colleague may be punching in a session that was left open. */
  employeeName: string;
  /** Closing signs the person out, so that the next one in the queue uses their own login. */
  sharedComputer: boolean;
  onClose: () => void;
  onForgotten: () => void;
}): React.JSX.Element | null {
  if (punch === null) return null;

  const time = formatInstantTime(punch.effectiveOccurredAt);
  const allowedAt = nextPunchAllowedAt(
    new Date(Math.min(Date.parse(punch.originalOccurredAt), Date.parse(punch.effectiveOccurredAt))),
  );

  return (
    <Modal isOpen onClose={onClose} title={`${employeeName}, você já bateu o ponto às ${time}`}>
      <div className="space-y-4 text-sm text-slate-600 dark:text-slate-300">
        <p>
          A sua {punch.kind === 'CLOCK_IN' ? 'entrada' : 'saída'} das {time} está registrada.
          Nenhuma batida nova foi feita agora.
        </p>
        <button
          type="button"
          autoFocus
          onClick={onClose}
          className="w-full px-4 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-base font-bold transition"
        >
          {sharedComputer ? 'Foi engano, sair' : 'Foi engano, fechar'}
        </button>
        <button
          type="button"
          onClick={onForgotten}
          className="w-full px-4 py-3 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-left transition"
        >
          <strong className="block text-slate-900 dark:text-white">
            Esqueci uma batida antes dessa
          </strong>
          Informe a hora certa e o motivo para bater o ponto de novo.
        </button>
        <p>
          Se for mesmo outra batida, volte a partir das {formatInstantTime(allowedAt.toISOString())}
          .
        </p>
        {sharedComputer && (
          <p className="font-semibold text-slate-900 dark:text-white">
            Não é {employeeName}? Saia e entre com o seu login.
          </p>
        )}
      </div>
    </Modal>
  );
}
