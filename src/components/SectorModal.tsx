import React, { useEffect, useState } from 'react';
import { Check, MapPin, Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  createFieldSector,
  deleteFieldSector,
  updateFieldSector,
} from '../lib/firestoreService';
import { FieldSector, SCHEMA_LIMITS } from '../types/caderno';

interface SectorModalProps {
  open: boolean;
  userId: string;
  sectors: FieldSector[];
  onClose: () => void;
  onNotify: (msg: string) => void;
  onSectorCreated?: (sectorName: string) => void;
}

export const SectorModal: React.FC<SectorModalProps> = ({
  open,
  userId,
  sectors,
  onClose,
  onNotify,
  onSectorCreated,
}) => {
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName('');
    setNotes('');
    setEditingId(null);
    setEditName('');
    setError(null);
  }, [open]);

  if (!open) return null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) {
      setError('Digite o nome do setor.');
      return;
    }
    const exists = sectors.some((s) => s.name.toLowerCase() === clean.toLowerCase());
    if (exists) {
      setError('Já existe um setor com esse nome.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await createFieldSector(userId, { name: clean, notes });
      setName('');
      setNotes('');
      onSectorCreated?.(clean);
      onNotify(`Setor "${clean}" criado com sucesso.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar setor.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEdit = async (sectorId: string) => {
    const clean = editName.trim();
    if (!clean) return;
    setBusy(true);
    try {
      await updateFieldSector(userId, sectorId, { name: clean });
      setEditingId(null);
      onNotify('Setor atualizado.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (sector: FieldSector) => {
    setBusy(true);
    try {
      await deleteFieldSector(userId, sector.id);
      onNotify(`Setor "${sector.name}" removido.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sector-modal-title"
    >
      <div className="w-full sm:max-w-lg max-h-[88dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#141b17] border border-stone-200 dark:border-stone-800 shadow-2xl overflow-hidden">
        <div className="sm:hidden pt-3 pb-1 flex justify-center">
          <span className="w-10 h-1.5 rounded-full bg-stone-300 dark:bg-stone-700" />
        </div>

        <div className="px-5 py-3.5 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400">
              <MapPin className="h-5 w-5" />
            </span>
            <div>
              <h2 id="sector-modal-title" className="text-base font-bold">
                Setores da Propriedade
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Crie e gerencie seus setores do zero
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
            aria-label="Fechar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <form onSubmit={handleCreate} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5">
                Nome do Novo Setor
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={SCHEMA_LIMITS.SETOR_MAX}
                  placeholder="Ex.: Estufa Norte, Talhão A, Lote 1..."
                  className="flex-1 min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[44px] px-4 rounded-xl bg-emerald-700 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 inline-flex items-center gap-1.5 shrink-0"
                >
                  <Plus className="h-4 w-4" />
                  Criar
                </button>
              </div>
            </div>

            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={SCHEMA_LIMITS.SECTOR_NOTES_MAX}
              placeholder="Observação opcional (ex.: área, cobertura, irrigação...)"
              className="w-full min-h-[40px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3.5 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />

            {error && (
              <p className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>
            )}
          </form>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-stone-500 dark:text-stone-400">
              Setores cadastrados ({sectors.length})
            </p>
            {sectors.length === 0 ? (
              <div className="rounded-xl border border-dashed border-stone-200 dark:border-stone-800 p-5 text-center text-xs text-stone-500 dark:text-stone-400">
                Nenhum setor criado ainda. Use o campo acima para cadastrar seu primeiro setor.
              </div>
            ) : (
              <div className="divide-y divide-stone-100 dark:divide-stone-800 border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden">
                {sectors.map((sector) => (
                  <div
                    key={sector.id}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-2 bg-white dark:bg-[#141b17]"
                  >
                    {editingId === sector.id ? (
                      <div className="flex-1 flex items-center gap-2">
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          maxLength={SCHEMA_LIMITS.SETOR_MAX}
                          className="flex-1 min-h-[36px] rounded-lg border border-emerald-600 bg-stone-50 dark:bg-stone-900 px-2.5 text-xs"
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleSaveEdit(sector.id)}
                          className="min-h-[36px] px-3 rounded-lg bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Salvar
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                            {sector.name}
                          </p>
                          {sector.notes && (
                            <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                              {sector.notes}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setEditingId(sector.id);
                              setEditName(sector.name);
                            }}
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
                            aria-label={`Editar ${sector.name}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDelete(sector)}
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                            aria-label={`Remover ${sector.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-stone-200 dark:border-stone-800 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-5 rounded-xl bg-stone-900 dark:bg-stone-100 text-xs font-semibold text-white dark:text-stone-900"
          >
            Concluir
          </button>
        </div>
      </div>
    </div>
  );
};
