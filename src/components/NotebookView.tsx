import React, { useMemo, useState } from 'react';
import {
  Camera,
  Check,
  ChevronRight,
  Clock,
  DollarSign,
  Droplets,
  Edit3,
  PackageCheck,
  Plus,
  Search,
  Settings2,
  ShoppingCart,
  Sprout,
  Trash2,
  Upload,
  Wrench,
} from 'lucide-react';
import { deleteFarmOperation } from '../lib/firestoreService';
import { EntryStatus, FarmOperation, FieldEntry, FieldSector } from '../types/caderno';
import { ConfirmDialog } from './ConfirmDialog';
import { EntryPhotoThumb } from './EntryPhotoThumb';
import { RegistryKind } from './QuickEntrySheet';

function formatDateBR(dateStr: string): string {
  if (!dateStr) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return dateStr;
}

type CadernoScope =
  | 'plantios'
  | 'compras'
  | 'tratos'
  | 'aplicacoes'
  | 'colheitas'
  | 'tudo';

interface NotebookViewProps {
  userId: string;
  entries: FieldEntry[];
  operations: FarmOperation[];
  sectors: FieldSector[];
  hasWorkspaceData: boolean;
  loading: boolean;
  onNewRecord: (kind?: RegistryKind) => void;
  onImportSpreadsheet: () => void;
  onManageSectors: () => void;
  onClearDatabase: () => void;
  onSelectEntry: (entry: FieldEntry) => void;
  onEditOperation: (op: FarmOperation) => void;
  onNotify: (msg: string) => void;
}

const STATUS_TEXT: Record<EntryStatus, string> = {
  ativo: 'Em cultivo',
  colhido: 'Colhido',
  replantado: 'Replantado',
  arquivado: 'Arquivado',
};

const BRL = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

export const NotebookView: React.FC<NotebookViewProps> = ({
  userId,
  entries,
  operations,
  sectors,
  hasWorkspaceData,
  loading,
  onNewRecord,
  onImportSpreadsheet,
  onManageSectors,
  onClearDatabase,
  onSelectEntry,
  onEditOperation,
  onNotify,
}) => {
  const [scope, setScope] = useState<CadernoScope>('plantios');
  const [search, setSearch] = useState('');
  const [setorFilter, setSetorFilter] = useState<string>('todos');
  const [statusFilter, setStatusFilter] = useState<string>('todos');
  const [deleteOpTarget, setDeleteOpTarget] = useState<FarmOperation | null>(null);
  const [deletingOp, setDeletingOp] = useState(false);

  // Merge user-created sectors + any sector names present on imported entries/operations (zero hardcoded names!)
  const availableSectors = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of sectors) {
      const clean = s.name.trim();
      if (clean && !map.has(clean.toLowerCase())) map.set(clean.toLowerCase(), clean);
    }
    for (const e of entries) {
      const clean = (e.setor || '').trim();
      if (clean && !map.has(clean.toLowerCase())) map.set(clean.toLowerCase(), clean);
    }
    for (const op of operations) {
      const clean = (op.sector || '').trim();
      if (clean && !map.has(clean.toLowerCase())) map.set(clean.toLowerCase(), clean);
    }
    return Array.from(map.values());
  }, [sectors, entries, operations]);

  const counts = useMemo(() => {
    const compras = operations.filter((o) => o.operationType === 'compra_insumo').length;
    const tratos = operations.filter((o) => o.operationType === 'trato').length;
    const aplicacoes = operations.filter((o) => o.operationType === 'aplicacao_insumo').length;
    const colheitas = operations.filter(
      (o) => o.operationType === 'colheita_destino' || o.operationType === 'venda'
    ).length;
    return {
      plantios: entries.length,
      compras,
      tratos,
      aplicacoes,
      colheitas,
      tudo: entries.length + compras + tratos + aplicacoes + colheitas,
    };
  }, [entries, operations]);

  const statusCounts = useMemo(() => {
    const c = { todos: entries.length, ativo: 0, colhido: 0, replantado: 0 };
    for (const item of entries) {
      if (item.status === 'ativo') c.ativo += 1;
      else if (item.status === 'colhido') c.colhido += 1;
      else if (item.status === 'replantado') c.replantado += 1;
    }
    return c;
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((item) => {
      if (setorFilter !== 'todos' && (item.setor || '').toLowerCase() !== setorFilter.toLowerCase()) {
        return false;
      }
      if (statusFilter !== 'todos' && item.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.cultura.toLowerCase().includes(q) ||
        item.setor.toLowerCase().includes(q) ||
        item.numeroCanteiro.toLowerCase().includes(q) ||
        item.procedencia.toLowerCase().includes(q) ||
        item.responsavel.toLowerCase().includes(q) ||
        (item.observacoes || '').toLowerCase().includes(q)
      );
    });
  }, [entries, search, setorFilter, statusFilter]);

  const filteredOperations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return operations.filter((op) => {
      if (op.operationType === 'uso_insumo') return false;
      if (scope === 'compras' && op.operationType !== 'compra_insumo') return false;
      if (scope === 'tratos' && op.operationType !== 'trato') return false;
      if (scope === 'aplicacoes' && op.operationType !== 'aplicacao_insumo') return false;
      if (
        scope === 'colheitas' &&
        op.operationType !== 'colheita_destino' &&
        op.operationType !== 'venda'
      ) {
        return false;
      }

      if (setorFilter !== 'todos') {
        if ((op.sector || '').toLowerCase() !== setorFilter.toLowerCase()) return false;
      }

      if (!q) return true;
      return (
        op.title.toLowerCase().includes(q) ||
        (op.cropPlot || '').toLowerCase().includes(q) ||
        (op.tempo || '').toLowerCase().includes(q) ||
        (op.quantityText || '').toLowerCase().includes(q) ||
        (op.category || '').toLowerCase().includes(q) ||
        (op.sector || '').toLowerCase().includes(q) ||
        (op.canteiro || '').toLowerCase().includes(q) ||
        (op.counterparty || '').toLowerCase().includes(q) ||
        (op.responsible || '').toLowerCase().includes(q) ||
        (op.notes || '').toLowerCase().includes(q)
      );
    });
  }, [operations, scope, search, setorFilter]);

  const unifiedTimeline = useMemo(() => {
    const items: (
      | { kind: 'entry'; date: string; entry: FieldEntry }
      | { kind: 'op'; date: string; op: FarmOperation }
    )[] = [];

    for (const entry of filteredEntries) {
      items.push({ kind: 'entry', date: entry.dataPlantio, entry });
    }
    for (const op of filteredOperations) {
      items.push({ kind: 'op', date: op.date, op });
    }
    return items.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [filteredEntries, filteredOperations]);

  const opTotals = useMemo(() => {
    let total = 0;
    for (const op of filteredOperations) {
      if (op.totalValue) total += op.totalValue;
    }
    return total;
  }, [filteredOperations]);

  const handleConfirmDeleteOp = async () => {
    if (!deleteOpTarget) return;
    setDeletingOp(true);
    try {
      await deleteFarmOperation(userId, deleteOpTarget.id);
      onNotify('Registro excluído.');
      setDeleteOpTarget(null);
    } finally {
      setDeletingOp(false);
    }
  };

  const renderOperationCard = (op: FarmOperation) => {
    const isCompra = op.operationType === 'compra_insumo';
    const isTrato = op.operationType === 'trato';
    const isAplicacao = op.operationType === 'aplicacao_insumo';
    const isColheita = op.operationType === 'colheita_destino' || op.operationType === 'venda';

    const Icon = isCompra
      ? ShoppingCart
      : isTrato
      ? Wrench
      : isAplicacao
      ? Droplets
      : op.operationType === 'venda'
      ? DollarSign
      : PackageCheck;

    const label = isCompra
      ? 'Compra de Insumo'
      : isTrato
      ? 'Trato Cultural'
      : isAplicacao
      ? 'Aplicação de Insumo'
      : 'Colheita / Destino';

    const badgeColor = isColheita
      ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400'
      : isCompra
      ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-400'
      : isAplicacao
      ? 'bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-400'
      : 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400';

    return (
      <div
        key={op.id}
        className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] p-4 flex items-start justify-between gap-3"
      >
        <div className="flex items-start gap-3 min-w-0">
          <div className={`h-11 w-11 rounded-xl flex items-center justify-center shrink-0 ${badgeColor}`}>
            <Icon className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${badgeColor}`}>
                {label}
              </span>
              {op.category && (
                <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300">
                  {op.category}
                </span>
              )}
              {op.addedToStock && (
                <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300">
                  No Estoque
                </span>
              )}
              <span className="text-xs font-mono-num text-stone-500 dark:text-stone-400">
                {formatDateBR(op.date)}
              </span>
            </div>

            <p className="text-sm font-bold text-stone-900 dark:text-stone-100 mt-1 truncate">
              {op.title}
            </p>

            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              {[
                op.quantityText || (op.quantity > 0 ? `${op.quantity} ${op.unit}` : ''),
                op.cropPlot && op.cropPlot !== op.title ? op.cropPlot : '',
                op.tempo || '',
                op.sector || '',
                op.canteiro || '',
                op.counterparty || '',
                op.responsible || '',
              ]
                .filter(Boolean)
                .join(' · ') || 'Sem detalhes adicionais'}
            </p>

            {op.notes && (
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 line-clamp-2">
                {op.notes}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-col items-end gap-1.5 shrink-0">
          {op.totalValue !== undefined && op.totalValue > 0 && (
            <span
              className={`text-sm font-bold font-mono-num ${
                isColheita ? 'text-emerald-700 dark:text-emerald-400' : 'text-stone-900 dark:text-stone-100'
              }`}
            >
              {BRL.format(op.totalValue)}
            </span>
          )}
          {isColheita && op.unitPrice !== undefined && op.unitPrice > 0 && (
            <span className="text-[11px] font-mono-num text-stone-500 dark:text-stone-400">
              {BRL.format(op.unitPrice)} / {op.unit}
            </span>
          )}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onEditOperation(op)}
              className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
              aria-label={`Editar ${op.title}`}
            >
              <Edit3 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setDeleteOpTarget(op)}
              className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
              aria-label={`Excluir ${op.title}`}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    );
  };

  const operationTabMeta: Record<
    'compras' | 'tratos' | 'aplicacoes' | 'colheitas',
    { empty: string; cta: string; kind: RegistryKind }
  > = {
    compras: {
      empty: 'Nenhuma compra de insumo registrada ainda.',
      cta: 'Lançar Compra de Insumo',
      kind: 'compra_insumo',
    },
    tratos: {
      empty: 'Nenhum trato cultural registrado ainda.',
      cta: 'Lançar Trato Cultural',
      kind: 'trato',
    },
    aplicacoes: {
      empty: 'Nenhuma aplicação de insumo registrada ainda.',
      cta: 'Lançar Aplicação de Insumo',
      kind: 'aplicacao_insumo',
    },
    colheitas: {
      empty: 'Nenhuma colheita ou destino registrado ainda.',
      cta: 'Lançar Colheita / Destino',
      kind: 'colheita_destino',
    },
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* 5 Abas da Planilha + Tudo */}
      <div
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
        role="tablist"
        aria-label="Abas do controle de plantio"
      >
        {(
          [
            ['plantios', '1 - Controle de Plantio', counts.plantios],
            ['compras', '2 - Compra de Insumos', counts.compras],
            ['tratos', '3 - Tratos Culturais', counts.tratos],
            ['aplicacoes', '4 - Aplicação de Insumos', counts.aplicacoes],
            ['colheitas', '5 - Colheita / Destino', counts.colheitas],
            ['tudo', 'Tudo', counts.tudo],
          ] as const
        ).map(([id, label, count]) => {
          const active = scope === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setScope(id)}
              className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap shrink-0 flex items-center gap-1.5 border ${
                active
                  ? 'bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 border-stone-900 dark:border-stone-100'
                  : 'bg-white dark:bg-[#141b17] text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-800 hover:border-emerald-600'
              }`}
            >
              <span>{label}</span>
              <span className="font-mono-num text-[11px] opacity-75">({count})</span>
            </button>
          );
        })}
      </div>

      {/* Toolbar: Busca, Status (em Plantios) e Ações */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 lg:max-w-md">
          <Search className="h-4 w-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar cultura, insumo, destino, setor ou nota..."
            className="w-full min-h-[44px] pl-10 pr-4 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
          {(scope === 'plantios' || scope === 'tudo') && (
            <div
              className="flex items-center gap-1 overflow-x-auto no-scrollbar rounded-xl bg-stone-200/60 dark:bg-stone-900 p-1 flex-1 sm:flex-initial"
              role="tablist"
              aria-label="Filtrar plantios por status"
            >
              {(['todos', 'ativo', 'colhido', 'replantado'] as const).map((st) => {
                const active = statusFilter === st;
                const count = statusCounts[st];
                return (
                  <button
                    key={st}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setStatusFilter(st)}
                    className={`min-h-[36px] px-2.5 sm:px-3 rounded-lg text-xs font-semibold transition-all whitespace-nowrap shrink-0 flex items-center gap-1 ${
                      active
                        ? 'bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 shadow-xs'
                        : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                    }`}
                  >
                    <span>{st === 'todos' ? 'Todos' : STATUS_TEXT[st]}</span>
                    <span className="font-mono-num text-[11px] opacity-75">({count})</span>
                  </button>
                );
              })}
            </div>
          )}

          {(scope === 'colheitas' || scope === 'compras') && filteredOperations.length > 0 && opTotals > 0 && (
            <div className="px-3.5 min-h-[42px] rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/50 flex items-center gap-2 text-xs">
              <span className="text-stone-600 dark:text-stone-300">
                {scope === 'colheitas' ? 'Total Colheitas/Vendas:' : 'Total Comprado:'}
              </span>
              <span className="font-bold font-mono-num text-emerald-800 dark:text-emerald-300">
                {BRL.format(opTotals)}
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={onImportSpreadsheet}
            className="min-h-[44px] px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#141b17] text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Upload className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <span>Importar Excel / CSV</span>
          </button>

          {hasWorkspaceData && (
            <button
              type="button"
              onClick={onClearDatabase}
              className="min-h-[44px] px-3.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-white dark:bg-[#141b17] text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              title="Apagar todos os dados desta base para recomeçar do zero"
            >
              <Trash2 className="h-4 w-4 shrink-0" />
              <span>Limpar Base</span>
            </button>
          )}
        </div>
      </div>

      {/* Barra Dinâmica de Setores (sem setores pré-fixados; criada do zero pelo usuário) */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        <button
          type="button"
          onClick={() => setSetorFilter('todos')}
          className={`min-h-[38px] px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            setorFilter === 'todos'
              ? 'bg-emerald-700 text-white'
              : 'bg-stone-200/70 dark:bg-stone-800/70 text-stone-700 dark:text-stone-300 hover:bg-stone-300/70'
          }`}
        >
          Todos Setores
        </button>

        {availableSectors.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setSetorFilter(s)}
            className={`min-h-[38px] px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              setorFilter.toLowerCase() === s.toLowerCase()
                ? 'bg-emerald-700 text-white'
                : 'bg-stone-200/70 dark:bg-stone-800/70 text-stone-700 dark:text-stone-300 hover:bg-stone-300/70'
            }`}
          >
            {s}
          </button>
        ))}

        <button
          type="button"
          onClick={onManageSectors}
          className="min-h-[38px] px-3 rounded-lg text-xs font-semibold border border-dashed border-emerald-600/70 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
        >
          {availableSectors.length === 0 ? (
            <>
              <Plus className="h-3.5 w-3.5" />
              Criar Setor
            </>
          ) : (
            <>
              <Settings2 className="h-3.5 w-3.5" />
              Gerenciar Setores
            </>
          )}
        </button>
      </div>

      {/* Conteúdo */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {[1, 2, 3, 4].map((k) => (
            <div
              key={k}
              className="h-20 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] animate-pulse"
            />
          ))}
        </div>
      ) : scope === 'compras' || scope === 'tratos' || scope === 'aplicacoes' || scope === 'colheitas' ? (
        filteredOperations.length === 0 ? (
          <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] p-8 sm:p-10 text-center space-y-4">
            <p className="text-sm font-semibold text-stone-700 dark:text-stone-300">
              {operationTabMeta[scope].empty}
            </p>
            <button
              type="button"
              onClick={() => onNewRecord(operationTabMeta[scope].kind)}
              className="min-h-[44px] px-5 rounded-xl bg-emerald-700 text-xs font-semibold text-white hover:bg-emerald-800 inline-flex items-center gap-2"
            >
              <Plus className="h-4 w-4" />
              {operationTabMeta[scope].cta}
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => onNewRecord(operationTabMeta[scope].kind)}
                className="min-h-[38px] px-4 rounded-xl bg-emerald-700 text-xs font-semibold text-white hover:bg-emerald-800 inline-flex items-center gap-1.5"
              >
                <Plus className="h-3.5 w-3.5" />
                {operationTabMeta[scope].cta}
              </button>
            </div>
            <div className="xl:hidden grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredOperations.map(renderOperationCard)}
            </div>

            <div className="hidden xl:block rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] overflow-hidden">
              <div className="overflow-x-auto">
                {scope === 'compras' && (
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-stone-200 dark:border-stone-800 text-xs font-semibold text-stone-500 dark:text-stone-400 bg-stone-50/70 dark:bg-stone-900/40">
                        <th className="py-3 px-4">Data</th>
                        <th className="py-3 px-4">Insumo</th>
                        <th className="py-3 px-4">Quantidade</th>
                        <th className="py-3 px-4">Finalidade</th>
                        <th className="py-3 px-4">Procedência</th>
                        <th className="py-3 px-4 text-right">Valor</th>
                        <th className="py-3 px-4 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-stone-800/80 text-sm">
                      {filteredOperations.map((op) => (
                        <tr
                          key={op.id}
                          className="hover:bg-stone-50 dark:hover:bg-stone-900/50 transition-colors"
                        >
                          <td className="py-3 px-4 font-mono-num text-xs text-stone-600 dark:text-stone-300 whitespace-nowrap">
                            {formatDateBR(op.date)}
                          </td>
                          <td className="py-3 px-4 font-semibold text-stone-900 dark:text-stone-100">
                            <div className="flex items-center gap-2">
                              <span>{op.title}</span>
                              {op.addedToStock && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-[10px] font-semibold text-emerald-800 dark:text-emerald-300">
                                  Estoque
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-stone-700 dark:text-stone-300 whitespace-nowrap">
                            {op.quantityText || `${op.quantity} ${op.unit}`}
                          </td>
                          <td className="py-3 px-4 text-stone-600 dark:text-stone-300 max-w-[260px]">
                            {op.category || '—'}
                          </td>
                          <td className="py-3 px-4 text-stone-600 dark:text-stone-300 max-w-[220px]">
                            {op.counterparty || '—'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-num text-stone-700 dark:text-stone-200 whitespace-nowrap">
                            {op.totalValue ? BRL.format(op.totalValue) : '—'}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onEditOperation(op)}
                                className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
                                aria-label={`Editar ${op.title}`}
                              >
                                <Edit3 className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteOpTarget(op)}
                                className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                                aria-label={`Excluir ${op.title}`}
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                {scope === 'tratos' && (
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-stone-200 dark:border-stone-800 text-xs font-semibold text-stone-500 dark:text-stone-400 bg-stone-50/70 dark:bg-stone-900/40">
                        <th className="py-3 px-4">Data</th>
                        <th className="py-3 px-4">Serviço realizado</th>
                        <th className="py-3 px-4">Tempo</th>
                        <th className="py-3 px-4">Cultura e talhão</th>
                        <th className="py-3 px-4">Quantidade</th>
                        <th className="py-3 px-4">Responsável</th>
                        <th className="py-3 px-4">Tamanho área / canteiro</th>
                        <th className="py-3 px-4 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-stone-800/80 text-sm">
                      {filteredOperations.map((op) => (
                        <tr
                          key={op.id}
                          className="hover:bg-stone-50 dark:hover:bg-stone-900/50 transition-colors"
                        >
                          <td className="py-3 px-4 font-mono-num text-xs text-stone-600 dark:text-stone-300 whitespace-nowrap">
                            {formatDateBR(op.date)}
                          </td>
                          <td className="py-3 px-4 font-semibold text-stone-900 dark:text-stone-100 max-w-[260px]">
                            {op.title}
                          </td>
                          <td className="py-3 px-4 text-stone-600 dark:text-stone-300 whitespace-nowrap">
                            {op.tempo || '—'}
                          </td>
                          <td className="py-3 px-4 text-stone-700 dark:text-stone-300 max-w-[240px]">
                            {op.cropPlot || op.sector || '—'}
                          </td>
                          <td className="py-3 px-4 text-stone-600 dark:text-stone-300 whitespace-nowrap">
                            {op.quantityText || (op.quantity > 0 ? `${op.quantity} ${op.unit}` : '—')}
                          </td>
                          <td className="py-3 px-4 text-stone-600 dark:text-stone-300 whitespace-nowrap">
                            {op.responsible || '—'}
                          </td>
                          <td className="py-3 px-4 text-stone-600 dark:text-stone-300">
                            {op.canteiro || '—'}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onEditOperation(op)}
                                className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
                                aria-label={`Editar ${op.title}`}
                              >
                                <Edit3 className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteOpTarget(op)}
                                className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                                aria-label={`Excluir ${op.title}`}
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                {scope === 'aplicacoes' && (
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-stone-200 dark:border-stone-800 text-xs font-semibold text-stone-500 dark:text-stone-400 bg-stone-50/70 dark:bg-stone-900/40">
                        <th className="py-3 px-4">Data</th>
                        <th className="py-3 px-4">Insumo</th>
                        <th className="py-3 px-4">Quantidade</th>
                        <th className="py-3 px-4">Cultura</th>
                        <th className="py-3 px-4">Finalidade</th>
                        <th className="py-3 px-4">Tempo</th>
                        <th className="py-3 px-4">Responsável</th>
                        <th className="py-3 px-4 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-stone-800/80 text-sm">
                      {filteredOperations.map((op) => (
                        <tr
                          key={op.id}
                          className="hover:bg-stone-50 dark:hover:bg-stone-900/50 transition-colors"
                        >
                          <td className="py-3 px-4 font-mono-num text-xs text-stone-600 dark:text-stone-300 whitespace-nowrap">
                            {formatDateBR(op.date)}
                          </td>
                          <td className="py-3 px-4 font-semibold text-stone-900 dark:text-stone-100">
                            {op.title}
                          </td>
                          <td className="py-3 px-4 text-stone-700 dark:text-stone-300 whitespace-nowrap">
                            {op.quantityText || (op.quantity > 0 ? `${op.quantity} ${op.unit}` : '—')}
                          </td>
                          <td className="py-3 px-4 text-stone-700 dark:text-stone-300 max-w-[240px]">
                            {op.cropPlot || op.canteiro || '—'}
                          </td>
                          <td className="py-3 px-4 text-stone-600 dark:text-stone-300">
                            {op.category || '—'}
                          </td>
                          <td className="py-3 px-4 text-stone-600 dark:text-stone-300 whitespace-nowrap">
                            {op.tempo || '—'}
                          </td>
                          <td className="py-3 px-4 text-stone-600 dark:text-stone-300 whitespace-nowrap">
                            {op.responsible || '—'}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onEditOperation(op)}
                                className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
                                aria-label={`Editar ${op.title}`}
                              >
                                <Edit3 className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteOpTarget(op)}
                                className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                                aria-label={`Excluir ${op.title}`}
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                {scope === 'colheitas' && (
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-stone-200 dark:border-stone-800 text-xs font-semibold text-stone-500 dark:text-stone-400 bg-stone-50/70 dark:bg-stone-900/40">
                        <th className="py-3 px-4">Data</th>
                        <th className="py-3 px-4">Cultura e talhão</th>
                        <th className="py-3 px-4 text-right">Qtd.</th>
                        <th className="py-3 px-4">Unidade</th>
                        <th className="py-3 px-4">Destino</th>
                        <th className="py-3 px-4 text-right">Preço produto</th>
                        <th className="py-3 px-4 text-right">Total</th>
                        <th className="py-3 px-4 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-stone-800/80 text-sm">
                      {filteredOperations.map((op) => (
                        <tr
                          key={op.id}
                          className="hover:bg-stone-50 dark:hover:bg-stone-900/50 transition-colors"
                        >
                          <td className="py-3 px-4 font-mono-num text-xs text-stone-600 dark:text-stone-300 whitespace-nowrap">
                            {formatDateBR(op.date)}
                          </td>
                          <td className="py-3 px-4 font-semibold text-stone-900 dark:text-stone-100">
                            {op.cropPlot || op.title}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-num text-stone-700 dark:text-stone-300 whitespace-nowrap">
                            {op.quantity}
                          </td>
                          <td className="py-3 px-4 text-stone-600 dark:text-stone-300 whitespace-nowrap">
                            {op.unit || '—'}
                          </td>
                          <td className="py-3 px-4 text-stone-700 dark:text-stone-300">
                            {op.counterparty || op.category || '—'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-num text-stone-600 dark:text-stone-300 whitespace-nowrap">
                            {op.unitPrice ? BRL.format(op.unitPrice) : '—'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-num font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                            {op.totalValue ? BRL.format(op.totalValue) : '—'}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onEditOperation(op)}
                                className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
                                aria-label={`Editar ${op.title}`}
                              >
                                <Edit3 className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteOpTarget(op)}
                                className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                                aria-label={`Excluir ${op.title}`}
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>
        )
      ) : scope === 'tudo' ? (
        unifiedTimeline.length === 0 ? (
          <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] p-8 text-center space-y-4">
            <p className="text-sm font-medium text-stone-600 dark:text-stone-400">
              Nenhum registro encontrado ainda. Comece lançando um plantio, compra, trato, aplicação ou colheita.
            </p>
            <div className="flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                onClick={() => onNewRecord('plantio')}
                className="min-h-[44px] px-5 rounded-xl bg-emerald-700 text-xs font-semibold text-white inline-flex items-center gap-2"
              >
                <Plus className="h-4 w-4" />
                Novo Registro
              </button>
              <button
                type="button"
                onClick={onImportSpreadsheet}
                className="min-h-[44px] px-5 rounded-xl border border-stone-300 dark:border-stone-700 text-xs font-semibold inline-flex items-center gap-2"
              >
                <Upload className="h-4 w-4" />
                Importar Planilha (.XLSX)
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {unifiedTimeline.map((item) =>
              item.kind === 'op' ? (
                renderOperationCard(item.op)
              ) : (
                <button
                  key={item.entry.id}
                  type="button"
                  onClick={() => onSelectEntry(item.entry)}
                  className="w-full text-left px-4 py-3.5 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] flex items-center gap-3.5 hover:border-emerald-600/60 transition-colors min-h-[72px]"
                >
                  <div className="h-11 w-11 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <Sprout className="h-5 w-5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 text-[10px] font-bold uppercase">
                        Plantio
                      </span>
                      <span className="text-xs font-mono-num text-stone-500">
                        {formatDateBR(item.entry.dataPlantio)}
                      </span>
                    </div>
                    <p className="text-sm font-bold text-stone-900 dark:text-stone-100 mt-1 truncate">
                      {item.entry.cultura}
                    </p>
                    <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                      {item.entry.tipoLocal}
                      {item.entry.setor ? ` · ${item.entry.setor}` : ''}
                      {item.entry.numeroCanteiro ? ` · Nº ${item.entry.numeroCanteiro}` : ''}
                    </p>
                  </div>
                  <ChevronRight className="h-4 w-4 text-stone-400 shrink-0" />
                </button>
              )
            )}
          </div>
        )
      ) : entries.length === 0 ? (
        <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] p-8 sm:p-12 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400">
            <Sprout className="h-7 w-7" />
          </div>
          <h3 className="mt-4 text-lg font-bold text-stone-900 dark:text-stone-100">
            Seu Caderno de Campo no Firebase está pronto
          </h3>
          <p className="mt-2 text-sm text-stone-600 dark:text-stone-400 max-w-md mx-auto">
            Importe sua planilha do Excel (.xlsx) ou crie novos registros de plantios, vendas,
            compras de insumos, estoque e tratos culturais.
          </p>
          <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={onImportSpreadsheet}
              className="w-full sm:w-auto min-h-[46px] px-6 rounded-xl bg-emerald-700 text-sm font-semibold text-white hover:bg-emerald-800 transition-colors inline-flex items-center justify-center gap-2"
            >
              <Upload className="h-4 w-4" />
              Importar Planilha (.XLSX)
            </button>
            <button
              type="button"
              onClick={() => onNewRecord('plantio')}
              className="w-full sm:w-auto min-h-[46px] px-6 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm font-semibold text-stone-800 dark:text-stone-100 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors inline-flex items-center justify-center gap-2"
            >
              <Plus className="h-4 w-4" />
              Novo Registro
            </button>
          </div>
        </div>
      ) : filteredEntries.length === 0 ? (
        <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] p-8 text-center">
          <p className="text-sm font-medium text-stone-700 dark:text-stone-300">
            Nenhum plantio encontrado para os filtros atuais.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setSetorFilter('todos');
              setStatusFilter('todos');
            }}
            className="mt-3 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
          >
            Limpar filtros
          </button>
        </div>
      ) : (
        <>
          {/* Mobile List + Tablet 2-Col Grid */}
          <div className="xl:hidden grid grid-cols-1 md:grid-cols-2 gap-2.5 sm:gap-3">
            {filteredEntries.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectEntry(item)}
                className="w-full text-left px-4 py-3.5 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] flex items-center gap-3.5 hover:border-emerald-600/60 dark:hover:border-emerald-500/50 transition-colors min-h-[72px]"
              >
                {item.fotoUrl ? (
                  <EntryPhotoThumb
                    entryId={item.id}
                    fotoUrl={item.fotoUrl}
                    alt={item.cultura}
                    className="h-12 w-12 rounded-xl object-cover shrink-0 border border-stone-200 dark:border-stone-700"
                  />
                ) : (
                  <div className="h-12 w-12 rounded-xl bg-stone-100 dark:bg-stone-800/80 flex items-center justify-center shrink-0 text-emerald-700 dark:text-emerald-400 font-bold text-xs px-1 text-center truncate">
                    {item.setor ? item.setor.slice(0, 4) : item.cultura.slice(0, 2).toUpperCase()}
                  </div>
                )}

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold text-stone-900 dark:text-stone-100 truncate">
                      {item.cultura}
                    </p>
                    <span className="text-xs font-mono-num text-stone-500 dark:text-stone-400 shrink-0">
                      {formatDateBR(item.dataPlantio)}
                    </span>
                  </div>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 truncate">
                    {item.tipoLocal}
                    {item.setor ? ` · ${item.setor}` : ''}
                    {item.numeroCanteiro ? ` · Nº ${item.numeroCanteiro}` : ''}
                    {item.quantidade ? ` · ${item.quantidade}` : ''}
                  </p>
                  <div className="flex items-center gap-2 mt-1 text-xs text-stone-500 dark:text-stone-400">
                    <span>{STATUS_TEXT[item.status]}</span>
                    {item.responsavel && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{item.responsavel}</span>
                      </>
                    )}
                    {item.hasPendingWrites && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                          <Clock className="h-3 w-3" /> Local
                        </span>
                      </>
                    )}
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 text-stone-400 shrink-0" />
              </button>
            ))}
          </div>

          {/* Desktop High-Density Table */}
          <div className="hidden xl:block rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-stone-200 dark:border-stone-800 text-xs font-semibold text-stone-500 dark:text-stone-400 bg-stone-50/70 dark:bg-stone-900/40">
                    <th className="py-3 px-4">Data</th>
                    <th className="py-3 px-4">Cultura</th>
                    <th className="py-3 px-4">Local / Setor</th>
                    <th className="py-3 px-4">Nº Canteiro</th>
                    <th className="py-3 px-4">Quantidade</th>
                    <th className="py-3 px-4">Procedência</th>
                    <th className="py-3 px-4">Responsável</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Sync</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800/80 text-sm">
                  {filteredEntries.map((item) => (
                    <tr
                      key={item.id}
                      onClick={() => onSelectEntry(item)}
                      className="hover:bg-stone-50 dark:hover:bg-stone-900/50 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 font-mono-num text-xs text-stone-600 dark:text-stone-300 whitespace-nowrap">
                        {formatDateBR(item.dataPlantio)}
                      </td>
                      <td className="py-3 px-4 font-semibold text-stone-900 dark:text-stone-100">
                        <div className="flex items-center gap-2">
                          <span>{item.cultura}</span>
                          {item.fotoUrl && (
                            <Camera className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-stone-600 dark:text-stone-300">
                        {item.tipoLocal}{item.setor ? ` · ${item.setor}` : ''}
                      </td>
                      <td className="py-3 px-4 font-mono-num text-stone-600 dark:text-stone-300">
                        {item.numeroCanteiro || '—'}
                      </td>
                      <td className="py-3 px-4 text-stone-600 dark:text-stone-300">
                        {item.quantidade || '—'}
                      </td>
                      <td className="py-3 px-4 text-stone-500 dark:text-stone-400 max-w-[180px] truncate">
                        {item.procedencia || '—'}
                      </td>
                      <td className="py-3 px-4 text-stone-600 dark:text-stone-300">
                        {item.responsavel || '—'}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-stone-700 dark:text-stone-300 whitespace-nowrap">
                        {STATUS_TEXT[item.status]}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {item.hasPendingWrites ? (
                          <span className="inline-flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400">
                            <Clock className="h-3.5 w-3.5" /> Local
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400">
                            <Check className="h-3.5 w-3.5" /> Nuvem
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      <ConfirmDialog
        open={Boolean(deleteOpTarget)}
        title="Excluir lançamento?"
        description={`O registro "${deleteOpTarget?.title || ''}" (${deleteOpTarget?.date || ''}) será removido permanentemente.`}
        confirmLabel="Excluir"
        destructive
        busy={deletingOp}
        onConfirm={handleConfirmDeleteOp}
        onCancel={() => setDeleteOpTarget(null)}
      />
    </div>
  );
};
