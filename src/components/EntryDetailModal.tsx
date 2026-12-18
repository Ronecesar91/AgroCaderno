import React, { useState } from 'react';
import { BellPlus, Calendar, CheckCircle2, Edit3, MapPin, Package, Trash2, User, X } from 'lucide-react';
import { EntryStatus, FieldEntry } from '../types/caderno';
import { createFieldReminder, deleteFieldEntry, updateFieldEntry } from '../lib/firestoreService';
import { ConfirmDialog } from './ConfirmDialog';
import { EntryPhotoThumb } from './EntryPhotoThumb';

interface EntryDetailModalProps {
  entry: FieldEntry | null;
  userId: string;
  onClose: () => void;
  onEdit: (entry: FieldEntry) => void;
  onNotify: (msg: string) => void;
}

const STATUS_LABELS: Record<EntryStatus, string> = {
  ativo: 'Em cultivo',
  colhido: 'Colhido',
  replantado: 'Replantado',
  arquivado: 'Arquivado',
};

export const EntryDetailModal: React.FC<EntryDetailModalProps> = ({
  entry,
  userId,
  onClose,
  onEdit,
  onNotify,
}) => {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!entry) return null;

  const handleStatusChange = async (nextStatus: EntryStatus) => {
    setBusy(true);
    try {
      await updateFieldEntry(userId, entry.id, { status: nextStatus });
      onNotify(`Status atualizado para "${STATUS_LABELS[nextStatus]}".`);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleCreateQuickReminder = async () => {
    setBusy(true);
    try {
      const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
      await createFieldReminder(userId, {
        entryId: entry.id,
        titulo: `Vistoria: ${entry.cultura}`,
        cultura: entry.cultura,
        setor: entry.setor,
        dueDate: tomorrow,
        notifyPush: true,
        notes: `${entry.tipoLocal} ${entry.numeroCanteiro || ''}`.trim(),
      });
      onNotify('Lembrete criado para amanhã.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    try {
      await deleteFieldEntry(userId, entry.id);
      setConfirmDelete(false);
      onNotify('Registro removido.');
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-4"
        role="dialog"
        aria-modal="true"
      >
        <div className="w-full sm:max-w-lg max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#141b17] border border-stone-200 dark:border-stone-800 shadow-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-stone-500 dark:text-stone-400">
                {STATUS_LABELS[entry.status]} · {entry.hasPendingWrites ? 'Pendente (Offline)' : 'Salvo no Firebase'}
              </p>
              <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100 truncate">
                {entry.cultura}
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
              aria-label="Fechar detalhes"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {entry.fotoUrl && (
              <EntryPhotoThumb
                entryId={entry.id}
                fotoUrl={entry.fotoUrl}
                alt={`Foto de ${entry.cultura}`}
                className="w-full max-h-64 rounded-xl object-cover border border-stone-200 dark:border-stone-800"
              />
            )}

            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-900/70 border border-stone-200/70 dark:border-stone-800">
                <span className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400">
                  <Calendar className="h-3.5 w-3.5" />
                  Data do Plantio
                </span>
                <p className="mt-1 font-semibold font-mono-num">{entry.dataPlantio}</p>
              </div>
              <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-900/70 border border-stone-200/70 dark:border-stone-800">
                <span className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400">
                  <MapPin className="h-3.5 w-3.5" />
                  Local
                </span>
                <p className="mt-1 font-semibold">
                  {entry.tipoLocal} {entry.setor ? `· Setor ${entry.setor}` : ''} {entry.numeroCanteiro ? `· Nº ${entry.numeroCanteiro}` : ''}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-900/70 border border-stone-200/70 dark:border-stone-800">
                <span className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400">
                  <Package className="h-3.5 w-3.5" />
                  Quantidade / Origem
                </span>
                <p className="mt-1 font-medium text-stone-800 dark:text-stone-200">
                  {entry.quantidade || '—'}
                </p>
                {entry.procedencia && (
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">{entry.procedencia}</p>
                )}
              </div>
              <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-900/70 border border-stone-200/70 dark:border-stone-800">
                <span className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400">
                  <User className="h-3.5 w-3.5" />
                  Responsável
                </span>
                <p className="mt-1 font-semibold">{entry.responsavel || '—'}</p>
              </div>
            </div>

            {entry.observacoes && (
              <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-stone-900/70 border border-stone-200/70 dark:border-stone-800">
                <p className="text-xs font-semibold text-stone-500 dark:text-stone-400 mb-1">
                  Notas de Campo
                </p>
                <p className="text-sm text-stone-800 dark:text-stone-200 whitespace-pre-line">
                  {entry.observacoes}
                </p>
              </div>
            )}

            {entry.status !== 'arquivado' && (
              <div>
                <p className="text-xs font-semibold text-stone-500 dark:text-stone-400 mb-2">
                  Atualizar Status do Canteiro
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {(['ativo', 'colhido', 'replantado'] as EntryStatus[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      disabled={busy || entry.status === st}
                      onClick={() => handleStatusChange(st)}
                      className={`min-h-[42px] px-3 rounded-xl text-xs font-semibold border transition-colors ${
                        entry.status === st
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 border-stone-200 dark:border-stone-700 hover:border-emerald-600'
                      }`}
                    >
                      {STATUS_LABELS[st]}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="px-5 py-3.5 border-t border-stone-200 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmDelete(true)}
                className="min-h-[44px] px-3.5 rounded-xl border border-red-200 dark:border-red-900/50 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-1.5"
              >
                <Trash2 className="h-4 w-4" />
                Excluir
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleCreateQuickReminder}
                className="min-h-[44px] px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 flex items-center gap-1.5"
              >
                <BellPlus className="h-4 w-4" />
                Lembrete Amanhã
              </button>
            </div>
            {entry.status !== 'arquivado' && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEdit(entry);
                }}
                className="min-h-[44px] px-4 rounded-xl bg-emerald-700 text-xs font-semibold text-white hover:bg-emerald-800 flex items-center gap-1.5"
              >
                <Edit3 className="h-4 w-4" />
                Editar
              </button>
            )}
            {entry.status === 'arquivado' && (
              <span className="inline-flex items-center gap-1.5 text-xs text-stone-500">
                <CheckCircle2 className="h-4 w-4" /> Arquivado
              </span>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title="Excluir registro de plantio?"
        description={`O lançamento "${entry.cultura}" (${entry.dataPlantio}) será removido permanentemente do seu caderno de campo.`}
        confirmLabel="Excluir Registro"
        destructive
        busy={busy}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
      />
    </>
  );
};
