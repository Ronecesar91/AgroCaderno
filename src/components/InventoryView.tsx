import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  Minus,
  Pencil,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import { INSUMO_CATEGORIES } from '../data/presets';
import {
  createFarmOperation,
  deleteInventoryItem,
  updateInventoryItem,
} from '../lib/firestoreService';
import { FarmOperation, InventoryItem, SCHEMA_LIMITS } from '../types/caderno';
import { ConfirmDialog } from './ConfirmDialog';
import { RegistryKind } from './QuickEntrySheet';

interface InventoryViewProps {
  userId: string;
  inventory: InventoryItem[];
  operations: FarmOperation[];
  onNewRecord: (kind: RegistryKind) => void;
  onNotify: (msg: string) => void;
}

const BRL = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

export const InventoryView: React.FC<InventoryViewProps> = ({
  userId,
  inventory,
  operations,
  onNewRecord,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('todos');
  const [adjustItem, setAdjustItem] = useState<{ item: InventoryItem; mode: 'in' | 'out' } | null>(
    null
  );
  const [adjustQty, setAdjustQty] = useState('1');
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [editMinQty, setEditMinQty] = useState('0');
  const [editUnitCost, setEditUnitCost] = useState('');
  const [editName, setEditName] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<InventoryItem | null>(null);
  const [busy, setBusy] = useState(false);

  const stats = useMemo(() => {
    let lowCount = 0;
    let totalValue = 0;
    for (const item of inventory) {
      if (item.minQuantity && item.quantity <= item.minQuantity) {
        lowCount += 1;
      }
      if (item.unitCost) {
        totalValue += item.quantity * item.unitCost;
      }
    }
    return { lowCount, totalValue };
  }, [inventory]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inventory.filter((item) => {
      if (categoryFilter !== 'todos' && item.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        (item.supplier || '').toLowerCase().includes(q)
      );
    });
  }, [inventory, search, categoryFilter]);

  const recentMovements = useMemo(
    () =>
      operations
        .filter(
          (op) =>
            op.operationType === 'compra_insumo' ||
            op.operationType === 'uso_insumo' ||
            op.operationType === 'aplicacao_insumo'
        )
        .slice(0, 8),
    [operations]
  );

  const handleConfirmAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustItem) return;
    const delta = Math.max(0, Number(adjustQty.replace(',', '.')) || 0);
    if (delta <= 0) return;

    setBusy(true);
    try {
      const nextQty =
        adjustItem.mode === 'in'
          ? adjustItem.item.quantity + delta
          : Math.max(0, adjustItem.item.quantity - delta);

      await updateInventoryItem(userId, adjustItem.item.id, { quantity: nextQty });
      await createFarmOperation(userId, {
        operationType: 'uso_insumo',
        date: new Date().toISOString().slice(0, 10),
        title: `${adjustItem.mode === 'in' ? 'Entrada' : 'Saída'}: ${adjustItem.item.name}`,
        category: adjustItem.item.category,
        quantity: delta,
        unit: adjustItem.item.unit,
        inventoryItemId: adjustItem.item.id,
        status: 'concluido',
      });
      onNotify(
        adjustItem.mode === 'in'
          ? `+${delta} ${adjustItem.item.unit} adicionados ao estoque.`
          : `-${delta} ${adjustItem.item.unit} baixados do estoque.`
      );
      setAdjustItem(null);
      setAdjustQty('1');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem || !editName.trim()) return;
    setBusy(true);
    try {
      await updateInventoryItem(userId, editingItem.id, {
        name: editName,
        minQuantity: Math.max(0, Number(editMinQty.replace(',', '.')) || 0),
        unitCost: editUnitCost.trim()
          ? Math.max(0, Number(editUnitCost.replace(',', '.')) || 0)
          : 0,
      });
      onNotify('Item de estoque atualizado.');
      setEditingItem(null);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await deleteInventoryItem(userId, deleteTarget.id);
      onNotify(`"${deleteTarget.name}" removido do estoque.`);
      setDeleteTarget(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* KPIs de Estoque */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] p-4 sm:p-5">
          <p className="text-xs font-medium text-stone-500 dark:text-stone-400">
            Itens em Estoque
          </p>
          <p className="mt-1.5 text-2xl font-bold font-mono-num">{inventory.length}</p>
          <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
            Insumos cadastrados
          </p>
        </div>

        <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] p-4 sm:p-5">
          <p className="text-xs font-medium text-stone-500 dark:text-stone-400">
            Estoque Baixo
          </p>
          <p
            className={`mt-1.5 text-2xl font-bold font-mono-num ${
              stats.lowCount > 0 ? 'text-amber-600 dark:text-amber-400' : ''
            }`}
          >
            {stats.lowCount}
          </p>
          <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
            Abaixo do mínimo configurado
          </p>
        </div>

        <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] p-4 sm:p-5">
          <p className="text-xs font-medium text-stone-500 dark:text-stone-400">
            Valor Estimado
          </p>
          <p className="mt-1.5 text-2xl font-bold font-mono-num text-emerald-700 dark:text-emerald-400">
            {BRL.format(stats.totalValue)}
          </p>
          <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
            Baseado no último custo unitário
          </p>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 lg:max-w-md">
          <Search className="h-4 w-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar insumo, categoria ou fornecedor..."
            className="w-full min-h-[44px] pl-10 pr-4 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNewRecord('compra_insumo')}
            className="min-h-[42px] px-4 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#141b17] text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 inline-flex items-center gap-2"
          >
            <ShoppingCart className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
            Compra de Insumo
          </button>
          <button
            type="button"
            onClick={() => onNewRecord('novo_insumo')}
            className="min-h-[42px] px-4 rounded-xl bg-emerald-700 text-xs font-semibold text-white hover:bg-emerald-800 inline-flex items-center gap-2"
          >
            <Plus className="h-4 w-4" />
            Novo Insumo
          </button>
        </div>
      </div>

      {/* Filtro de Categorias */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        <button
          type="button"
          onClick={() => setCategoryFilter('todos')}
          className={`min-h-[36px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 ${
            categoryFilter === 'todos'
              ? 'bg-emerald-700 text-white'
              : 'bg-stone-200/70 dark:bg-stone-800/70 text-stone-700 dark:text-stone-300'
          }`}
        >
          Todas Categorias
        </button>
        {INSUMO_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            className={`min-h-[36px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 ${
              categoryFilter === cat
                ? 'bg-emerald-700 text-white'
                : 'bg-stone-200/70 dark:bg-stone-800/70 text-stone-700 dark:text-stone-300'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Lista de Itens */}
      {inventory.length === 0 ? (
        <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] p-8 sm:p-12 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400">
            <Boxes className="h-7 w-7" />
          </div>
          <h3 className="mt-4 text-lg font-bold">Seu estoque de insumos está vazio</h3>
          <p className="mt-2 text-sm text-stone-600 dark:text-stone-400 max-w-md mx-auto">
            Cadastre seus adubos, sementes, mudas e defensivos ou lance uma compra de insumo com
            envio automático para o estoque.
          </p>
          <div className="mt-6 flex flex-col sm:flex-row justify-center gap-3">
            <button
              type="button"
              onClick={() => onNewRecord('compra_insumo')}
              className="min-h-[44px] px-5 rounded-xl bg-emerald-700 text-sm font-semibold text-white hover:bg-emerald-800 inline-flex items-center justify-center gap-2"
            >
              <ShoppingCart className="h-4 w-4" />
              Lançar Compra de Insumo
            </button>
            <button
              type="button"
              onClick={() => onNewRecord('novo_insumo')}
              className="min-h-[44px] px-5 rounded-xl border border-stone-300 dark:border-stone-700 text-sm font-semibold inline-flex items-center justify-center gap-2"
            >
              <Plus className="h-4 w-4" />
              Cadastrar Insumo Manual
            </button>
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] p-8 text-center text-sm text-stone-500">
          Nenhum insumo encontrado para esse filtro.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filtered.map((item) => {
            const isLow = Boolean(item.minQuantity && item.quantity <= item.minQuantity);
            return (
              <div
                key={item.id}
                className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h4 className="text-sm font-bold text-stone-900 dark:text-stone-100 truncate">
                        {item.name}
                      </h4>
                      {isLow && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/60 text-[10px] font-bold text-amber-800 dark:text-amber-300 shrink-0">
                          <AlertTriangle className="h-3 w-3" />
                          Baixo
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                      {item.category}
                      {item.supplier ? ` · ${item.supplier}` : ''}
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    <p className="text-lg font-bold font-mono-num text-emerald-700 dark:text-emerald-400">
                      {item.quantity} {item.unit}
                    </p>
                    {item.unitCost ? (
                      <p className="text-[11px] font-mono-num text-stone-500">
                        {BRL.format(item.unitCost)} / {item.unit}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-stone-100 dark:border-stone-800/80">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setAdjustItem({ item, mode: 'in' });
                        setAdjustQty('1');
                      }}
                      className="min-h-[36px] px-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 text-xs font-semibold hover:bg-emerald-100 inline-flex items-center gap-1"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Entrada
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAdjustItem({ item, mode: 'out' });
                        setAdjustQty('1');
                      }}
                      className="min-h-[36px] px-3 rounded-lg bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-200 text-xs font-semibold hover:bg-stone-200 inline-flex items-center gap-1"
                    >
                      <Minus className="h-3.5 w-3.5" />
                      Baixa
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingItem(item);
                        setEditName(item.name);
                        setEditMinQty(String(item.minQuantity ?? 0));
                        setEditUnitCost(item.unitCost !== undefined ? String(item.unitCost) : '');
                      }}
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
                      aria-label={`Editar ${item.name}`}
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item)}
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                      aria-label={`Excluir ${item.name}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Histórico recente de movimentações de estoque */}
      {recentMovements.length > 0 && (
        <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] p-4 sm:p-5">
          <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100 mb-3">
            Últimas Movimentações de Estoque
          </h3>
          <div className="divide-y divide-stone-100 dark:divide-stone-800 text-xs">
            {recentMovements.map((op) => (
              <div key={op.id} className="py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-stone-800 dark:text-stone-200 truncate">
                    {op.title}
                  </p>
                  <p className="text-stone-500 dark:text-stone-400">
                    {op.date}
                    {op.counterparty ? ` · ${op.counterparty}` : ''}
                  </p>
                </div>
                <div className="text-right font-mono-num shrink-0">
                  <p className="font-semibold">
                    {op.quantity} {op.unit}
                  </p>
                  {op.totalValue ? (
                    <p className="text-stone-500">{BRL.format(op.totalValue)}</p>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modal Ajuste de Saldo */}
      {adjustItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleConfirmAdjust}
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#141b17] border border-stone-200 dark:border-stone-800 p-5 space-y-4 shadow-xl"
          >
            <h3 className="text-base font-bold">
              {adjustItem.mode === 'in' ? 'Entrada no Estoque' : 'Baixa de Estoque'}
            </h3>
            <p className="text-xs text-stone-500">
              {adjustItem.item.name} — Saldo atual: {adjustItem.item.quantity} {adjustItem.item.unit}
            </p>
            <div>
              <label className="block text-xs font-semibold mb-1.5">
                Quantidade ({adjustItem.item.unit})
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={adjustQty}
                onChange={(e) => setAdjustQty(e.target.value)}
                autoFocus
                required
                className="w-full min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3.5 text-sm font-mono-num"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdjustItem(null)}
                className="min-h-[40px] px-4 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[40px] px-4 rounded-xl bg-emerald-700 text-white text-xs font-semibold"
              >
                {busy ? 'Salvando...' : 'Confirmar'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Editar Insumo */}
      {editingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#141b17] border border-stone-200 dark:border-stone-800 p-5 space-y-4 shadow-xl"
          >
            <h3 className="text-base font-bold">Editar Item do Estoque</h3>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Nome</label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  maxLength={SCHEMA_LIMITS.INVENTORY_NAME_MAX}
                  required
                  className="w-full min-h-[42px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Estoque Mínimo ({editingItem.unit})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={editMinQty}
                    onChange={(e) => setEditMinQty(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Custo Unit. (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={editUnitCost}
                    onChange={(e) => setEditUnitCost(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 text-sm font-mono-num"
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="min-h-[40px] px-4 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[40px] px-4 rounded-xl bg-emerald-700 text-white text-xs font-semibold"
              >
                Salvar
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Excluir insumo do estoque?"
        description={`O item "${deleteTarget?.name || ''}" será removido permanentemente do controle de estoque.`}
        confirmLabel="Excluir Insumo"
        destructive
        busy={busy}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
