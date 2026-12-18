import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Boxes,
  CalendarCheck2,
  DollarSign,
  Layers,
  Plus,
  ShoppingCart,
  Sprout,
  Wrench,
} from 'lucide-react';
import {
  FarmOperation,
  FieldEntry,
  FieldReminder,
  FieldSector,
  InventoryItem,
} from '../types/caderno';
import { RegistryKind } from './QuickEntrySheet';

interface DashboardViewProps {
  entries: FieldEntry[];
  operations: FarmOperation[];
  inventory: InventoryItem[];
  sectors: FieldSector[];
  reminders: FieldReminder[];
  onNewRecord: (kind?: RegistryKind) => void;
  onSelectEntry: (entry: FieldEntry) => void;
  onOpenReminders: () => void;
  onOpenInventory: () => void;
  onManageSectors: () => void;
}

const BRL = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

export const DashboardView: React.FC<DashboardViewProps> = ({
  entries,
  operations,
  inventory,
  sectors,
  reminders,
  onNewRecord,
  onSelectEntry,
  onOpenReminders,
  onOpenInventory,
  onManageSectors,
}) => {
  const today = new Date().toISOString().slice(0, 10);
  const currentMonth = today.slice(0, 7);

  const stats = useMemo(() => {
    const active = entries.filter((e) => e.status === 'ativo');
    const todayCount = entries.filter((e) => e.dataPlantio === today).length;
    const monthCount = entries.filter((e) => e.dataPlantio.startsWith(currentMonth)).length;
    const pendingReminders = reminders.filter((r) => r.status === 'pendente');
    const distinctCulturas = new Set(active.map((e) => e.cultura.toLowerCase())).size;

    const bySetor = new Map<string, FieldEntry[]>();
    for (const s of sectors) {
      const clean = s.name.trim();
      if (clean && !bySetor.has(clean)) bySetor.set(clean, []);
    }

    for (const item of active) {
      const raw = (item.setor || '').trim();
      const matchedKey = Array.from(bySetor.keys()).find(
        (k) => k.toLowerCase() === raw.toLowerCase()
      );
      const key = matchedKey || raw || 'Sem setor';
      if (!bySetor.has(key)) bySetor.set(key, []);
      bySetor.get(key)!.push(item);
    }

    const cropCounts = new Map<string, number>();
    for (const item of entries) {
      const key = item.cultura.trim();
      cropCounts.set(key, (cropCounts.get(key) || 0) + 1);
    }
    const topCrops = Array.from(cropCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);

    const setorCounts = Array.from(bySetor.entries()).map(([setor, list]) => ({
      setor,
      count: list.length,
      entries: list,
    }));

    let vendasMes = 0;
    let vendasCountMes = 0;
    let comprasMes = 0;
    let comprasCountMes = 0;
    let tratosMes = 0;

    for (const op of operations) {
      if (!op.date.startsWith(currentMonth)) continue;
      if (op.operationType === 'colheita_destino' || op.operationType === 'venda') {
        vendasCountMes += 1;
        vendasMes += op.totalValue || 0;
      } else if (op.operationType === 'compra_insumo') {
        comprasCountMes += 1;
        comprasMes += op.totalValue || 0;
      } else if (op.operationType === 'trato' || op.operationType === 'aplicacao_insumo') {
        tratosMes += 1;
      }
    }

    const lowStockCount = inventory.filter(
      (i) => i.minQuantity && i.quantity <= i.minQuantity
    ).length;

    return {
      activeCount: active.length,
      todayCount,
      monthCount,
      distinctCulturas,
      pendingReminders,
      topCrops,
      setorCounts,
      bySetor,
      vendasMes,
      vendasCountMes,
      comprasMes,
      comprasCountMes,
      tratosMes,
      lowStockCount,
    };
  }, [entries, operations, inventory, sectors, reminders, today, currentMonth]);

  const [selectedSetor, setSelectedSetor] = useState<string>('');

  useEffect(() => {
    if (stats.setorCounts.length === 0) {
      setSelectedSetor('');
      return;
    }
    if (!selectedSetor || !stats.bySetor.has(selectedSetor)) {
      setSelectedSetor(stats.setorCounts[0].setor);
    }
  }, [stats.setorCounts, stats.bySetor, selectedSetor]);

  const activeSetorEntries = selectedSetor ? stats.bySetor.get(selectedSetor) || [] : [];
  const maxCropCount = stats.topCrops[0]?.[1] || 1;
  const maxSetorCount = Math.max(1, ...stats.setorCounts.map((s) => s.count));

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* KPIs Produção */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs font-medium text-stone-500 dark:text-stone-400">
            <span>Plantios Hoje</span>
            <CalendarCheck2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
          </div>
          <p className="mt-2 text-2xl sm:text-3xl font-bold font-mono-num text-stone-900 dark:text-stone-100">
            {stats.todayCount}
          </p>
          <p className="mt-1 text-xs text-stone-500 dark:text-stone-400 font-mono-num">
            {stats.monthCount} neste mês
          </p>
        </div>

        <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs font-medium text-stone-500 dark:text-stone-400">
            <span>Em Cultivo</span>
            <Sprout className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
          </div>
          <p className="mt-2 text-2xl sm:text-3xl font-bold font-mono-num text-stone-900 dark:text-stone-100">
            {stats.activeCount}
          </p>
          <p className="mt-1 text-xs text-stone-500 dark:text-stone-400 font-mono-num">
            {stats.distinctCulturas} culturas ativas
          </p>
        </div>

        <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs font-medium text-stone-500 dark:text-stone-400">
            <span>Total Histórico</span>
            <Layers className="h-4 w-4 text-stone-500" />
          </div>
          <p className="mt-2 text-2xl sm:text-3xl font-bold font-mono-num text-stone-900 dark:text-stone-100">
            {entries.length}
          </p>
          <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
            Plantios no caderno
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenReminders}
          className="text-left rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] p-4 sm:p-5 hover:border-emerald-600 transition-colors"
        >
          <div className="flex items-center justify-between text-xs font-medium text-stone-500 dark:text-stone-400">
            <span>Lembretes</span>
            <Bell className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          </div>
          <p className="mt-2 text-2xl sm:text-3xl font-bold font-mono-num text-stone-900 dark:text-stone-100">
            {stats.pendingReminders.length}
          </p>
          <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
            {stats.pendingReminders.filter((r) => r.dueDate <= today).length} vencendo hoje
          </p>
        </button>
      </div>

      {/* KPIs Gestão Comercial, Tratos e Estoque */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs font-medium text-stone-500 dark:text-stone-400">
            <span>Colheitas / Vendas</span>
            <DollarSign className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
          </div>
          <p className="mt-2 text-xl sm:text-2xl font-bold font-mono-num text-emerald-700 dark:text-emerald-400 truncate">
            {BRL.format(stats.vendasMes)}
          </p>
          <p className="mt-1 text-xs text-stone-500 dark:text-stone-400 font-mono-num">
            {stats.vendasCountMes} registro(s) no mês
          </p>
        </div>

        <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs font-medium text-stone-500 dark:text-stone-400">
            <span>Compras Insumos</span>
            <ShoppingCart className="h-4 w-4 text-sky-600 dark:text-sky-400" />
          </div>
          <p className="mt-2 text-xl sm:text-2xl font-bold font-mono-num text-stone-900 dark:text-stone-100 truncate">
            {BRL.format(stats.comprasMes)}
          </p>
          <p className="mt-1 text-xs text-stone-500 dark:text-stone-400 font-mono-num">
            {stats.comprasCountMes} compra(s) no mês
          </p>
        </div>

        <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs font-medium text-stone-500 dark:text-stone-400">
            <span>Tratos &amp; Aplicações</span>
            <Wrench className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          </div>
          <p className="mt-2 text-2xl sm:text-3xl font-bold font-mono-num text-stone-900 dark:text-stone-100">
            {stats.tratosMes}
          </p>
          <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
            Manejos e aplicações no mês
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenInventory}
          className="text-left rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] p-4 sm:p-5 hover:border-emerald-600 transition-colors"
        >
          <div className="flex items-center justify-between text-xs font-medium text-stone-500 dark:text-stone-400">
            <span>Estoque de Insumos</span>
            <Boxes className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
          </div>
          <p className="mt-2 text-2xl sm:text-3xl font-bold font-mono-num text-stone-900 dark:text-stone-100">
            {inventory.length}
          </p>
          <p
            className={`mt-1 text-xs ${
              stats.lowStockCount > 0
                ? 'text-amber-600 dark:text-amber-400 font-semibold'
                : 'text-stone-500 dark:text-stone-400'
            }`}
          >
            {stats.lowStockCount > 0
              ? `${stats.lowStockCount} com estoque baixo`
              : 'Abrir controle de estoque'}
          </p>
        </button>
      </div>

      {/* Mapa Interativo de Setores + Top Culturas */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] p-5">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                Mapa de Setores e Canteiros Ativos
              </h3>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Toque em um setor criado por você para inspecionar os canteiros
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNewRecord('plantio')}
              className="min-h-[40px] px-3.5 rounded-xl bg-emerald-700 text-xs font-semibold text-white hover:bg-emerald-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Novo Registro
            </button>
          </div>

          {stats.setorCounts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-200 dark:border-stone-800 p-6 text-center space-y-3">
              <p className="text-sm text-stone-500 dark:text-stone-400">
                Nenhum setor cadastrado ainda. Crie seus setores do zero para acompanhar cada área.
              </p>
              <button
                type="button"
                onClick={onManageSectors}
                className="min-h-[40px] px-4 rounded-xl bg-emerald-700 text-xs font-semibold text-white inline-flex items-center gap-1.5"
              >
                <Plus className="h-3.5 w-3.5" />
                Criar Primeiro Setor
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-5">
                {stats.setorCounts.slice(0, 8).map((item) => {
                  const selected = selectedSetor === item.setor;
                  const pct = Math.round((item.count / maxSetorCount) * 100);
                  return (
                    <button
                      key={item.setor}
                      type="button"
                      onClick={() => setSelectedSetor(item.setor)}
                      className={`p-3 rounded-xl border text-left transition-colors ${
                        selected
                          ? 'border-emerald-700 bg-emerald-50/70 dark:bg-emerald-950/30'
                          : 'border-stone-200 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-900/40 hover:border-stone-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold text-stone-800 dark:text-stone-200 truncate">
                          {item.setor}
                        </span>
                        <span className="text-xs font-mono-num font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                          {item.count}
                        </span>
                      </div>
                      <div className="mt-2 h-1.5 w-full rounded-full bg-stone-200 dark:bg-stone-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-emerald-700 dark:bg-emerald-500"
                          style={{ width: `${Math.max(item.count > 0 ? 12 : 0, pct)}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="border-t border-stone-200 dark:border-stone-800 pt-4">
                <p className="text-xs font-semibold text-stone-500 dark:text-stone-400 mb-3">
                  Canteiros ativos em {selectedSetor}
                </p>
                {activeSetorEntries.length === 0 ? (
                  <p className="text-sm text-stone-500 dark:text-stone-400 py-4">
                    Nenhum plantio em cultivo registrado em {selectedSetor}.
                  </p>
                ) : (
                  <div className="divide-y divide-stone-100 dark:divide-stone-800">
                    {activeSetorEntries.slice(0, 6).map((entry) => (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => onSelectEntry(entry)}
                        className="w-full py-2.5 flex items-center justify-between text-left hover:bg-stone-50 dark:hover:bg-stone-900/40 px-2 rounded-lg transition-colors"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                            {entry.cultura}
                          </p>
                          <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                            {entry.tipoLocal}{' '}
                            {entry.numeroCanteiro ? `Nº ${entry.numeroCanteiro}` : ''} ·{' '}
                            {entry.quantidade || 'Quantidade livre'}
                          </p>
                        </div>
                        <span className="text-xs font-mono-num text-stone-500 dark:text-stone-400 shrink-0 ml-3">
                          {entry.dataPlantio}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Culturas Mais Plantadas */}
        <div className="lg:col-span-5 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
              Principais Culturas
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-400 mb-4">
              Distribuição dos plantios registrados
            </p>

            {stats.topCrops.length === 0 ? (
              <div className="py-10 text-center text-sm text-stone-500 dark:text-stone-400">
                Os gráficos serão preenchidos conforme você registrar os plantios.
              </div>
            ) : (
              <div className="space-y-3.5">
                {stats.topCrops.map(([crop, count]) => {
                  const widthPct = Math.round((count / maxCropCount) * 100);
                  return (
                    <div key={crop} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-stone-800 dark:text-stone-200 truncate">
                          {crop}
                        </span>
                        <span className="font-mono-num text-stone-500 dark:text-stone-400">
                          {count} reg.
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-emerald-700 dark:bg-emerald-500"
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="mt-6 pt-4 border-t border-stone-200 dark:border-stone-800">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-stone-600 dark:text-stone-300">
                Próximas Tarefas / Colheitas
              </span>
              <button
                type="button"
                onClick={onOpenReminders}
                className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
              >
                Ver todos
              </button>
            </div>
            {stats.pendingReminders.length === 0 ? (
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Nenhum lembrete pendente no momento.
              </p>
            ) : (
              <div className="space-y-2">
                {stats.pendingReminders.slice(0, 3).map((rem) => (
                  <div
                    key={rem.id}
                    className="flex items-center justify-between gap-2 text-xs py-1.5"
                  >
                    <span className="font-medium text-stone-800 dark:text-stone-200 truncate">
                      {rem.titulo}
                    </span>
                    <span
                      className={`font-mono-num shrink-0 ${
                        rem.dueDate <= today
                          ? 'text-amber-600 dark:text-amber-400 font-semibold'
                          : 'text-stone-500 dark:text-stone-400'
                      }`}
                    >
                      {rem.dueDate}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
