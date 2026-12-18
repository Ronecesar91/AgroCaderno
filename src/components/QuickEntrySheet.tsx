import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BellPlus,
  Boxes,
  Camera,
  Check,
  Droplets,
  ImagePlus,
  PackageCheck,
  Plus,
  ShoppingCart,
  Sprout,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {
  APLICACAO_CATEGORIES,
  CULTURA_PRESETS,
  DESTINO_COLHEITA_PRESETS,
  INSUMO_CATEGORIES,
  PROCEDENCIA_PRESETS,
  QUANTIDADE_PRESETS,
  RESPONSAVEL_PRESETS,
  TIPO_LOCAL_PRESETS,
  TRATO_CATEGORIES,
  UNIDADES_PRESETS,
} from '../data/presets';
import { uploadEntryPhoto } from '../lib/offlineMedia';
import {
  createFarmOperation,
  createFieldAttachment,
  createFieldEntry,
  createFieldReminder,
  createFieldSector,
  createInventoryItem,
  updateFarmOperation,
  updateFieldEntry,
} from '../lib/firestoreService';
import {
  FarmOperation,
  FieldEntry,
  FieldSector,
  generateSafeId,
  InventoryItem,
  SCHEMA_LIMITS,
} from '../types/caderno';

export type RegistryKind =
  | 'plantio'
  | 'compra_insumo'
  | 'trato'
  | 'aplicacao_insumo'
  | 'colheita_destino'
  | 'novo_insumo';

interface QuickEntrySheetProps {
  open: boolean;
  userId: string;
  defaultResponsavel: string;
  sectors: FieldSector[];
  inventory: InventoryItem[];
  entries?: FieldEntry[];
  operations?: FarmOperation[];
  initialKind?: RegistryKind;
  editingEntry?: FieldEntry | null;
  editingOperation?: FarmOperation | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}

function normalizeKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

function buildCanonicalList(values: (string | undefined)[]): string[] {
  const counts = new Map<string, Map<string, number>>();
  for (const raw of values) {
    const clean = (raw || '').trim().replace(/\s+/g, ' ');
    if (!clean) continue;
    const key = normalizeKey(clean);
    if (!key) continue;
    if (!counts.has(key)) counts.set(key, new Map());
    const variants = counts.get(key)!;
    variants.set(clean, (variants.get(clean) || 0) + 1);
  }
  const result: { label: string; freq: number }[] = [];
  for (const variants of counts.values()) {
    let bestLabel = '';
    let bestCount = -1;
    let total = 0;
    for (const [label, c] of variants.entries()) {
      total += c;
      if (c > bestCount) {
        bestCount = c;
        bestLabel = label;
      }
    }
    if (bestLabel) result.push({ label: bestLabel, freq: total });
  }
  result.sort((a, b) => b.freq - a.freq || a.label.localeCompare(b.label, 'pt-BR'));
  return result.map((r) => r.label);
}

function canonicalizeValue(raw: string, list: string[]): string {
  const clean = raw.trim().replace(/\s+/g, ' ');
  if (!clean) return '';
  const key = normalizeKey(clean);
  const match = list.find((item) => normalizeKey(item) === key);
  return match || clean;
}

function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(d.getTime())) return isoDate;
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

const REGISTRY_TABS: {
  id: RegistryKind;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'plantio', label: '1 - Plantio', icon: Sprout },
  { id: 'compra_insumo', label: '2 - Compra Insumos', icon: ShoppingCart },
  { id: 'trato', label: '3 - Tratos Culturais', icon: Wrench },
  { id: 'aplicacao_insumo', label: '4 - Aplicação Insumos', icon: Droplets },
  { id: 'colheita_destino', label: '5 - Colheita / Destino', icon: PackageCheck },
  { id: 'novo_insumo', label: 'Novo Insumo', icon: Boxes },
];

export const QuickEntrySheet: React.FC<QuickEntrySheetProps> = ({
  open,
  userId,
  defaultResponsavel,
  sectors,
  inventory,
  entries = [],
  operations = [],
  initialKind = 'plantio',
  editingEntry,
  editingOperation,
  onClose,
  onSaved,
}) => {
  const todayIso = new Date().toISOString().slice(0, 10);
  const [kind, setKind] = useState<RegistryKind>(initialKind);

  // Shared
  const [date, setDate] = useState(todayIso);
  const [setor, setSetor] = useState('');
  const [newSectorDraft, setNewSectorDraft] = useState('');
  const [showNewSectorInput, setShowNewSectorInput] = useState(false);
  const [responsavel, setResponsavel] = useState(defaultResponsavel || '');
  const [observacoes, setObservacoes] = useState('');

  // 1 - Controle de Plantio
  const [cultura, setCultura] = useState('');
  const [tipoLocal, setTipoLocal] = useState('Canteiro');
  const [numeroCanteiro, setNumeroCanteiro] = useState('');
  const [quantidadeTexto, setQuantidadeTexto] = useState('Mudas');
  const [procedencia, setProcedencia] = useState('');
  const [autoReminder, setAutoReminder] = useState(true);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [plantioInventoryId, setPlantioInventoryId] = useState('');
  const [plantioStockQty, setPlantioStockQty] = useState('1');

  // 2..5 + Estoque
  const [opTitle, setOpTitle] = useState('');
  const [opCategory, setOpCategory] = useState('');
  const [opCropPlot, setOpCropPlot] = useState('');
  const [opTempo, setOpTempo] = useState('');
  const [opQuantity, setOpQuantity] = useState('1');
  const [opQuantityText, setOpQuantityText] = useState('');
  const [opUnit, setOpUnit] = useState('kg');
  const [opTotalValue, setOpTotalValue] = useState('');
  const [opCounterparty, setOpCounterparty] = useState('');
  const [selectedInventoryId, setSelectedInventoryId] = useState('');
  const [syncToStock, setSyncToStock] = useState(true);
  const [minStockQty, setMinStockQty] = useState('0');

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const sectorNames = useMemo(() => sectors.map((s) => s.name), [sectors]);

  const selectedPlantioInv = useMemo(
    () => inventory.find((i) => i.id === plantioInventoryId) || null,
    [inventory, plantioInventoryId]
  );

  const selectedOpInv = useMemo(
    () => inventory.find((i) => i.id === selectedInventoryId) || null,
    [inventory, selectedInventoryId]
  );

  const catalog = useMemo(() => {
    const culturas = buildCanonicalList([
      ...entries.map((e) => e.cultura),
      ...operations
        .filter((o) => o.operationType === 'colheita_destino' || o.operationType === 'venda')
        .flatMap((o) => [o.title, o.cropPlot]),
      ...CULTURA_PRESETS.map((c) => c.name),
    ]);

    const insumos = buildCanonicalList([
      ...inventory.map((i) => i.name),
      ...operations
        .filter((o) => o.operationType === 'compra_insumo' || o.operationType === 'aplicacao_insumo')
        .map((o) => o.title),
    ]);

    const localidades = buildCanonicalList([
      ...operations
        .filter((o) => o.operationType === 'colheita_destino' || o.operationType === 'venda')
        .flatMap((o) => [o.counterparty, o.category]),
      ...DESTINO_COLHEITA_PRESETS,
    ]);

    const fornecedores = buildCanonicalList([
      ...operations
        .filter((o) => o.operationType === 'compra_insumo')
        .map((o) => o.counterparty),
      ...entries.map((e) => e.procedencia),
      ...inventory.map((i) => i.supplier),
      ...PROCEDENCIA_PRESETS,
    ]);

    const tratos = buildCanonicalList([
      ...operations.filter((o) => o.operationType === 'trato').map((o) => o.title),
      ...TRATO_CATEGORIES,
    ]);

    const cropPlots = buildCanonicalList([
      ...operations
        .filter((o) => o.operationType === 'trato' || o.operationType === 'aplicacao_insumo')
        .map((o) => o.cropPlot),
      ...culturas,
    ]);

    return { culturas, insumos, localidades, fornecedores, tratos, cropPlots };
  }, [entries, operations, inventory]);

  const applyDefaultsForKind = (targetKind: RegistryKind) => {
    setSelectedInventoryId('');
    if (targetKind === 'trato') {
      setOpCategory(TRATO_CATEGORIES[0]);
      setOpUnit('un');
    } else if (targetKind === 'aplicacao_insumo') {
      setOpCategory(APLICACAO_CATEGORIES[0]);
      setOpUnit('mL');
    } else if (targetKind === 'colheita_destino') {
      setOpCategory(DESTINO_COLHEITA_PRESETS[0]);
      setOpUnit('maço');
    } else if (targetKind === 'compra_insumo' || targetKind === 'novo_insumo') {
      setOpCategory(INSUMO_CATEGORIES[0]);
      setOpUnit('kg');
      setSyncToStock(true);
    }
  };

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setShowNewSectorInput(false);
    setNewSectorDraft('');

    if (editingEntry) {
      setKind('plantio');
      setDate(editingEntry.dataPlantio || todayIso);
      setCultura(editingEntry.cultura || '');
      setTipoLocal(editingEntry.tipoLocal || 'Canteiro');
      setSetor(editingEntry.setor || '');
      setNumeroCanteiro(editingEntry.numeroCanteiro || '');
      setQuantidadeTexto(editingEntry.quantidade || '');
      setProcedencia(editingEntry.procedencia || '');
      setResponsavel(editingEntry.responsavel || defaultResponsavel || '');
      setObservacoes(editingEntry.observacoes || '');
      setAutoReminder(false);
      setSelectedFile(null);
      setPreviewUrl(
        editingEntry.fotoUrl && !editingEntry.fotoUrl.startsWith('offline://')
          ? editingEntry.fotoUrl
          : null
      );
      return;
    }

    if (editingOperation) {
      const mappedKind: RegistryKind =
        editingOperation.operationType === 'compra_insumo'
          ? 'compra_insumo'
          : editingOperation.operationType === 'trato'
          ? 'trato'
          : editingOperation.operationType === 'aplicacao_insumo'
          ? 'aplicacao_insumo'
          : editingOperation.operationType === 'colheita_destino' ||
            editingOperation.operationType === 'venda'
          ? 'colheita_destino'
          : 'novo_insumo';
      setKind(mappedKind);
      setDate(editingOperation.date || todayIso);
      setOpTitle(editingOperation.title || '');
      setOpCategory(editingOperation.category || '');
      setOpCropPlot(editingOperation.cropPlot || '');
      setOpTempo(editingOperation.tempo || '');
      setSetor(editingOperation.sector || '');
      setNumeroCanteiro(editingOperation.canteiro || '');
      setOpQuantity(String(editingOperation.quantity ?? '1'));
      setOpQuantityText(editingOperation.quantityText || '');
      setOpUnit(editingOperation.unit || 'un');
      setOpTotalValue(
        editingOperation.totalValue !== undefined ? String(editingOperation.totalValue) : ''
      );
      setOpCounterparty(editingOperation.counterparty || '');
      setSelectedInventoryId(editingOperation.inventoryItemId || '');
      setSyncToStock(Boolean(editingOperation.addedToStock));
      setResponsavel(editingOperation.responsible || defaultResponsavel || '');
      setObservacoes(editingOperation.notes || '');
      return;
    }

    setKind(initialKind);
    setDate(todayIso);
    setSetor(sectors[0]?.name || '');
    setResponsavel(defaultResponsavel || '');
    setObservacoes('');
    setCultura('');
    setTipoLocal('Canteiro');
    setNumeroCanteiro('');
    setQuantidadeTexto('Mudas');
    setProcedencia('');
    setAutoReminder(true);
    setSelectedFile(null);
    setPreviewUrl(null);
    setPlantioInventoryId('');
    setPlantioStockQty('1');
    setOpTitle('');
    setOpCropPlot('');
    setOpTempo('');
    setOpQuantity('1');
    setOpQuantityText('');
    setOpTotalValue('');
    setOpCounterparty('');
    setMinStockQty('0');
    applyDefaultsForKind(initialKind);
  }, [open, editingEntry, editingOperation, initialKind, defaultResponsavel, sectors, todayIso]);

  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  if (!open) return null;

  const isEditing = Boolean(editingEntry || editingOperation);

  const handleKindSwitch = (next: RegistryKind) => {
    setKind(next);
    setErrorMsg(null);
    setOpTitle('');
    setOpCropPlot('');
    setOpTempo('');
    setOpQuantityText('');
    applyDefaultsForKind(next);
  };

  const handleQuickCreateSector = async () => {
    const clean = newSectorDraft.trim();
    if (!clean) return;
    try {
      const exists = sectors.some((s) => s.name.toLowerCase() === clean.toLowerCase());
      if (!exists) {
        await createFieldSector(userId, { name: clean });
      }
      setSetor(clean);
      setNewSectorDraft('');
      setShowNewSectorInput(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao criar setor.');
    }
  };

  const matchedCrop = CULTURA_PRESETS.find(
    (c) => c.name.toLowerCase() === cultura.trim().toLowerCase()
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (previewUrl && previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(previewUrl);
    }
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleRemovePhoto = () => {
    if (previewUrl && previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(previewUrl);
    }
    setSelectedFile(null);
    setPreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSelectExistingInventory = (invId: string) => {
    setSelectedInventoryId(invId);
    const found = inventory.find((item) => item.id === invId);
    if (found) {
      if (kind !== 'trato' || !opTitle.trim()) {
        setOpTitle(found.name);
      }
      if (kind === 'compra_insumo') {
        setOpCategory(found.category);
      }
      setOpUnit(found.unit);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const trimmedSetor = setor.trim();
    if (
      trimmedSetor &&
      !sectors.some((s) => s.name.toLowerCase() === trimmedSetor.toLowerCase())
    ) {
      try {
        await createFieldSector(userId, { name: trimmedSetor });
      } catch {
        // Ignore concurrent create
      }
    }

    if (kind === 'plantio') {
      const canonicalCultura = canonicalizeValue(cultura, catalog.culturas);
      const canonicalProcedencia = canonicalizeValue(procedencia, catalog.fornecedores);
      if (!canonicalCultura) {
        setErrorMsg('Informe a cultura plantada.');
        return;
      }

      setSaving(true);
      try {
        const targetId = editingEntry?.id || generateSafeId('ent');
        let fotoUrl = editingEntry?.fotoUrl;
        let fotoNome = editingEntry?.fotoNome;

        if (selectedFile) {
          const uploaded = await uploadEntryPhoto(userId, targetId, selectedFile);
          fotoUrl = uploaded.downloadUrl;
          fotoNome = uploaded.fileName;
        } else if (!previewUrl && editingEntry?.fotoUrl) {
          fotoUrl = '';
          fotoNome = '';
        }

        if (editingEntry) {
          await updateFieldEntry(userId, editingEntry.id, {
            dataPlantio: date,
            cultura: canonicalCultura,
            tipoLocal,
            setor: trimmedSetor,
            numeroCanteiro,
            quantidade: quantidadeTexto,
            procedencia: canonicalProcedencia,
            responsavel,
            observacoes,
            fotoUrl,
            fotoNome,
          });
          if (selectedFile && fotoUrl && !fotoUrl.startsWith('offline://')) {
            await createFieldAttachment(userId, {
              entryId: editingEntry.id,
              fileName: fotoNome || selectedFile.name,
              downloadUrl: fotoUrl,
              mimeType: 'image/jpeg',
              sizeBytes: selectedFile.size,
              caption: `${canonicalCultura} · ${trimmedSetor || '-'}`,
            });
          }
          onSaved('Plantio atualizado.');
        } else {
          await createFieldEntry(userId, {
            id: targetId,
            dataPlantio: date,
            cultura: canonicalCultura,
            tipoLocal,
            setor: trimmedSetor,
            numeroCanteiro,
            quantidade: quantidadeTexto,
            procedencia: canonicalProcedencia,
            responsavel,
            observacoes,
            fotoUrl,
            fotoNome,
            status: 'ativo',
          });

          if (selectedFile && fotoUrl) {
            await createFieldAttachment(userId, {
              entryId: targetId,
              fileName: fotoNome || selectedFile.name,
              downloadUrl: fotoUrl,
              mimeType: 'image/jpeg',
              sizeBytes: selectedFile.size,
              caption: `${cultura} · ${trimmedSetor || '-'}`,
            });
          }

          if (autoReminder) {
            const cycle = matchedCrop?.cycleDays || 45;
            const harvestDate = addDaysIso(date, cycle);
            await createFieldReminder(userId, {
              entryId: targetId,
              titulo: `Previsão de colheita: ${cultura.trim()}`,
              cultura: cultura.trim(),
              setor: trimmedSetor,
              dueDate: harvestDate,
              notifyPush: true,
              notes: `Ciclo estimado de ${cycle} dias (${tipoLocal} ${numeroCanteiro || ''})`.trim(),
            });
          }

          const plantioDeductQty = Math.max(
            0,
            Number(String(plantioStockQty).replace(',', '.')) || 0
          );
          let deductedStock = false;
          if (selectedPlantioInv && plantioDeductQty > 0) {
            await createFarmOperation(
              userId,
              {
                operationType: 'uso_insumo',
                date,
                title: `Plantio: ${cultura.trim()} (${selectedPlantioInv.name})`,
                category: selectedPlantioInv.category,
                sector: trimmedSetor || undefined,
                canteiro: numeroCanteiro || undefined,
                cropPlot: cultura.trim(),
                quantity: plantioDeductQty,
                unit: selectedPlantioInv.unit,
                responsible: responsavel || undefined,
                notes: `Baixa automática no plantio de ${cultura.trim()}`,
                status: 'concluido',
              },
              { mode: 'deduct', existingItem: selectedPlantioInv }
            );
            deductedStock = true;
          }

          onSaved(
            deductedStock
              ? 'Plantio registrado e baixa aplicada no estoque!'
              : 'Plantio registrado com sucesso.'
          );
        }
        onClose();
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Erro ao salvar plantio.');
      } finally {
        setSaving(false);
      }
      return;
    }

    const parsedQty = Math.max(0, Number(String(opQuantity).replace(',', '.')) || 0);
    const parsedTotal = opTotalValue.trim()
      ? Math.max(0, Number(String(opTotalValue).replace(',', '.')) || 0)
      : undefined;
    const parsedMinStock = minStockQty.trim()
      ? Math.max(0, Number(String(minStockQty).replace(',', '.')) || 0)
      : 0;
    const unitPrice =
      parsedTotal !== undefined && parsedQty > 0
        ? Number((parsedTotal / parsedQty).toFixed(2))
        : undefined;

    if (!opTitle.trim()) {
      setErrorMsg('Preencha o campo principal do registro.');
      return;
    }

    const canonicalTitle =
      kind === 'colheita_destino'
        ? canonicalizeValue(opTitle, catalog.culturas)
        : kind === 'trato'
        ? canonicalizeValue(opTitle, catalog.tratos)
        : canonicalizeValue(opTitle, catalog.insumos);

    const canonicalCounterparty =
      kind === 'colheita_destino'
        ? canonicalizeValue(opCounterparty, catalog.localidades)
        : canonicalizeValue(opCounterparty, catalog.fornecedores);

    const canonicalCategory =
      kind === 'colheita_destino'
        ? canonicalizeValue(opCategory, catalog.localidades)
        : opCategory.trim();

    const finalQtyText =
      opQuantityText.trim() || (parsedQty > 0 ? `${parsedQty} ${opUnit || 'un'}`.trim() : '');
    const finalCropPlot =
      kind === 'colheita_destino'
        ? canonicalizeValue(opCropPlot, catalog.culturas) || canonicalTitle
        : canonicalizeValue(opCropPlot, catalog.cropPlots);
    const finalTempo = opTempo.trim();

    setSaving(true);
    try {
      if (editingOperation) {
        await updateFarmOperation(userId, editingOperation.id, {
          date,
          title: canonicalTitle,
          category: canonicalCategory || undefined,
          sector: trimmedSetor,
          canteiro: numeroCanteiro,
          cropPlot: finalCropPlot,
          tempo: finalTempo,
          quantity: parsedQty,
          quantityText: finalQtyText,
          unit: opUnit || 'un',
          unitPrice,
          totalValue: parsedTotal,
          counterparty: canonicalCounterparty,
          responsible: responsavel,
          notes: observacoes,
        });
        onSaved('Registro atualizado.');
        onClose();
        return;
      }

      if (kind === 'novo_insumo') {
        const invId = await createInventoryItem(userId, {
          name: opTitle,
          category: opCategory || 'Outros',
          unit: opUnit || 'un',
          quantity: parsedQty,
          minQuantity: parsedMinStock,
          unitCost: unitPrice,
          supplier: opCounterparty || undefined,
          lastPurchaseDate: date,
          notes: observacoes || undefined,
        });
        await createFarmOperation(userId, {
          operationType: 'uso_insumo',
          date,
          title: `Entrada inicial: ${opTitle.trim()}`,
          category: opCategory || 'Outros',
          quantity: parsedQty,
          quantityText: finalQtyText || undefined,
          unit: opUnit || 'un',
          unitPrice,
          totalValue: parsedTotal,
          counterparty: opCounterparty || undefined,
          inventoryItemId: invId,
          addedToStock: true,
          responsible: responsavel || undefined,
          notes: observacoes || undefined,
          status: 'concluido',
        });
        onSaved(`Insumo "${opTitle.trim()}" cadastrado no estoque!`);
        onClose();
        return;
      }

      if (kind === 'compra_insumo') {
        const matchedInv =
          (selectedInventoryId && inventory.find((i) => i.id === selectedInventoryId)) ||
          inventory.find((i) => i.name.toLowerCase() === opTitle.trim().toLowerCase()) ||
          null;

        await createFarmOperation(
          userId,
          {
            operationType: 'compra_insumo',
            date,
            title: opTitle,
            category: opCategory || 'Outros',
            quantity: parsedQty,
            quantityText: finalQtyText || undefined,
            unit: opUnit || 'un',
            unitPrice,
            totalValue: parsedTotal,
            counterparty: opCounterparty || undefined,
            responsible: responsavel || undefined,
            notes: observacoes || undefined,
            status: 'concluido',
          },
          syncToStock
            ? {
                mode: 'add',
                existingItem: matchedInv,
                minQuantity: parsedMinStock,
              }
            : { mode: 'none' }
        );
        onSaved(
          syncToStock
            ? 'Compra lançada e estoque atualizado!'
            : 'Compra de insumos registrada.'
        );
        onClose();
        return;
      }

      if (kind === 'trato') {
        const usedInv =
          selectedInventoryId && inventory.find((i) => i.id === selectedInventoryId);

        await createFarmOperation(
          userId,
          {
            operationType: 'trato',
            date,
            title: opTitle,
            category: opCategory || 'Trato Cultural',
            sector: trimmedSetor || undefined,
            canteiro: numeroCanteiro || undefined,
            cropPlot: finalCropPlot || undefined,
            tempo: finalTempo || undefined,
            quantity: parsedQty,
            quantityText: finalQtyText || undefined,
            unit: usedInv ? usedInv.unit : opUnit || 'un',
            responsible: responsavel || undefined,
            notes: observacoes || undefined,
            status: 'concluido',
          },
          usedInv && parsedQty > 0
            ? { mode: 'deduct', existingItem: usedInv }
            : { mode: 'none' }
        );
        onSaved(
          usedInv && parsedQty > 0
            ? 'Trato / pulverização registrado e baixa aplicada no estoque!'
            : 'Trato cultural registrado.'
        );
        onClose();
        return;
      }

      if (kind === 'aplicacao_insumo') {
        const usedInv =
          (selectedInventoryId && inventory.find((i) => i.id === selectedInventoryId)) ||
          inventory.find((i) => i.name.toLowerCase() === opTitle.trim().toLowerCase()) ||
          null;

        await createFarmOperation(
          userId,
          {
            operationType: 'aplicacao_insumo',
            date,
            title: opTitle,
            category: opCategory || 'Aplicação',
            sector: trimmedSetor || undefined,
            canteiro: numeroCanteiro || undefined,
            cropPlot: finalCropPlot || undefined,
            tempo: finalTempo || undefined,
            quantity: parsedQty,
            quantityText: finalQtyText || undefined,
            unit: usedInv ? usedInv.unit : opUnit || 'mL',
            responsible: responsavel || undefined,
            notes: observacoes || undefined,
            status: 'concluido',
          },
          usedInv && parsedQty > 0
            ? { mode: 'deduct', existingItem: usedInv }
            : { mode: 'none' }
        );
        onSaved(
          usedInv && parsedQty > 0
            ? 'Aplicação registrada e baixa aplicada no estoque!'
            : 'Aplicação de insumo registrada.'
        );
        onClose();
        return;
      }

      if (kind === 'colheita_destino') {
        await createFarmOperation(userId, {
          operationType: 'colheita_destino',
          date,
          title: opTitle,
          category: opCategory || 'Colheita',
          sector: trimmedSetor || undefined,
          canteiro: numeroCanteiro || undefined,
          cropPlot: finalCropPlot || undefined,
          quantity: parsedQty,
          quantityText: finalQtyText || undefined,
          unit: opUnit || 'maço',
          unitPrice,
          totalValue: parsedTotal,
          counterparty: opCounterparty || undefined,
          responsible: responsavel || undefined,
          notes: observacoes || undefined,
          status: 'concluido',
        });
        onSaved('Colheita / destino registrado com sucesso!');
        onClose();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao salvar registro.');
    } finally {
      setSaving(false);
    }
  };

  const renderSectorSelector = (optional = false) => (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <label className="block text-xs font-semibold text-stone-600 dark:text-stone-300">
          Setor {optional ? '(opcional)' : ''}
        </label>
        <button
          type="button"
          onClick={() => setShowNewSectorInput((v) => !v)}
          className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1"
        >
          <Plus className="h-3 w-3" />
          Criar setor
        </button>
      </div>

      {showNewSectorInput && (
        <div className="flex gap-2 mb-2">
          <input
            type="text"
            value={newSectorDraft}
            onChange={(e) => setNewSectorDraft(e.target.value)}
            maxLength={SCHEMA_LIMITS.SETOR_MAX}
            placeholder="Nome do novo setor..."
            className="flex-1 min-h-[38px] rounded-xl border border-emerald-600 bg-stone-50 dark:bg-stone-900 px-3 text-xs focus:outline-none"
          />
          <button
            type="button"
            onClick={() => void handleQuickCreateSector()}
            className="min-h-[38px] px-3 rounded-xl bg-emerald-700 text-white text-xs font-semibold"
          >
            Salvar
          </button>
        </div>
      )}

      {sectorNames.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-2">
          {sectorNames.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSetor(s)}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                setor.toLowerCase() === s.toLowerCase()
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-stone-50 dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      )}

      <input
        type="text"
        value={setor}
        onChange={(e) => setSetor(e.target.value)}
        maxLength={SCHEMA_LIMITS.SETOR_MAX}
        placeholder="Digite o nome do setor..."
        className="w-full min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
      />
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end lg:items-center justify-center bg-black/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-entry-title"
    >
      <div className="w-full lg:max-w-3xl max-h-[93dvh] flex flex-col rounded-t-3xl lg:rounded-2xl bg-white dark:bg-[#141b17] border border-stone-200 dark:border-stone-800 shadow-2xl overflow-hidden">
        <div className="lg:hidden pt-3 pb-1 flex justify-center shrink-0">
          <span className="w-10 h-1.5 rounded-full bg-stone-300 dark:bg-stone-700" />
        </div>

        <div className="shrink-0 px-5 py-3.5 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between gap-4">
          <div>
            <h2 id="quick-entry-title" className="text-lg font-bold text-stone-900 dark:text-stone-100">
              {isEditing ? 'Editar Registro' : 'Novo Registro'}
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              {isEditing
                ? 'Atualize os dados do lançamento'
                : 'Selecione a aba correspondente ao lançamento'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
            aria-label="Fechar formulário"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {!isEditing && (
          <div className="shrink-0 px-4 sm:px-5 py-2 border-b border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/40">
            <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Tipo de registro">
              {REGISTRY_TABS.map((tab) => {
                const Icon = tab.icon;
                const active = kind === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleKindSwitch(tab.id)}
                    className={`min-h-[34px] sm:min-h-[38px] px-2.5 sm:px-3 rounded-xl text-[11px] sm:text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? 'bg-emerald-700 text-white shadow-xs'
                        : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-stone-700 hover:border-emerald-500'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {errorMsg && (
            <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          {kind === 'plantio' ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-600 dark:text-stone-300 mb-1.5">
                    Data do Plantio
                  </label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    required
                    className="w-full min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-stone-600 dark:text-stone-300 mb-1.5">
                    Cultura
                  </label>
                  <input
                    type="text"
                    list="qe-culturas"
                    value={cultura}
                    onChange={(e) => setCultura(e.target.value)}
                    maxLength={SCHEMA_LIMITS.CULTURA_MAX}
                    placeholder="Ex.: Alface Americana, Cenoura, Rúcula..."
                    required
                    className="w-full min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>

              <div>
                <p className="text-xs font-medium text-stone-500 dark:text-stone-400 mb-2">
                  Atalhos de cultura
                </p>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {CULTURA_PRESETS.slice(0, 14).map((preset) => {
                    const selected = cultura.toLowerCase() === preset.name.toLowerCase();
                    return (
                      <button
                        key={preset.name}
                        type="button"
                        onClick={() => {
                          setCultura(preset.name);
                          if (!editingEntry && !quantidadeTexto) {
                            setQuantidadeTexto(preset.defaultUnit);
                          }
                        }}
                        className={`min-h-[38px] px-3 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                          selected
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : 'bg-stone-50 dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-emerald-500'
                        }`}
                      >
                        {preset.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-600 dark:text-stone-300 mb-1.5">
                    Rua / Canteiro
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {TIPO_LOCAL_PRESETS.map((tipo) => (
                      <button
                        key={tipo}
                        type="button"
                        onClick={() => setTipoLocal(tipo)}
                        className={`min-h-[38px] px-3.5 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap ${
                          tipoLocal.toLowerCase() === tipo.toLowerCase()
                            ? 'bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 border-stone-900 dark:border-stone-100'
                            : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                        }`}
                      >
                        {tipo}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {renderSectorSelector(false)}

                  <div>
                    <label className="block text-xs font-semibold text-stone-600 dark:text-stone-300 mb-1.5">
                      Nº Canteiro / Rua
                    </label>
                    <input
                      type="text"
                      value={numeroCanteiro}
                      onChange={(e) => setNumeroCanteiro(e.target.value)}
                      maxLength={SCHEMA_LIMITS.NUMERO_CANTEIRO_MAX}
                      placeholder="Ex.: canteiro 1 e 2, metade do 4..."
                      className="w-full min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {['1', '2', '3', '4', '5', '6', '7'].map((num) => (
                        <button
                          key={num}
                          type="button"
                          onClick={() =>
                            setNumeroCanteiro((prev) => (prev ? `${prev}, ${num}` : num))
                          }
                          className="min-h-[34px] min-w-[34px] px-2.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-mono-num text-stone-700 dark:text-stone-300 hover:border-emerald-500"
                        >
                          +{num}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-600 dark:text-stone-300 mb-1.5">
                    Quantidade (sementes, mudas)
                  </label>
                  <input
                    type="text"
                    value={quantidadeTexto}
                    onChange={(e) => setQuantidadeTexto(e.target.value)}
                    maxLength={SCHEMA_LIMITS.QUANTIDADE_MAX}
                    placeholder="Ex.: Mudas, Sementes, 200 mudas"
                    className="w-full min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                  <div className="flex gap-1.5 overflow-x-auto pt-2">
                    {QUANTIDADE_PRESETS.slice(0, 5).map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => setQuantidadeTexto(q)}
                        className="px-2.5 py-1 rounded-lg border border-stone-200 dark:border-stone-700 text-xs text-stone-600 dark:text-stone-300 whitespace-nowrap hover:border-emerald-500"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-600 dark:text-stone-300 mb-1.5">
                    Procedência
                  </label>
                  <input
                    type="text"
                    list="qe-fornecedores"
                    value={procedencia}
                    onChange={(e) => setProcedencia(e.target.value)}
                    maxLength={SCHEMA_LIMITS.PROCEDENCIA_MAX}
                    placeholder="Ex.: Mudas Ribeiro, Própria..."
                    className="w-full min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                  <div className="flex gap-1.5 overflow-x-auto pt-2">
                    {PROCEDENCIA_PRESETS.slice(0, 4).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setProcedencia(p)}
                        className="px-2.5 py-1 rounded-lg border border-stone-200 dark:border-stone-700 text-xs text-stone-600 dark:text-stone-300 whitespace-nowrap hover:border-emerald-500"
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-600 dark:text-stone-300 mb-1.5">
                  Foto do Canteiro (opcional)
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleFileChange}
                  className="hidden"
                />
                {previewUrl ? (
                  <div className="flex items-center gap-3 p-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900">
                    <img
                      src={previewUrl}
                      alt="Prévia do canteiro"
                      className="h-16 w-16 rounded-lg object-cover shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium truncate text-stone-800 dark:text-stone-200">
                        {selectedFile?.name || editingEntry?.fotoNome || 'Foto anexada'}
                      </p>
                      <p className="text-xs text-stone-500 dark:text-stone-400">
                        Comprimida para envio rápido
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleRemovePhoto}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                      aria-label="Remover foto"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-dashed border-stone-300 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-300 hover:border-emerald-600"
                    >
                      <Camera className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                      Tirar Foto
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (fileInputRef.current) {
                          fileInputRef.current.removeAttribute('capture');
                          fileInputRef.current.click();
                        }
                      }}
                      className="min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-dashed border-stone-300 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-300 hover:border-emerald-600"
                    >
                      <ImagePlus className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                      Galeria
                    </button>
                  </div>
                )}
              </div>

              {!editingEntry && inventory.length > 0 && (
                <div className="p-3.5 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/60 space-y-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 dark:text-stone-200 mb-1.5">
                      Puxar insumo do estoque para o plantio (opcional)
                    </label>
                    <select
                      value={plantioInventoryId}
                      onChange={(e) => setPlantioInventoryId(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    >
                      <option value="">Não descontar insumo do estoque</option>
                      {inventory.map((inv) => (
                        <option key={inv.id} value={inv.id}>
                          {inv.name} (Saldo: {inv.quantity} {inv.unit})
                        </option>
                      ))}
                    </select>
                  </div>

                  {selectedPlantioInv && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
                      <div>
                        <label className="block text-xs font-semibold text-stone-600 dark:text-stone-300 mb-1">
                          Quantidade a descontar ({selectedPlantioInv.unit})
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={plantioStockQty}
                          onChange={(e) => setPlantioStockQty(e.target.value)}
                          className="w-full min-h-[40px] rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-emerald-600"
                        />
                      </div>
                      <p className="text-xs text-stone-600 dark:text-stone-300 pb-2">
                        Saldo: <strong className="font-mono-num">{selectedPlantioInv.quantity}</strong>{' '}
                        → Após baixa:{' '}
                        <strong className="font-mono-num text-emerald-700 dark:text-emerald-400">
                          {Math.max(
                            0,
                            Number(
                              (
                                selectedPlantioInv.quantity -
                                (Number(String(plantioStockQty).replace(',', '.')) || 0)
                              ).toFixed(2)
                            )
                          )}{' '}
                          {selectedPlantioInv.unit}
                        </strong>
                      </p>
                    </div>
                  )}
                </div>
              )}

              {!editingEntry && (
                <label className="flex items-center gap-3 p-3 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/60 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoReminder}
                    onChange={(e) => setAutoReminder(e.target.checked)}
                    className="h-5 w-5 rounded accent-emerald-700"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-800 dark:text-stone-200">
                      <BellPlus className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                      <span>Criar lembrete automático de colheita</span>
                    </div>
                    <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                      Previsão para {addDaysIso(date, matchedCrop?.cycleDays || 45)} (
                      {matchedCrop?.cycleDays || 45} dias)
                    </p>
                  </div>
                </label>
              )}
            </>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-600 dark:text-stone-300 mb-1.5">
                    Data
                  </label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    required
                    className="w-full min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-stone-600 dark:text-stone-300 mb-1.5">
                    {kind === 'colheita_destino'
                      ? 'Cultura / Produto Colhido'
                      : kind === 'trato'
                      ? 'Trato Cultural Realizado'
                      : kind === 'aplicacao_insumo'
                      ? 'Insumo Aplicado'
                      : 'Nome do Insumo'}
                  </label>
                  <input
                    type="text"
                    list={
                      kind === 'colheita_destino'
                        ? 'qe-culturas'
                        : kind === 'trato'
                        ? 'qe-tratos'
                        : 'qe-insumos'
                    }
                    value={opTitle}
                    onChange={(e) => setOpTitle(e.target.value)}
                    maxLength={SCHEMA_LIMITS.OP_TITLE_MAX}
                    placeholder={
                      kind === 'colheita_destino'
                        ? 'Ex.: Alface Crespa, Cenoura, Cheiro-Verde...'
                        : kind === 'trato'
                        ? 'Ex.: Capina manual, Cobertura morta, Poda...'
                        : kind === 'aplicacao_insumo'
                        ? 'Ex.: Óleo de Neem, Bokashi, Biofertilizante...'
                        : 'Ex.: Adubo Orgânico, Semente de Rúcula, Esterco...'
                    }
                    required
                    className="w-full min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>

              {(kind === 'compra_insumo' ||
                kind === 'aplicacao_insumo' ||
                kind === 'trato') &&
                inventory.length > 0 &&
                !editingOperation && (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-stone-600 dark:text-stone-300">
                      {kind === 'compra_insumo'
                        ? 'Vincular a item já existente no estoque (opcional)'
                        : kind === 'trato'
                        ? 'Puxar insumo do estoque para pulverização / trato (opcional)'
                        : 'Selecionar insumo do estoque (baixa automática na aplicação / pulverização)'}
                    </label>
                    <select
                      value={selectedInventoryId}
                      onChange={(e) => handleSelectExistingInventory(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    >
                      <option value="">
                        {kind === 'compra_insumo'
                          ? 'Cadastrar item novo ou usar o nome acima'
                          : 'Digitar manualmente (sem baixar estoque)'}
                      </option>
                      {inventory.map((inv) => (
                        <option key={inv.id} value={inv.id}>
                          {inv.name} (Saldo: {inv.quantity} {inv.unit})
                        </option>
                      ))}
                    </select>
                    {selectedOpInv && kind !== 'compra_insumo' && (
                      <p className="text-xs text-stone-500 dark:text-stone-400">
                        Saldo atual:{' '}
                        <strong className="font-mono-num">{selectedOpInv.quantity}</strong>{' '}
                        {selectedOpInv.unit} · Após baixa:{' '}
                        <strong className="font-mono-num text-emerald-700 dark:text-emerald-400">
                          {Math.max(
                            0,
                            Number(
                              (
                                selectedOpInv.quantity -
                                (Number(String(opQuantity).replace(',', '.')) || 0)
                              ).toFixed(2)
                            )
                          )}{' '}
                          {selectedOpInv.unit}
                        </strong>
                      </p>
                    )}
                  </div>
                )}

              {kind === 'colheita_destino' && (
                <>
                  <div>
                    <p className="text-xs font-medium text-stone-500 dark:text-stone-400 mb-2">
                      Atalhos de culturas
                    </p>
                    <div className="flex gap-1.5 overflow-x-auto pb-1">
                      {catalog.culturas.slice(0, 14).map((name) => (
                        <button
                          key={name}
                          type="button"
                          onClick={() => setOpTitle(name)}
                          className={`min-h-[36px] px-3 rounded-xl text-xs font-medium border whitespace-nowrap shrink-0 ${
                            opTitle.toLowerCase() === name.toLowerCase()
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : 'bg-stone-50 dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                          }`}
                        >
                          {name}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-stone-600 dark:text-stone-300 mb-1.5">
                      Destino da Colheita
                    </label>
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {DESTINO_COLHEITA_PRESETS.map((dest) => (
                        <button
                          key={dest}
                          type="button"
                          onClick={() => setOpCategory(dest)}
                          className={`min-h-[36px] px-3 rounded-xl text-xs font-medium border transition-colors ${
                            opCategory === dest
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : 'bg-stone-50 dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                          }`}
                        >
                          {dest}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={opCategory}
                      onChange={(e) => setOpCategory(e.target.value)}
                      maxLength={SCHEMA_LIMITS.INVENTORY_CATEGORY_MAX}
                      placeholder="Ou digite outro destino..."
                      className="w-full min-h-[42px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3.5 text-sm"
                    />
                  </div>
                </>
              )}

              {kind === 'trato' && (
                <div>
                  <label className="block text-xs font-semibold text-stone-600 dark:text-stone-300 mb-1.5">
                    Tipo de Trato Cultural
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {TRATO_CATEGORIES.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => {
                          setOpCategory(cat);
                          if (!opTitle.trim()) setOpTitle(cat);
                        }}
                        className={`min-h-[36px] px-3 rounded-xl text-xs font-medium border transition-colors ${
                          opCategory === cat
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : 'bg-stone-50 dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {kind === 'aplicacao_insumo' && (
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-stone-600 dark:text-stone-300">
                    Finalidade / Forma da Aplicação
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {APLICACAO_CATEGORIES.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setOpCategory(cat)}
                        className={`min-h-[36px] px-3 rounded-xl text-xs font-medium border transition-colors ${
                          opCategory === cat
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : 'bg-stone-50 dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={opCategory}
                    onChange={(e) => setOpCategory(e.target.value)}
                    maxLength={SCHEMA_LIMITS.INVENTORY_CATEGORY_MAX}
                    placeholder="Ex.: inseticida, fungicida, acaricida..."
                    className="w-full min-h-[42px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3.5 text-sm"
                  />
                </div>
              )}

              {(kind === 'compra_insumo' || kind === 'novo_insumo') && (
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-stone-600 dark:text-stone-300">
                    Finalidade / Categoria do Insumo
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {INSUMO_CATEGORIES.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setOpCategory(cat)}
                        className={`min-h-[36px] px-3 rounded-xl text-xs font-medium border transition-colors ${
                          opCategory === cat
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : 'bg-stone-50 dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={opCategory}
                    onChange={(e) => setOpCategory(e.target.value)}
                    maxLength={SCHEMA_LIMITS.INVENTORY_CATEGORY_MAX}
                    placeholder="Ex.: controle de ácaros e insetos, produção para venda..."
                    className="w-full min-h-[42px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3.5 text-sm"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-600 dark:text-stone-300 mb-1.5">
                    Quantidade
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={opQuantity}
                    onChange={(e) => {
                      setOpQuantity(e.target.value);
                      setOpQuantityText('');
                    }}
                    required
                    className="w-full min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-600 dark:text-stone-300 mb-1.5">
                    Unidade
                  </label>
                  <select
                    value={opUnit}
                    onChange={(e) => {
                      setOpUnit(e.target.value);
                      setOpQuantityText('');
                    }}
                    className="w-full min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  >
                    {UNIDADES_PRESETS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                    <option value="aplic.">aplic.</option>
                    {opUnit &&
                      !UNIDADES_PRESETS.includes(opUnit) &&
                      opUnit !== 'aplic.' && <option value={opUnit}>{opUnit}</option>}
                  </select>
                </div>

                {kind === 'compra_insumo' || kind === 'novo_insumo' || kind === 'colheita_destino' ? (
                  <div className="col-span-2">
                    <label className="block text-xs font-semibold text-stone-600 dark:text-stone-300 mb-1.5">
                      {kind === 'colheita_destino'
                        ? 'Valor Apurado / Venda (R$, opcional)'
                        : kind === 'compra_insumo'
                        ? 'Valor Total Pago (R$)'
                        : 'Custo Total / Referência (R$)'}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={opTotalValue}
                      onChange={(e) => setOpTotalValue(e.target.value)}
                      placeholder="0,00"
                      className="w-full min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3.5 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                ) : (
                  <div className="col-span-2">
                    <label className="block text-xs font-semibold text-stone-600 dark:text-stone-300 mb-1.5">
                      {kind === 'trato' ? 'Tamanho da Área / Canteiro' : 'Canteiro / Área'}
                    </label>
                    <input
                      type="text"
                      value={numeroCanteiro}
                      onChange={(e) => setNumeroCanteiro(e.target.value)}
                      maxLength={SCHEMA_LIMITS.NUMERO_CANTEIRO_MAX}
                      placeholder={
                        kind === 'trato' ? 'Ex.: 300 m², 10 canteiros de 15 m²...' : 'Ex.: Canteiros 1 a 4'
                      }
                      className="w-full min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                )}
              </div>

              {(kind === 'trato' || kind === 'aplicacao_insumo') && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 dark:text-stone-300 mb-1.5">
                      Cultura e Talhão
                    </label>
                    <input
                      type="text"
                      list="qe-crop-plots"
                      value={opCropPlot}
                      onChange={(e) => setOpCropPlot(e.target.value)}
                      maxLength={SCHEMA_LIMITS.CROP_PLOT_MAX}
                      placeholder="Ex.: café, alface americana e mimosa roxa..."
                      className="w-full min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-stone-600 dark:text-stone-300 mb-1.5">
                      Tempo / Período
                    </label>
                    <input
                      type="text"
                      value={opTempo}
                      onChange={(e) => setOpTempo(e.target.value)}
                      maxLength={SCHEMA_LIMITS.TEMPO_MAX}
                      placeholder="Ex.: manhã, manhã e tarde, final da tarde..."
                      className="w-full min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {['manhã', 'manhã e tarde', 'final da tarde'].map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setOpTempo(t)}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors ${
                            opTempo.toLowerCase() === t
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : 'border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:border-emerald-500'
                          }`}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {(kind === 'trato' || kind === 'aplicacao_insumo' || kind === 'colheita_destino') && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {renderSectorSelector(true)}
                  {kind === 'colheita_destino' && (
                    <div>
                      <label className="block text-xs font-semibold text-stone-600 dark:text-stone-300 mb-1.5">
                        Canteiro / Origem (opcional)
                      </label>
                      <input
                        type="text"
                        value={numeroCanteiro}
                        onChange={(e) => setNumeroCanteiro(e.target.value)}
                        maxLength={SCHEMA_LIMITS.NUMERO_CANTEIRO_MAX}
                        placeholder="Ex.: Canteiro 2 e 3"
                        className="w-full min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>
                  )}
                </div>
              )}

              {(kind === 'compra_insumo' || kind === 'novo_insumo' || kind === 'colheita_destino') && (
                <div>
                  <label className="block text-xs font-semibold text-stone-600 dark:text-stone-300 mb-1.5">
                    {kind === 'colheita_destino'
                      ? 'Cliente / Localidade de Venda (padronizado)'
                      : 'Fornecedor / Loja (padronizado)'}
                  </label>
                  <input
                    type="text"
                    list={kind === 'colheita_destino' ? 'qe-localidades' : 'qe-fornecedores'}
                    value={opCounterparty}
                    onChange={(e) => setOpCounterparty(e.target.value)}
                    maxLength={SCHEMA_LIMITS.PROCEDENCIA_MAX}
                    placeholder={
                      kind === 'colheita_destino'
                        ? 'Ex.: Amuagro, Prefeitura Cornélio, Feira de Sábado...'
                        : 'Ex.: Agropecuária Central, Cooperativa...'
                    }
                    className="w-full min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                  {kind === 'colheita_destino' && catalog.localidades.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {catalog.localidades.slice(0, 10).map((loc) => (
                        <button
                          key={loc}
                          type="button"
                          onClick={() => setOpCounterparty(loc)}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors ${
                            opCounterparty.toLowerCase() === loc.toLowerCase()
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : 'border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:border-emerald-500'
                          }`}
                        >
                          {loc}
                        </button>
                      ))}
                    </div>
                  )}
                  {kind === 'compra_insumo' && catalog.fornecedores.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {catalog.fornecedores.slice(0, 8).map((forn) => (
                        <button
                          key={forn}
                          type="button"
                          onClick={() => setOpCounterparty(forn)}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors ${
                            opCounterparty.toLowerCase() === forn.toLowerCase()
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : 'border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:border-emerald-500'
                          }`}
                        >
                          {forn}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <datalist id="qe-culturas">
                {catalog.culturas.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
              <datalist id="qe-insumos">
                {catalog.insumos.map((i) => (
                  <option key={i} value={i} />
                ))}
              </datalist>
              <datalist id="qe-localidades">
                {catalog.localidades.map((l) => (
                  <option key={l} value={l} />
                ))}
              </datalist>
              <datalist id="qe-fornecedores">
                {catalog.fornecedores.map((f) => (
                  <option key={f} value={f} />
                ))}
              </datalist>
              <datalist id="qe-tratos">
                {catalog.tratos.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
              <datalist id="qe-crop-plots">
                {catalog.cropPlots.map((cp) => (
                  <option key={cp} value={cp} />
                ))}
              </datalist>

              {(kind === 'compra_insumo' || kind === 'novo_insumo') && !editingOperation && (
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/60 dark:bg-emerald-950/20 p-3.5 space-y-3">
                  {kind === 'compra_insumo' ? (
                    <label className="flex items-center gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={syncToStock}
                        onChange={(e) => setSyncToStock(e.target.checked)}
                        className="h-5 w-5 rounded accent-emerald-700"
                      />
                      <div>
                        <p className="text-xs font-bold text-stone-900 dark:text-stone-100">
                          Enviar automaticamente para o Estoque
                        </p>
                        <p className="text-[11px] text-stone-600 dark:text-stone-400">
                          Soma essa quantidade no saldo do insumo (ou cria um item novo)
                        </p>
                      </div>
                    </label>
                  ) : (
                    <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                      Este insumo será adicionado diretamente na aba Estoque.
                    </p>
                  )}

                  {(syncToStock || kind === 'novo_insumo') && !selectedInventoryId && (
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                        Alerta de estoque mínimo ({opUnit})
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={minStockQty}
                        onChange={(e) => setMinStockQty(e.target.value)}
                        className="w-40 min-h-[38px] rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 text-xs font-mono-num"
                      />
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {/* Responsável & Observações */}
          <div className="space-y-3 pt-2 border-t border-stone-200 dark:border-stone-800">
            <div>
              <label className="block text-xs font-semibold text-stone-600 dark:text-stone-300 mb-1.5">
                Responsável
              </label>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {RESPONSAVEL_PRESETS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setResponsavel(r)}
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                      responsavel.toLowerCase() === r.toLowerCase()
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-stone-50 dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={responsavel}
                onChange={(e) => setResponsavel(e.target.value)}
                maxLength={SCHEMA_LIMITS.RESPONSAVEL_MAX}
                placeholder="Nome do responsável"
                className="w-full min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-600 dark:text-stone-300 mb-1.5">
                Observações / Detalhes
              </label>
              <textarea
                rows={2}
                value={observacoes}
                onChange={(e) => setObservacoes(e.target.value)}
                maxLength={SCHEMA_LIMITS.OBSERVACOES_MAX}
                placeholder="Dosagem, calda, qualidade da colheita ou observações..."
                className="w-full rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
          </div>

          <div className="sticky bottom-0 pt-3 pb-2 pb-safe bg-white dark:bg-[#141b17] border-t border-stone-200 dark:border-stone-800 flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="min-h-[48px] px-4 rounded-xl border border-stone-200 dark:border-stone-700 text-sm font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 min-h-[48px] flex items-center justify-center gap-2 rounded-xl bg-emerald-700 text-sm font-semibold text-white hover:bg-emerald-800 transition-colors disabled:opacity-60"
            >
              <Check className="h-4 w-4" />
              <span>{saving ? 'Salvando...' : isEditing ? 'Salvar Alterações' : 'Salvar Registro'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
