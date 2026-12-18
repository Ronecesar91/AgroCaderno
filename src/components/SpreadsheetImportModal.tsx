import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react';
import {
  batchImportFarmOperations,
  batchImportFieldEntries,
  CreateEntryInput,
  CreateOperationInput,
  ensureFieldSectorsExist,
} from '../lib/firestoreService';
import {
  ParsedSheetTab,
  parseMatrixForTarget,
  parseWorkbookFile,
  SHEET_TARGET_LABELS,
  SheetImportTarget,
} from '../lib/spreadsheetParser';
import { EntryStatus, FarmOperation, FieldEntry, FieldSector } from '../types/caderno';

interface SpreadsheetImportModalProps {
  open: boolean;
  userId: string;
  existingEntries: FieldEntry[];
  existingOperations: FarmOperation[];
  existingSectors: FieldSector[];
  onClose: () => void;
  onImported: (message: string) => void;
}

type StatusMode = 'auto' | 'ativo' | 'colhido';

interface TabConfigState {
  tab: ParsedSheetTab;
  target: SheetImportTarget;
  enabled: boolean;
}

const BRL = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

function makeEntryKey(item: {
  dataPlantio: string;
  cultura: string;
  setor?: string;
  numeroCanteiro?: string;
}): string {
  return [
    (item.dataPlantio || '').trim().toLowerCase(),
    (item.cultura || '').trim().toLowerCase(),
    (item.setor || '').trim().toLowerCase(),
    (item.numeroCanteiro || '').trim().toLowerCase(),
  ].join('|');
}

function makeOpKey(item: {
  operationType: string;
  date: string;
  title: string;
  cropPlot?: string;
  quantityText?: string;
  counterparty?: string;
}): string {
  return [
    (item.operationType || '').trim().toLowerCase(),
    (item.date || '').trim().toLowerCase(),
    (item.title || '').trim().toLowerCase(),
    (item.cropPlot || '').trim().toLowerCase(),
    (item.quantityText || '').trim().toLowerCase(),
    (item.counterparty || '').trim().toLowerCase(),
  ].join('|');
}

export const SpreadsheetImportModal: React.FC<SpreadsheetImportModalProps> = ({
  open,
  userId,
  existingEntries,
  existingOperations,
  existingSectors,
  onClose,
  onImported,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [tabConfigs, setTabConfigs] = useState<TabConfigState[]>([]);
  const [previewSheetIdx, setPreviewSheetIdx] = useState<number>(0);
  const [statusMode, setStatusMode] = useState<StatusMode>('auto');
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [parseError, setParseError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; label: string } | null>(
    null
  );

  const existingEntryKeys = useMemo(() => {
    const set = new Set<string>();
    for (const e of existingEntries) {
      set.add(makeEntryKey(e));
    }
    return set;
  }, [existingEntries]);

  const existingOpKeys = useMemo(() => {
    const set = new Set<string>();
    for (const op of existingOperations) {
      set.add(makeOpKey(op));
    }
    return set;
  }, [existingOperations]);

  const preparedByTab = useMemo(() => {
    const cutoffDate = new Date(Date.now() - 45 * 86400000).toISOString().slice(0, 10);

    return tabConfigs.map((cfg) => {
      const { tab, target, enabled } = cfg;
      let duplicateCount = 0;

      if (target === 'plantio') {
        const toImportEntries: CreateEntryInput[] = [];
        for (const row of tab.entries) {
          if (skipDuplicates && existingEntryKeys.has(makeEntryKey(row))) {
            duplicateCount++;
            continue;
          }
          let resolvedStatus: EntryStatus;
          if (row.status) {
            resolvedStatus = row.status;
          } else if (statusMode === 'ativo') {
            resolvedStatus = 'ativo';
          } else if (statusMode === 'colhido') {
            resolvedStatus = 'colhido';
          } else {
            resolvedStatus = row.dataPlantio >= cutoffDate ? 'ativo' : 'colhido';
          }
          toImportEntries.push({ ...row, status: resolvedStatus });
        }
        return {
          sheetName: tab.sheetName,
          target,
          enabled,
          rawCount: tab.rowCount,
          duplicateCount,
          entries: toImportEntries,
          operations: [] as CreateOperationInput[],
        };
      }

      const toImportOps: CreateOperationInput[] = [];
      for (const row of tab.operations) {
        if (skipDuplicates && existingOpKeys.has(makeOpKey(row))) {
          duplicateCount++;
          continue;
        }
        toImportOps.push(row);
      }
      return {
        sheetName: tab.sheetName,
        target,
        enabled,
        rawCount: tab.rowCount,
        duplicateCount,
        entries: [] as CreateEntryInput[],
        operations: toImportOps,
      };
    });
  }, [tabConfigs, skipDuplicates, existingEntryKeys, existingOpKeys, statusMode]);

  const totals = useMemo(() => {
    let totalToImport = 0;
    let totalDuplicates = 0;
    let enabledTabsWithRows = 0;
    const allEntries: CreateEntryInput[] = [];
    const allOps: CreateOperationInput[] = [];

    for (const item of preparedByTab) {
      totalDuplicates += item.duplicateCount;
      if (!item.enabled) continue;
      const count = item.entries.length + item.operations.length;
      totalToImport += count;
      if (count > 0) enabledTabsWithRows += 1;
      allEntries.push(...item.entries);
      allOps.push(...item.operations);
    }

    return { totalToImport, totalDuplicates, enabledTabsWithRows, allEntries, allOps };
  }, [preparedByTab]);

  if (!open) return null;

  const resetState = () => {
    setFileName(null);
    setTabConfigs([]);
    setPreviewSheetIdx(0);
    setParseError(null);
    setProgress(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleClose = () => {
    if (importing) return;
    resetState();
    onClose();
  };

  const handleFilePicked = async (file: File | undefined) => {
    if (!file) return;
    setParseError(null);

    try {
      const workbookResult = await parseWorkbookFile(file);
      setFileName(file.name);

      if (workbookResult.tabs.length === 0 || workbookResult.totalRows === 0) {
        setTabConfigs([]);
        setParseError('Nenhum registro válido foi encontrado nas abas deste arquivo.');
        return;
      }

      const configs: TabConfigState[] = workbookResult.tabs.map((tab) => ({
        tab,
        target: tab.detectedTarget,
        enabled: tab.rowCount > 0,
      }));
      setTabConfigs(configs);
      const firstNonEmpty = configs.findIndex((c) => c.tab.rowCount > 0);
      setPreviewSheetIdx(firstNonEmpty >= 0 ? firstNonEmpty : 0);
    } catch {
      setTabConfigs([]);
      setParseError(
        'Não foi possível ler este arquivo. Verifique se é uma planilha .xlsx, .xls ou .csv válida.'
      );
    }
  };

  const handleTargetChange = (idx: number, nextTarget: SheetImportTarget) => {
    setTabConfigs((prev) =>
      prev.map((cfg, i) => {
        if (i !== idx) return cfg;
        const reparsed = parseMatrixForTarget(cfg.tab.sheetName, cfg.tab.matrix, nextTarget);
        return {
          tab: reparsed,
          target: nextTarget,
          enabled: reparsed.rowCount > 0 ? cfg.enabled : false,
        };
      })
    );
  };

  const handleToggleTab = (idx: number) => {
    setTabConfigs((prev) =>
      prev.map((cfg, i) => (i === idx ? { ...cfg, enabled: !cfg.enabled } : cfg))
    );
  };

  const handleImport = async () => {
    if (totals.totalToImport === 0) return;
    setImporting(true);
    setParseError(null);
    const totalCount = totals.totalToImport;
    let accumulated = 0;

    try {
      if (totals.allEntries.length > 0) {
        setProgress({ done: 0, total: totalCount, label: '1 - Controle de Plantio' });
        const sectorsFromEntries = totals.allEntries.map((e) => e.setor).filter(Boolean);
        await ensureFieldSectorsExist(userId, sectorsFromEntries, existingSectors);

        const importedEntries = await batchImportFieldEntries(
          userId,
          totals.allEntries,
          (done) => {
            setProgress({
              done: accumulated + done,
              total: totalCount,
              label: '1 - Controle de Plantio',
            });
          }
        );
        accumulated += importedEntries;
      }

      if (totals.allOps.length > 0) {
        setProgress({
          done: accumulated,
          total: totalCount,
          label: 'Compras, Tratos, Aplicações e Colheitas',
        });
        const importedOps = await batchImportFarmOperations(userId, totals.allOps, (done) => {
          setProgress({
            done: accumulated + done,
            total: totalCount,
            label: 'Compras, Tratos, Aplicações e Colheitas',
          });
        });
        accumulated += importedOps;
      }

      const summaryParts: string[] = [];
      for (const item of preparedByTab) {
        if (!item.enabled) continue;
        const c = item.entries.length + item.operations.length;
        if (c > 0) {
          summaryParts.push(`${c} em ${SHEET_TARGET_LABELS[item.target]}`);
        }
      }

      resetState();
      onImported(
        summaryParts.length > 0
          ? `Importação concluída: ${summaryParts.join(' · ')}`
          : `${accumulated} registros importados!`
      );
      onClose();
    } catch (err) {
      setParseError(
        err instanceof Error
          ? err.message
          : 'Erro ao gravar os registros no Firebase. Verifique sua conexão e permissões.'
      );
    } finally {
      setImporting(false);
    }
  };

  const activePreview = preparedByTab[previewSheetIdx] || null;
  const activeTabRaw = tabConfigs[previewSheetIdx]?.tab || null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-sheet-title"
    >
      <div className="w-full sm:max-w-3xl max-h-[93dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#141b17] border border-stone-200 dark:border-stone-800 shadow-2xl overflow-hidden">
        <div className="sm:hidden pt-3 pb-1 flex justify-center">
          <span className="w-10 h-1.5 rounded-full bg-stone-300 dark:bg-stone-700" />
        </div>

        <div className="px-5 py-3.5 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 shrink-0">
              <FileSpreadsheet className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 id="import-sheet-title" className="text-base sm:text-lg font-bold truncate">
                Importação Inteligente por Abas (.XLSX)
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                Identifica cada aba da planilha e grava os dados no módulo correto
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={importing}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
            aria-label="Fechar importação"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.xlsm,.ods,.csv,.tsv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv,text/plain"
            onChange={(e) => void handleFilePicked(e.target.files?.[0])}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={importing}
            className="w-full rounded-2xl border-2 border-dashed border-stone-300 dark:border-stone-700 hover:border-emerald-600 dark:hover:border-emerald-500 bg-stone-50/70 dark:bg-stone-900/40 p-5 text-center transition-colors"
          >
            <Upload className="h-6 w-6 mx-auto text-emerald-700 dark:text-emerald-400 mb-1.5" />
            <p className="text-sm font-bold text-stone-900 dark:text-stone-100">
              {fileName
                ? `Planilha carregada: ${fileName}`
                : 'Selecionar planilha Excel (.XLSX) com todas as abas'}
            </p>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
              Lê automaticamente Plantios, Compra de Insumos, Tratos Culturais, Aplicação de Insumos e Colheita / Destino
            </p>
          </button>

          {parseError && (
            <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 p-3.5 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{parseError}</span>
            </div>
          )}

          {tabConfigs.length > 0 && (
            <>
              {/* Mapeamento de cada aba da planilha */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                    Abas Encontradas &amp; Destino no Banco
                  </h3>
                  <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 font-mono-num">
                    {totals.totalToImport} novo(s) registro(s)
                  </span>
                </div>

                <div className="space-y-2">
                  {preparedByTab.map((item, idx) => {
                    const countToImport = item.entries.length + item.operations.length;
                    return (
                      <div
                        key={item.sheetName + idx}
                        className={`p-3 rounded-xl border transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                          item.enabled
                            ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20'
                            : 'border-stone-200 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-900/30 opacity-70'
                        }`}
                      >
                        <label className="flex items-center gap-2.5 cursor-pointer min-w-0">
                          <input
                            type="checkbox"
                            checked={item.enabled}
                            onChange={() => handleToggleTab(idx)}
                            disabled={importing}
                            className="h-4 w-4 rounded accent-emerald-700 shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-stone-900 dark:text-stone-100 truncate">
                              {item.sheetName}
                            </p>
                            <p className="text-[11px] text-stone-500 dark:text-stone-400 font-mono-num">
                              {countToImport} p/ importar
                              {item.duplicateCount > 0 ? ` · ${item.duplicateCount} já existentes` : ''}
                              {item.rawCount === 0 ? ' · Aba vazia' : ''}
                            </p>
                          </div>
                        </label>

                        <div className="flex items-center gap-2 shrink-0">
                          <ArrowRight className="h-3.5 w-3.5 text-stone-400 hidden sm:block" />
                          <select
                            value={item.target}
                            disabled={importing}
                            onChange={(e) =>
                              handleTargetChange(idx, e.target.value as SheetImportTarget)
                            }
                            className="min-h-[36px] rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-2.5 text-xs font-semibold text-stone-800 dark:text-stone-100"
                          >
                            {(Object.keys(SHEET_TARGET_LABELS) as SheetImportTarget[]).map((k) => (
                              <option key={k} value={k}>
                                {SHEET_TARGET_LABELS[k]}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => setPreviewSheetIdx(idx)}
                            className={`min-h-[36px] px-2.5 rounded-lg text-xs font-semibold border ${
                              previewSheetIdx === idx
                                ? 'bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 border-stone-900 dark:border-stone-100'
                                : 'bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-200 border-stone-200 dark:border-stone-700'
                            }`}
                          >
                            Prévia
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Opções de importação */}
              <div className="space-y-3 p-4 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-900/30">
                {preparedByTab.some((t) => t.enabled && t.target === 'plantio' && t.entries.length > 0) && (
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5">
                      Status inicial dos plantios importados (Aba 1)
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {(
                        [
                          ['auto', 'Automático (45d ativos)'],
                          ['ativo', 'Todos Em Cultivo'],
                          ['colhido', 'Todos Colhidos'],
                        ] as const
                      ).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setStatusMode(key)}
                          className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold border transition-colors ${
                            statusMode === key
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <label className="flex items-center gap-2.5 text-xs text-stone-700 dark:text-stone-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={skipDuplicates}
                    onChange={(e) => setSkipDuplicates(e.target.checked)}
                    className="h-4 w-4 rounded accent-emerald-700"
                  />
                  <span>
                    Ignorar registros já existentes no banco
                    {totals.totalDuplicates > 0
                      ? ` (${totals.totalDuplicates} duplicado(s) detectados)`
                      : ''}
                  </span>
                </label>
              </div>

              {/* Prévia da aba selecionada */}
              {activePreview && activeTabRaw && (
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-xs font-semibold text-stone-500 dark:text-stone-400">
                      Prévia: <strong className="text-stone-800 dark:text-stone-200">{activePreview.sheetName}</strong> → {SHEET_TARGET_LABELS[activePreview.target]}
                    </p>
                    {activeTabRaw.minDate && (
                      <span className="text-[11px] font-mono-num text-stone-500">
                        {activeTabRaw.minDate} → {activeTabRaw.maxDate}
                      </span>
                    )}
                  </div>

                  <div className="overflow-x-auto border border-stone-200 dark:border-stone-800 rounded-xl">
                    {activePreview.target === 'plantio' ? (
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/50 text-stone-500">
                            <th className="py-2 px-2.5">Data</th>
                            <th className="py-2 px-2.5">Cultura</th>
                            <th className="py-2 px-2.5">Local / Setor</th>
                            <th className="py-2 px-2.5">Nº Canteiro</th>
                            <th className="py-2 px-2.5">Qtd.</th>
                            <th className="py-2 px-2.5">Procedência</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                          {activePreview.entries.slice(0, 6).map((row, idx) => (
                            <tr key={idx}>
                              <td className="py-2 px-2.5 font-mono-num whitespace-nowrap">{row.dataPlantio}</td>
                              <td className="py-2 px-2.5 font-semibold">{row.cultura}</td>
                              <td className="py-2 px-2.5 text-stone-600 dark:text-stone-300">
                                {row.tipoLocal}{row.setor ? ` · ${row.setor}` : ''}
                              </td>
                              <td className="py-2 px-2.5 font-mono-num">{row.numeroCanteiro || '—'}</td>
                              <td className="py-2 px-2.5">{row.quantidade || '—'}</td>
                              <td className="py-2 px-2.5 truncate max-w-[140px]">{row.procedencia || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : activePreview.target === 'compra_insumo' ? (
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/50 text-stone-500">
                            <th className="py-2 px-2.5">Data</th>
                            <th className="py-2 px-2.5">Insumo</th>
                            <th className="py-2 px-2.5">Quantidade</th>
                            <th className="py-2 px-2.5">Finalidade</th>
                            <th className="py-2 px-2.5">Procedência</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                          {activePreview.operations.slice(0, 6).map((row, idx) => (
                            <tr key={idx}>
                              <td className="py-2 px-2.5 font-mono-num whitespace-nowrap">{row.date}</td>
                              <td className="py-2 px-2.5 font-semibold">{row.title}</td>
                              <td className="py-2 px-2.5">{row.quantityText || `${row.quantity} ${row.unit}`}</td>
                              <td className="py-2 px-2.5 truncate max-w-[180px]">{row.category || '—'}</td>
                              <td className="py-2 px-2.5 truncate max-w-[160px]">{row.counterparty || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : activePreview.target === 'trato' ? (
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/50 text-stone-500">
                            <th className="py-2 px-2.5">Data</th>
                            <th className="py-2 px-2.5">Serviço Realizado</th>
                            <th className="py-2 px-2.5">Tempo</th>
                            <th className="py-2 px-2.5">Cultura e Talhão</th>
                            <th className="py-2 px-2.5">Área / Canteiro</th>
                            <th className="py-2 px-2.5">Responsável</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                          {activePreview.operations.slice(0, 6).map((row, idx) => (
                            <tr key={idx}>
                              <td className="py-2 px-2.5 font-mono-num whitespace-nowrap">{row.date}</td>
                              <td className="py-2 px-2.5 font-semibold">{row.title}</td>
                              <td className="py-2 px-2.5">{row.tempo || '—'}</td>
                              <td className="py-2 px-2.5">{row.cropPlot || '—'}</td>
                              <td className="py-2 px-2.5">{row.canteiro || '—'}</td>
                              <td className="py-2 px-2.5">{row.responsible || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : activePreview.target === 'aplicacao_insumo' ? (
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/50 text-stone-500">
                            <th className="py-2 px-2.5">Data</th>
                            <th className="py-2 px-2.5">Insumo</th>
                            <th className="py-2 px-2.5">Quantidade</th>
                            <th className="py-2 px-2.5">Cultura</th>
                            <th className="py-2 px-2.5">Finalidade</th>
                            <th className="py-2 px-2.5">Tempo</th>
                            <th className="py-2 px-2.5">Resp.</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                          {activePreview.operations.slice(0, 6).map((row, idx) => (
                            <tr key={idx}>
                              <td className="py-2 px-2.5 font-mono-num whitespace-nowrap">{row.date}</td>
                              <td className="py-2 px-2.5 font-semibold">{row.title}</td>
                              <td className="py-2 px-2.5">{row.quantityText || `${row.quantity} ${row.unit}`}</td>
                              <td className="py-2 px-2.5">{row.cropPlot || '—'}</td>
                              <td className="py-2 px-2.5">{row.category || '—'}</td>
                              <td className="py-2 px-2.5">{row.tempo || '—'}</td>
                              <td className="py-2 px-2.5">{row.responsible || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : (
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/50 text-stone-500">
                            <th className="py-2 px-2.5">Data</th>
                            <th className="py-2 px-2.5">Cultura e Talhão</th>
                            <th className="py-2 px-2.5">Qtd.</th>
                            <th className="py-2 px-2.5">Destino</th>
                            <th className="py-2 px-2.5">Preço Unit.</th>
                            <th className="py-2 px-2.5">Total</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                          {activePreview.operations.slice(0, 6).map((row, idx) => (
                            <tr key={idx}>
                              <td className="py-2 px-2.5 font-mono-num whitespace-nowrap">{row.date}</td>
                              <td className="py-2 px-2.5 font-semibold">{row.title}</td>
                              <td className="py-2 px-2.5 font-mono-num">
                                {row.quantity} {row.unit}
                              </td>
                              <td className="py-2 px-2.5">{row.counterparty || '—'}</td>
                              <td className="py-2 px-2.5 font-mono-num">
                                {row.unitPrice !== undefined ? BRL.format(row.unitPrice) : '—'}
                              </td>
                              <td className="py-2 px-2.5 font-mono-num font-semibold text-emerald-700 dark:text-emerald-400">
                                {row.totalValue !== undefined ? BRL.format(row.totalValue) : '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {progress && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                <span>Gravando {progress.label}...</span>
                <span className="font-mono-num">
                  {progress.done} / {progress.total}
                </span>
              </div>
              <div className="h-2 rounded-full bg-stone-200 dark:bg-stone-800 overflow-hidden">
                <div
                  className="h-full bg-emerald-700 dark:bg-emerald-500 transition-all"
                  style={{
                    width: `${Math.round((progress.done / Math.max(1, progress.total)) * 100)}%`,
                  }}
                />
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-stone-200 dark:border-stone-800 flex items-center justify-between gap-2.5 bg-white dark:bg-[#141b17]">
          <span className="text-xs text-stone-500 dark:text-stone-400">
            {totals.enabledTabsWithRows > 0
              ? `${totals.enabledTabsWithRows} aba(s) pronta(s) para importar`
              : 'Selecione uma planilha .xlsx ou .csv'}
          </span>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleClose}
              disabled={importing}
              className="min-h-[44px] px-4 rounded-xl border border-stone-200 dark:border-stone-700 text-sm font-medium text-stone-700 dark:text-stone-200"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={importing || totals.totalToImport === 0}
              onClick={() => void handleImport()}
              className="min-h-[44px] px-5 rounded-xl bg-emerald-700 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 inline-flex items-center gap-2"
            >
              <CheckCircle2 className="h-4 w-4" />
              {importing
                ? 'Importando...'
                : `Importar ${totals.totalToImport || ''} Registros`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
