import React, { useMemo, useState } from 'react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Download, Filter, Printer, RotateCcw, Search } from 'lucide-react';
import { FarmOperation, FieldEntry, FieldSector, InventoryItem } from '../types/caderno';

interface ReportsViewProps {
  entries: FieldEntry[];
  operations: FarmOperation[];
  inventory?: InventoryItem[];
  sectors?: FieldSector[];
  onNotify: (msg: string) => void;
}

type DateScope = 'day' | '7days' | 'month' | 'custom' | 'all';
type ReportKind =
  | 'todos'
  | 'plantio'
  | 'compra_insumo'
  | 'trato'
  | 'aplicacao_insumo'
  | 'colheita_destino'
  | 'venda';

const REPORT_KIND_OPTIONS: { id: ReportKind; label: string }[] = [
  { id: 'todos', label: 'Consolidado (5 abas)' },
  { id: 'plantio', label: '1 - Plantios' },
  { id: 'compra_insumo', label: '2 - Compras de Insumos' },
  { id: 'trato', label: '3 - Tratos Culturais' },
  { id: 'aplicacao_insumo', label: '4 - Aplicações / Pulverizações' },
  { id: 'colheita_destino', label: '5 - Colheita / Destino' },
  { id: 'venda', label: 'Vendas' },
];

const BRL = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

function formatDateBR(dateStr: string): string {
  if (!dateStr) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return dateStr;
}

function dedupeJoin(parts: (string | undefined)[]): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of parts) {
    const clean = (p || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }
  return out.join(' · ');
}

function normalizeText(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  entries,
  operations,
  inventory = [],
  sectors = [],
  onNotify,
}) => {
  const todayIso = new Date().toISOString().slice(0, 10);
  const [selectedDate, setSelectedDate] = useState(todayIso);
  const [customStartDate, setCustomStartDate] = useState(`${todayIso.slice(0, 7)}-01`);
  const [customEndDate, setCustomEndDate] = useState(todayIso);
  const [scope, setScope] = useState<DateScope>('month');
  const [reportKind, setReportKind] = useState<ReportKind>('todos');
  const [searchQuery, setSearchQuery] = useState('');
  const [culturaFilter, setCulturaFilter] = useState('');
  const [variedadeFilter, setVariedadeFilter] = useState('');
  const [talhaoFilter, setTalhaoFilter] = useState('');
  const [localidadeFilter, setLocalidadeFilter] = useState('');
  const [insumoFilter, setInsumoFilter] = useState('');

  const hasActiveFilters = Boolean(
    reportKind !== 'todos' ||
      searchQuery ||
      culturaFilter ||
      variedadeFilter ||
      talhaoFilter ||
      localidadeFilter ||
      insumoFilter
  );

  const clearFilters = () => {
    setReportKind('todos');
    setSearchQuery('');
    setCulturaFilter('');
    setVariedadeFilter('');
    setTalhaoFilter('');
    setLocalidadeFilter('');
    setInsumoFilter('');
  };

  const filterOptions = useMemo(() => {
    const culturas = new Set<string>();
    const variedades = new Set<string>();
    const talhoes = new Set<string>();
    const localidades = new Set<string>();
    const insumos = new Set<string>();

    for (const s of sectors) {
      if (s.name?.trim()) talhoes.add(s.name.trim());
    }

    for (const e of entries) {
      if (e.cultura?.trim()) {
        const c = e.cultura.trim();
        culturas.add(c);
        const parts = c.split(/\s+/);
        if (parts.length > 1) {
          variedades.add(parts.slice(1).join(' '));
        }
      }
      if (e.procedencia?.trim()) variedades.add(e.procedencia.trim());
      if (e.setor?.trim()) talhoes.add(e.setor.trim());
    }

    for (const inv of inventory) {
      if (inv.name?.trim()) insumos.add(inv.name.trim());
    }

    for (const op of operations) {
      if (op.sector?.trim()) talhoes.add(op.sector.trim());
      if (op.operationType === 'colheita_destino' || op.operationType === 'venda') {
        if (op.cropPlot?.trim()) culturas.add(op.cropPlot.trim());
        else if (op.title?.trim()) culturas.add(op.title.trim());
        if (op.counterparty?.trim()) localidades.add(op.counterparty.trim());
        if (op.category?.trim()) localidades.add(op.category.trim());
      } else if (op.operationType === 'compra_insumo' || op.operationType === 'aplicacao_insumo') {
        if (op.title?.trim()) insumos.add(op.title.trim());
      }
    }

    const sortPt = (a: string, b: string) => a.localeCompare(b, 'pt-BR');
    return {
      culturas: Array.from(culturas).sort(sortPt),
      variedades: Array.from(variedades).sort(sortPt),
      talhoes: Array.from(talhoes).sort(sortPt),
      localidades: Array.from(localidades).sort(sortPt),
      insumos: Array.from(insumos).sort(sortPt),
    };
  }, [entries, operations, inventory, sectors]);

  const inRange = (dateStr: string) => {
    if (scope === 'all') return true;
    if (scope === 'day') return dateStr === selectedDate;
    if (scope === 'month') return dateStr.startsWith(selectedDate.slice(0, 7));
    if (scope === 'custom') {
      if (customStartDate && dateStr < customStartDate) return false;
      if (customEndDate && dateStr > customEndDate) return false;
      return true;
    }
    const end = new Date(`${selectedDate}T23:59:59`);
    const start = new Date(end.getTime() - 6 * 86400000);
    const startIso = start.toISOString().slice(0, 10);
    return dateStr >= startIso && dateStr <= selectedDate;
  };

  const reportEntries = useMemo(() => {
    if (reportKind !== 'todos' && reportKind !== 'plantio') return [];

    const qSearch = normalizeText(searchQuery);
    const qCultura = normalizeText(culturaFilter);
    const qVariedade = normalizeText(variedadeFilter);
    const qTalhao = normalizeText(talhaoFilter);
    const qLocalidade = normalizeText(localidadeFilter);
    const qInsumo = normalizeText(insumoFilter);

    return entries.filter((e) => {
      if (!inRange(e.dataPlantio)) return false;
      if (qLocalidade) return false;
      if (
        qInsumo &&
        ![e.observacoes, e.procedencia].some((v) => normalizeText(v || '').includes(qInsumo))
      ) {
        return false;
      }
      if (
        qSearch &&
        ![
          e.cultura,
          e.tipoLocal,
          e.setor,
          e.numeroCanteiro,
          e.procedencia,
          e.responsavel,
          e.observacoes,
        ].some((v) => normalizeText(v || '').includes(qSearch))
      ) {
        return false;
      }
      if (qCultura && !normalizeText(e.cultura || '').includes(qCultura)) return false;
      if (
        qVariedade &&
        ![e.cultura, e.procedencia, e.observacoes].some((v) =>
          normalizeText(v || '').includes(qVariedade)
        )
      ) {
        return false;
      }
      if (
        qTalhao &&
        ![e.setor, e.tipoLocal, e.numeroCanteiro].some((v) =>
          normalizeText(v || '').includes(qTalhao)
        )
      ) {
        return false;
      }
      return true;
    });
  }, [
    entries,
    scope,
    selectedDate,
    customStartDate,
    customEndDate,
    reportKind,
    searchQuery,
    culturaFilter,
    variedadeFilter,
    talhaoFilter,
    localidadeFilter,
    insumoFilter,
  ]);

  const reportOps = useMemo(() => {
    if (reportKind === 'plantio') return [];

    const qSearch = normalizeText(searchQuery);
    const qCultura = normalizeText(culturaFilter);
    const qVariedade = normalizeText(variedadeFilter);
    const qTalhao = normalizeText(talhaoFilter);
    const qLocalidade = normalizeText(localidadeFilter);
    const qInsumo = normalizeText(insumoFilter);

    return operations.filter((o) => {
      if (o.operationType === 'uso_insumo' || !inRange(o.date)) return false;

      if (reportKind === 'compra_insumo' && o.operationType !== 'compra_insumo') return false;
      if (reportKind === 'trato' && o.operationType !== 'trato') return false;
      if (reportKind === 'aplicacao_insumo' && o.operationType !== 'aplicacao_insumo') return false;
      if (
        reportKind === 'colheita_destino' &&
        o.operationType !== 'colheita_destino' &&
        o.operationType !== 'venda'
      ) {
        return false;
      }
      if (reportKind === 'venda') {
        const isHarvestOrSale =
          o.operationType === 'colheita_destino' || o.operationType === 'venda';
        const isNonSaleCategory = /consumo|doa[cç][aã]o|perda|composto/i.test(o.category || '');
        const hasSaleSignal =
          o.operationType === 'venda' ||
          (o.totalValue !== undefined && o.totalValue > 0) ||
          (!isNonSaleCategory && Boolean(o.counterparty || o.category));
        if (!isHarvestOrSale || !hasSaleSignal) return false;
      }

      if (
        qSearch &&
        ![
          o.title,
          o.cropPlot,
          o.category,
          o.counterparty,
          o.sector,
          o.canteiro,
          o.tempo,
          o.responsible,
          o.notes,
        ].some((v) => normalizeText(v || '').includes(qSearch))
      ) {
        return false;
      }

      if (qLocalidade) {
        const isSale = o.operationType === 'colheita_destino' || o.operationType === 'venda';
        if (!isSale) return false;
        const matchesLoc = [o.counterparty, o.category, o.sector, o.notes].some((v) =>
          normalizeText(v || '').includes(qLocalidade)
        );
        if (!matchesLoc) return false;
      }

      if (qInsumo) {
        const isInsumoOp =
          o.operationType === 'compra_insumo' || o.operationType === 'aplicacao_insumo';
        if (!isInsumoOp) return false;
        const matchesInsumo = [o.title, o.category, o.notes].some((v) =>
          normalizeText(v || '').includes(qInsumo)
        );
        if (!matchesInsumo) return false;
      }

      if (qCultura) {
        if (o.operationType === 'compra_insumo') return false;
        const matchesCultura = [o.cropPlot, o.title, o.notes].some((v) =>
          normalizeText(v || '').includes(qCultura)
        );
        if (!matchesCultura) return false;
      }

      if (qVariedade) {
        if (o.operationType === 'compra_insumo') return false;
        const matchesVar = [o.cropPlot, o.title, o.notes].some((v) =>
          normalizeText(v || '').includes(qVariedade)
        );
        if (!matchesVar) return false;
      }

      if (qTalhao) {
        const matchesTalhao = [o.sector, o.canteiro, o.cropPlot, o.notes].some((v) =>
          normalizeText(v || '').includes(qTalhao)
        );
        if (!matchesTalhao) return false;
      }

      return true;
    });
  }, [
    operations,
    scope,
    selectedDate,
    customStartDate,
    customEndDate,
    reportKind,
    searchQuery,
    culturaFilter,
    variedadeFilter,
    talhaoFilter,
    localidadeFilter,
    insumoFilter,
  ]);

  const breakdown = useMemo(() => {
    const bySetor = new Map<string, number>();
    const byCultura = new Map<string, number>();
    const vendasPorLocalidade = new Map<string, { count: number; total: number }>();
    let vendasTotal = 0;
    let vendasCount = 0;
    let comprasTotal = 0;
    let comprasCount = 0;
    let tratosCount = 0;

    for (const item of reportEntries) {
      const s = item.setor ? item.setor : 'Sem setor';
      bySetor.set(s, (bySetor.get(s) || 0) + 1);
      byCultura.set(item.cultura, (byCultura.get(item.cultura) || 0) + 1);
    }

    for (const op of reportOps) {
      if (op.operationType === 'colheita_destino' || op.operationType === 'venda') {
        vendasCount += 1;
        const val = op.totalValue || 0;
        vendasTotal += val;
        const loc = dedupeJoin([op.counterparty, op.category]) || 'Sem localidade';
        const prev = vendasPorLocalidade.get(loc) || { count: 0, total: 0 };
        vendasPorLocalidade.set(loc, { count: prev.count + 1, total: prev.total + val });
      } else if (op.operationType === 'compra_insumo') {
        comprasCount += 1;
        comprasTotal += op.totalValue || 0;
      } else if (op.operationType === 'trato' || op.operationType === 'aplicacao_insumo') {
        tratosCount += 1;
      }
    }

    return {
      bySetor: Array.from(bySetor.entries()).sort((a, b) => b[1] - a[1]),
      byCultura: Array.from(byCultura.entries()).sort((a, b) => b[1] - a[1]),
      vendasByLocalidade: Array.from(vendasPorLocalidade.entries()).sort(
        (a, b) => b[1].total - a[1].total || b[1].count - a[1].count
      ),
      vendasTotal,
      vendasCount,
      comprasTotal,
      comprasCount,
      tratosCount,
    };
  }, [reportEntries, reportOps]);

  const getOperationTypeLabel = (op: FarmOperation) => {
    if (op.operationType === 'compra_insumo') return '2 - Compra de Insumo';
    if (op.operationType === 'trato') return '3 - Trato Cultural';
    if (op.operationType === 'aplicacao_insumo') return '4 - Aplicação de Insumo';
    if (op.operationType === 'colheita_destino' || op.operationType === 'venda') {
      return '5 - Colheita / Destino';
    }
    return 'Registro';
  };

  const operationsTable = useMemo(() => {
    const qtyLabel = (op: FarmOperation) =>
      op.quantityText || `${op.quantity} ${op.unit}`.trim();
    const descLabel = (op: FarmOperation) =>
      op.cropPlot && op.cropPlot !== op.title ? `${op.title} (${op.cropPlot})` : op.title;

    if (reportKind === 'compra_insumo') {
      return {
        title: `2 - Compras de Insumos (${reportOps.length})`,
        headers: ['Data', 'Insumo', 'Qtd.', 'Finalidade / Categoria', 'Fornecedor / Procedência', 'Valor'],
        rows: reportOps.map((op) => [
          formatDateBR(op.date),
          op.title,
          qtyLabel(op),
          op.category || '—',
          op.counterparty || '—',
          op.totalValue ? BRL.format(op.totalValue) : '—',
        ]),
        foot: ['Total em Compras', `${reportOps.length} itens`, '', '', '', BRL.format(breakdown.comprasTotal)],
      };
    }

    if (reportKind === 'trato') {
      return {
        title: `3 - Tratos Culturais (${reportOps.length})`,
        headers: ['Data', 'Serviço / Trato', 'Cultura e Talhão', 'Tempo', 'Área / Canteiro', 'Responsável'],
        rows: reportOps.map((op) => [
          formatDateBR(op.date),
          op.title,
          op.cropPlot || '—',
          op.tempo || '—',
          dedupeJoin([op.sector, op.canteiro]) || '—',
          op.responsible || '—',
        ]),
        foot: ['Total de Tratos', `${reportOps.length} registros`, '', '', '', ''],
      };
    }

    if (reportKind === 'aplicacao_insumo') {
      return {
        title: `4 - Aplicações de Insumos / Pulverizações (${reportOps.length})`,
        headers: ['Data', 'Insumo Aplicado', 'Qtd. / Dose', 'Cultura e Talhão', 'Finalidade', 'Tempo', 'Responsável'],
        rows: reportOps.map((op) => [
          formatDateBR(op.date),
          op.title,
          qtyLabel(op),
          op.cropPlot || '—',
          op.category || '—',
          op.tempo || '—',
          op.responsible || '—',
        ]),
        foot: ['Total de Aplicações', `${reportOps.length} registros`, '', '', '', '', ''],
      };
    }

    if (reportKind === 'colheita_destino' || reportKind === 'venda') {
      return {
        title:
          reportKind === 'venda'
            ? `Vendas Registradas (${reportOps.length})`
            : `5 - Colheita / Destino (${reportOps.length})`,
        headers: ['Data', 'Cultura / Produto', 'Qtd.', 'Destino / Localidade', 'Valor'],
        rows: reportOps.map((op) => [
          formatDateBR(op.date),
          descLabel(op),
          qtyLabel(op),
          dedupeJoin([op.counterparty, op.category, op.sector]) || '—',
          op.totalValue ? BRL.format(op.totalValue) : '—',
        ]),
        foot: [
          'Total Geral',
          `${reportOps.length} lançamentos`,
          '',
          localidadeFilter ? `Local: ${localidadeFilter}` : 'Todas localidades',
          BRL.format(breakdown.vendasTotal),
        ],
      };
    }

    return {
      title: `Compras, Tratos, Aplicações e Colheita / Destino (${reportOps.length})`,
      headers: ['Aba / Tipo', 'Data', 'Descrição', 'Qtd.', 'Valor', 'Destino / Forn. / Setor'],
      rows: reportOps.map((op) => [
        getOperationTypeLabel(op),
        formatDateBR(op.date),
        descLabel(op),
        qtyLabel(op),
        op.totalValue ? BRL.format(op.totalValue) : '—',
        dedupeJoin([op.category, op.counterparty, op.sector]) || '—',
      ]),
      foot: [
        'Auto-Soma Período',
        `${reportOps.length} reg.`,
        `Vendas: ${BRL.format(breakdown.vendasTotal)}`,
        `Compras: ${BRL.format(breakdown.comprasTotal)}`,
        `Saldo: ${BRL.format(breakdown.vendasTotal - breakdown.comprasTotal)}`,
        '',
      ],
    };
  }, [reportKind, reportOps, breakdown.comprasTotal, breakdown.vendasTotal, localidadeFilter]);

  const handleDownloadCsv = () => {
    const headers = [
      'Aba / Tipo',
      'Data',
      'Cultura / Item',
      'Local / Categoria / Destino',
      'Setor',
      'Nº Canteiro',
      'Quantidade',
      'Valor (R$)',
      'Procedência / Cliente / Fornecedor',
      'Responsável',
      'Status',
      'Observações',
    ];
    const escapeCsv = (val: string) => `"${(val || '').replace(/"/g, '""')}"`;

    const entryRows = reportEntries.map((e) =>
      [
        '1 - Controle de Plantio',
        formatDateBR(e.dataPlantio),
        e.cultura,
        e.tipoLocal,
        e.setor,
        e.numeroCanteiro,
        e.quantidade,
        '',
        e.procedencia,
        e.responsavel,
        e.status,
        e.observacoes || '',
      ]
        .map(escapeCsv)
        .join(',')
    );

    const opRows = reportOps.map((o) =>
      [
        getOperationTypeLabel(o),
        formatDateBR(o.date),
        o.cropPlot && o.cropPlot !== o.title ? `${o.title} (${o.cropPlot})` : o.title,
        dedupeJoin([o.category, o.tempo]),
        o.sector || '',
        o.canteiro || '',
        o.quantityText || `${o.quantity} ${o.unit}`,
        o.totalValue !== undefined ? String(o.totalValue) : '',
        o.counterparty || '',
        o.responsible || '',
        o.status,
        o.notes || '',
      ]
        .map(escapeCsv)
        .join(',')
    );

    const csvContent = '\uFEFF' + [headers.join(','), ...entryRows, ...opRows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `relatorio-agrocaderno-${formatDateBR(selectedDate).replace(/\//g, '-')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Relatório completo CSV exportado.');
  };

  const handleDownloadPdf = () => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const scopeLabels: Record<DateScope, string> = {
      day: `Dia (${formatDateBR(selectedDate)})`,
      '7days': `Últimos 7 dias (até ${formatDateBR(selectedDate)})`,
      month: `Mês (${selectedDate.slice(5, 7)}/${selectedDate.slice(0, 4)})`,
      custom: `Personalizado (${formatDateBR(customStartDate)} a ${formatDateBR(customEndDate)})`,
      all: 'Todo o período',
    };
    const kindLabel =
      REPORT_KIND_OPTIONS.find((k) => k.id === reportKind)?.label || 'Consolidado';

    doc.setFontSize(14);
    doc.setTextColor(22, 101, 52);
    doc.text(`AgroCaderno — Relatório: ${kindLabel}`, 14, 16);

    doc.setFontSize(9.5);
    doc.setTextColor(80, 80, 80);
    doc.text(
      `Período: ${scopeLabels[scope]}   |   Gerado em: ${new Date().toLocaleString('pt-BR')}`,
      14,
      22
    );

    const activeFilterLabels = [
      searchQuery && `Busca: ${searchQuery}`,
      culturaFilter && `Cultura: ${culturaFilter}`,
      variedadeFilter && `Variedade: ${variedadeFilter}`,
      talhaoFilter && `Talhão: ${talhaoFilter}`,
      localidadeFilter && `Localidade: ${localidadeFilter}`,
      insumoFilter && `Insumo: ${insumoFilter}`,
    ].filter(Boolean);

    let cursorY = 28;
    if (activeFilterLabels.length > 0) {
      doc.setFontSize(8.5);
      doc.text(`Filtros: ${activeFilterLabels.join(' · ')}`, 14, cursorY);
      cursorY += 6;
    }

    autoTable(doc, {
      startY: cursorY,
      head: [['Plantios', 'Colheitas / Vendas', 'Compras (Insumos)', 'Tratos & Aplicações']],
      body: [
        [
          `${reportEntries.length} (${breakdown.byCultura.length} culturas)`,
          `${breakdown.vendasCount} (${BRL.format(breakdown.vendasTotal)})`,
          `${breakdown.comprasCount} (${BRL.format(breakdown.comprasTotal)})`,
          `${breakdown.tratosCount}`,
        ],
      ],
      theme: 'grid',
      headStyles: { fillColor: [22, 101, 52], fontSize: 8.5 },
      styles: { fontSize: 8.5, cellPadding: 2.5 },
    });

    cursorY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || cursorY) + 8;

    if (reportOps.length > 0) {
      doc.setFontSize(11);
      doc.setTextColor(30, 30, 30);
      doc.text(operationsTable.title, 14, cursorY);

      autoTable(doc, {
        startY: cursorY + 3,
        head: [operationsTable.headers],
        body: operationsTable.rows,
        foot: operationsTable.foot ? [operationsTable.foot] : undefined,
        theme: 'striped',
        headStyles: { fillColor: [22, 101, 52], fontSize: 8 },
        footStyles: { fillColor: [236, 253, 245], textColor: [22, 101, 52], fontStyle: 'bold', fontSize: 8 },
        styles: { fontSize: 7.5, cellPadding: 2 },
      });

      cursorY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || cursorY) + 8;
    }

    if (breakdown.vendasByLocalidade.length > 0) {
      if (cursorY > 245) {
        doc.addPage();
        cursorY = 16;
      }
      doc.setFontSize(11);
      doc.setTextColor(30, 30, 30);
      doc.text('Auto-Soma de Vendas por Localidade', 14, cursorY);

      autoTable(doc, {
        startY: cursorY + 3,
        head: [['Localidade / Destino', 'Qtd. Lançamentos', 'Total Vendido']],
        body: breakdown.vendasByLocalidade.map(([loc, info]) => [
          loc,
          String(info.count),
          BRL.format(info.total),
        ]),
        foot: [['Total Geral', String(breakdown.vendasCount), BRL.format(breakdown.vendasTotal)]],
        theme: 'striped',
        headStyles: { fillColor: [22, 101, 52], fontSize: 8 },
        footStyles: { fillColor: [236, 253, 245], textColor: [22, 101, 52], fontStyle: 'bold', fontSize: 8 },
        styles: { fontSize: 8, cellPadding: 2 },
      });

      cursorY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || cursorY) + 8;
    }

    if (reportEntries.length > 0) {
      if (cursorY > 255) {
        doc.addPage();
        cursorY = 16;
      }
      doc.setFontSize(11);
      doc.setTextColor(30, 30, 30);
      doc.text(`1 - Plantios Registrados (${reportEntries.length})`, 14, cursorY);

      autoTable(doc, {
        startY: cursorY + 3,
        head: [['Data', 'Cultura', 'Local', 'Qtd.', 'Procedência', 'Responsável']],
        body: reportEntries.map((item) => [
          formatDateBR(item.dataPlantio),
          item.cultura,
          dedupeJoin([
            item.tipoLocal,
            item.setor,
            item.numeroCanteiro ? `Nº ${item.numeroCanteiro}` : '',
          ]) || '—',
          item.quantidade || '—',
          item.procedencia || '—',
          item.responsavel || '—',
        ]),
        theme: 'striped',
        headStyles: { fillColor: [22, 101, 52], fontSize: 8 },
        styles: { fontSize: 7.5, cellPadding: 2 },
      });
    }

    doc.save(`relatorio-agrocaderno-${formatDateBR(selectedDate).replace(/\//g, '-')}.pdf`);
    onNotify('Relatório PDF salvo com sucesso.');
  };

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-stone-900 dark:text-stone-100">
              Relatórios de Produção, Insumos e Colheita
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Consolidado das 5 abas: plantios, compras, tratos, aplicações e colheita / destino
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 no-print">
            {scope === 'custom' ? (
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-stone-600 dark:text-stone-300">
                  <span>De</span>
                  <input
                    type="date"
                    value={customStartDate}
                    onChange={(e) => setCustomStartDate(e.target.value)}
                    className="min-h-[42px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 text-xs font-mono-num"
                  />
                </label>
                <label className="flex items-center gap-1.5 text-xs font-semibold text-stone-600 dark:text-stone-300">
                  <span>Até</span>
                  <input
                    type="date"
                    value={customEndDate}
                    onChange={(e) => setCustomEndDate(e.target.value)}
                    className="min-h-[42px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 text-xs font-mono-num"
                  />
                </label>
              </div>
            ) : (
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="min-h-[42px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 text-xs font-mono-num"
              />
            )}
            <div
              className="flex flex-wrap sm:inline-flex items-center gap-1 rounded-xl bg-stone-100 dark:bg-stone-900 p-1"
              role="tablist"
              aria-label="Período do relatório"
            >
              {(
                [
                  ['day', 'Dia'],
                  ['7days', '7 dias'],
                  ['month', 'Mês'],
                  ['custom', 'Personalizado'],
                  ['all', 'Tudo'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={scope === key}
                  onClick={() => setScope(key)}
                  className={`min-h-[36px] px-2.5 sm:px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap text-center ${
                    scope === key
                      ? 'bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 shadow-xs'
                      : 'text-stone-600 dark:text-stone-400'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 sm:flex items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadCsv}
                className="min-h-[42px] px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 inline-flex items-center justify-center gap-1.5"
              >
                <Download className="h-4 w-4" />
                Exportar CSV
              </button>
              <button
                type="button"
                onClick={handleDownloadPdf}
                className="min-h-[42px] px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 inline-flex items-center justify-center gap-1.5"
              >
                <Printer className="h-4 w-4" />
                Imprimir / PDF
              </button>
            </div>
          </div>
        </div>

        {/* Filtros Avançados */}
        <div className="pt-3 border-t border-stone-200 dark:border-stone-800 space-y-3 no-print">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-700 dark:text-stone-300">
              <Filter className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
              <span>Filtros do Relatório</span>
            </div>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1"
              >
                <RotateCcw className="h-3 w-3" />
                Limpar filtros
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Tipo de relatório">
            {REPORT_KIND_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={reportKind === opt.id}
                onClick={() => setReportKind(opt.id)}
                className={`min-h-[34px] px-3 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap ${
                  reportKind === opt.id
                    ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                    : 'bg-stone-50 dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-emerald-500'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="h-3.5 w-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Pesquisar por descrição, cultura, insumo, destino, responsável..."
              className="w-full min-h-[38px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 pl-8 pr-3 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-stone-500 dark:text-stone-400 mb-1">
                Cultura
              </label>
              <input
                type="text"
                list="relatorio-culturas"
                value={culturaFilter}
                onChange={(e) => setCulturaFilter(e.target.value)}
                placeholder="Todas as culturas"
                className="w-full min-h-[38px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
              <datalist id="relatorio-culturas">
                {filterOptions.culturas.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-stone-500 dark:text-stone-400 mb-1">
                Variedade de Cultura
              </label>
              <input
                type="text"
                list="relatorio-variedades"
                value={variedadeFilter}
                onChange={(e) => setVariedadeFilter(e.target.value)}
                placeholder="Todas as variedades"
                className="w-full min-h-[38px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
              <datalist id="relatorio-variedades">
                {filterOptions.variedades.map((v) => (
                  <option key={v} value={v} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-stone-500 dark:text-stone-400 mb-1">
                Talhão / Setor
              </label>
              <input
                type="text"
                list="relatorio-talhoes"
                value={talhaoFilter}
                onChange={(e) => setTalhaoFilter(e.target.value)}
                placeholder="Todos os talhões"
                className="w-full min-h-[38px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
              <datalist id="relatorio-talhoes">
                {filterOptions.talhoes.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-stone-500 dark:text-stone-400 mb-1">
                Localidade de Venda
              </label>
              <input
                type="text"
                list="relatorio-localidades"
                value={localidadeFilter}
                onChange={(e) => setLocalidadeFilter(e.target.value)}
                placeholder="Todas as localidades"
                className="w-full min-h-[38px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
              <datalist id="relatorio-localidades">
                {filterOptions.localidades.map((l) => (
                  <option key={l} value={l} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-stone-500 dark:text-stone-400 mb-1">
                Compra / Uso por Insumo
              </label>
              <input
                type="text"
                list="relatorio-insumos"
                value={insumoFilter}
                onChange={(e) => setInsumoFilter(e.target.value)}
                placeholder="Todos os insumos"
                className="w-full min-h-[38px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
              <datalist id="relatorio-insumos">
                {filterOptions.insumos.map((i) => (
                  <option key={i} value={i} />
                ))}
              </datalist>
            </div>
          </div>
        </div>

        {/* Resumo Financeiro e Operacional */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-stone-200 dark:border-stone-800">
          <div className="p-4 rounded-xl bg-stone-50 dark:bg-stone-900/50">
            <p className="text-xs font-semibold text-stone-500 dark:text-stone-400">
              Plantios no Período
            </p>
            <p className="mt-1 text-2xl font-bold font-mono-num">{reportEntries.length}</p>
            <p className="mt-1 text-[11px] text-stone-500">
              {breakdown.byCultura.length} culturas
            </p>
          </div>

          <div className="p-4 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20">
            <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              Colheitas / Vendas ({breakdown.vendasCount})
            </p>
            <p className="mt-1 text-xl sm:text-2xl font-bold font-mono-num text-emerald-800 dark:text-emerald-300 truncate">
              {BRL.format(breakdown.vendasTotal)}
            </p>
            <p className="mt-1 text-[11px] text-stone-500">Valor registrado</p>
          </div>

          <div className="p-4 rounded-xl bg-sky-50/60 dark:bg-sky-950/20">
            <p className="text-xs font-semibold text-sky-700 dark:text-sky-400">
              Compras ({breakdown.comprasCount})
            </p>
            <p className="mt-1 text-xl sm:text-2xl font-bold font-mono-num text-stone-900 dark:text-stone-100 truncate">
              {BRL.format(breakdown.comprasTotal)}
            </p>
            <p className="mt-1 text-[11px] text-stone-500">Gastos com insumos</p>
          </div>

          <div className="p-4 rounded-xl bg-amber-50/60 dark:bg-amber-950/20">
            <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">
              Tratos &amp; Aplicações
            </p>
            <p className="mt-1 text-2xl font-bold font-mono-num">{breakdown.tratosCount}</p>
            <p className="mt-1 text-[11px] text-stone-500">Manejos e aplicações no período</p>
          </div>
        </div>

        {/* Lista de Operações no Período */}
        {reportOps.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
              {operationsTable.title}
            </h3>
            <div className="md:hidden space-y-2">
              <div className="divide-y divide-stone-100 dark:divide-stone-800 border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden">
                {operationsTable.rows.map((cells, idx) => (
                  <div key={reportOps[idx]?.id || idx} className="p-3.5 space-y-1.5 bg-white dark:bg-[#141b17]">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-bold text-stone-900 dark:text-stone-100">
                        {cells[1] === formatDateBR(reportOps[idx]?.date || '') ? cells[2] : cells[1]}
                      </span>
                      <span className="text-xs font-mono-num text-stone-500 dark:text-stone-400 shrink-0">
                        {formatDateBR(reportOps[idx]?.date || '')}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-stone-600 dark:text-stone-300">
                      {operationsTable.headers.map((h, cIdx) => {
                        if (h === 'Data' || !cells[cIdx] || cells[cIdx] === '—') return null;
                        return (
                          <span key={h}>
                            <span className="text-stone-400 dark:text-stone-500">{h}:</span>{' '}
                            <strong className={h === 'Valor' ? 'font-mono-num text-emerald-700 dark:text-emerald-400' : 'font-medium'}>
                              {cells[cIdx]}
                            </strong>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
              {operationsTable.foot && (
                <div className="p-3.5 rounded-xl border border-emerald-600/30 bg-emerald-50/70 dark:bg-emerald-950/30 text-xs font-bold text-stone-900 dark:text-stone-100 flex flex-wrap items-center justify-between gap-2">
                  {operationsTable.foot.filter(Boolean).map((cell, cIdx) => (
                    <span key={cIdx} className="font-mono-num">
                      {cell}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="hidden md:block overflow-x-auto border border-stone-200 dark:border-stone-800 rounded-xl">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/40 text-xs text-stone-500">
                    {operationsTable.headers.map((h) => (
                      <th key={h} className="py-2.5 px-3 whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                  {operationsTable.rows.map((cells, idx) => (
                    <tr key={reportOps[idx]?.id || idx}>
                      {cells.map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          className={`py-2.5 px-3 ${
                            operationsTable.headers[cIdx] === 'Data'
                              ? 'font-mono-num whitespace-nowrap'
                              : operationsTable.headers[cIdx] === 'Valor'
                              ? 'font-mono-num whitespace-nowrap'
                              : cIdx <= 1
                              ? 'font-semibold'
                              : 'text-stone-600 dark:text-stone-300'
                          }`}
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
                {operationsTable.foot && (
                  <tfoot>
                    <tr className="border-t-2 border-emerald-600/30 bg-emerald-50/70 dark:bg-emerald-950/30 text-xs font-bold text-stone-900 dark:text-stone-100">
                      {operationsTable.foot.map((cell, cIdx) => (
                        <td key={cIdx} className="py-2.5 px-3 font-mono-num whitespace-nowrap">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        )}

        {breakdown.vendasByLocalidade.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
              Auto-Soma de Vendas por Localidade
            </h3>
            <div className="md:hidden divide-y divide-stone-100 dark:divide-stone-800 border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden">
              {breakdown.vendasByLocalidade.map(([loc, info]) => (
                <div key={loc} className="p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-stone-900 dark:text-stone-100 truncate">{loc}</p>
                    <p className="text-[11px] text-stone-500 font-mono-num">{info.count} lançamentos</p>
                  </div>
                  <span className="text-sm font-bold font-mono-num text-emerald-700 dark:text-emerald-400 shrink-0">
                    {BRL.format(info.total)}
                  </span>
                </div>
              ))}
              <div className="p-3 bg-emerald-50/70 dark:bg-emerald-950/30 flex items-center justify-between text-xs font-bold">
                <span>Total Geral ({breakdown.vendasCount})</span>
                <span className="font-mono-num text-emerald-800 dark:text-emerald-300">
                  {BRL.format(breakdown.vendasTotal)}
                </span>
              </div>
            </div>
            <div className="hidden md:block overflow-x-auto border border-stone-200 dark:border-stone-800 rounded-xl">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/40 text-xs text-stone-500">
                    <th className="py-2 px-3">Localidade / Destino</th>
                    <th className="py-2 px-3">Qtd. Lançamentos</th>
                    <th className="py-2 px-3">Total Vendido</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                  {breakdown.vendasByLocalidade.map(([loc, info]) => (
                    <tr key={loc}>
                      <td className="py-2 px-3 font-semibold">{loc}</td>
                      <td className="py-2 px-3 font-mono-num">{info.count}</td>
                      <td className="py-2 px-3 font-mono-num font-semibold text-emerald-700 dark:text-emerald-400">
                        {BRL.format(info.total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-emerald-600/30 bg-emerald-50/70 dark:bg-emerald-950/30 text-xs font-bold">
                    <td className="py-2 px-3">Total Geral</td>
                    <td className="py-2 px-3 font-mono-num">{breakdown.vendasCount}</td>
                    <td className="py-2 px-3 font-mono-num text-emerald-800 dark:text-emerald-300">
                      {BRL.format(breakdown.vendasTotal)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        )}

        {/* Lista de Plantios no Período */}
        {(reportKind === 'todos' || reportKind === 'plantio') && (
          <div className="space-y-2">
            <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
              1 - Plantios Registrados ({reportEntries.length})
            </h3>

            {reportEntries.length === 0 ? (
              <p className="text-sm text-stone-500 dark:text-stone-400 py-4 text-center">
                Nenhum plantio registrado para o período selecionado ({formatDateBR(selectedDate)}).
              </p>
            ) : (
              <>
                <div className="md:hidden divide-y divide-stone-100 dark:divide-stone-800 border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden">
                  {reportEntries.map((item) => (
                    <div key={item.id} className="p-3.5 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-stone-900 dark:text-stone-100 truncate">
                          {item.cultura}
                        </span>
                        <span className="text-xs font-mono-num text-stone-500 dark:text-stone-400 shrink-0">
                          {formatDateBR(item.dataPlantio)}
                        </span>
                      </div>
                      <p className="text-xs text-stone-600 dark:text-stone-300">
                        {item.tipoLocal}
                        {item.setor ? ` · ${item.setor}` : ''}
                        {item.numeroCanteiro ? ` · Nº ${item.numeroCanteiro}` : ''}
                      </p>
                      <p className="text-xs text-stone-500 dark:text-stone-400">
                        {item.quantidade || 'Qtd. livre'}
                        {item.procedencia ? ` · ${item.procedencia}` : ''}
                        {item.responsavel ? ` · ${item.responsavel}` : ''}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="hidden md:block overflow-x-auto border border-stone-200 dark:border-stone-800 rounded-xl">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/40 text-xs text-stone-500">
                        <th className="py-2.5 px-3">Data</th>
                        <th className="py-2.5 px-3">Cultura</th>
                        <th className="py-2.5 px-3">Local</th>
                        <th className="py-2.5 px-3">Qtd.</th>
                        <th className="py-2.5 px-3">Procedência</th>
                        <th className="py-2.5 px-3">Responsável</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                      {reportEntries.map((item) => (
                        <tr key={item.id}>
                          <td className="py-2.5 px-3 font-mono-num text-xs whitespace-nowrap">
                            {formatDateBR(item.dataPlantio)}
                          </td>
                          <td className="py-2.5 px-3 font-semibold">{item.cultura}</td>
                          <td className="py-2.5 px-3 text-stone-600 dark:text-stone-300">
                            {item.tipoLocal}
                            {item.setor ? ` · ${item.setor}` : ''}
                            {item.numeroCanteiro ? ` · Nº ${item.numeroCanteiro}` : ''}
                          </td>
                          <td className="py-2.5 px-3 text-stone-600 dark:text-stone-300">
                            {item.quantidade || '—'}
                          </td>
                          <td className="py-2.5 px-3 text-stone-500 dark:text-stone-400">
                            {item.procedencia || '—'}
                          </td>
                          <td className="py-2.5 px-3 text-stone-600 dark:text-stone-300">
                            {item.responsavel || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        )}

        {reportKind !== 'todos' && reportKind !== 'plantio' && reportOps.length === 0 && (
          <p className="text-sm text-stone-500 dark:text-stone-400 py-4 text-center">
            Nenhum registro encontrado para este relatório no período ({formatDateBR(selectedDate)}).
          </p>
        )}
      </section>
    </div>
  );
};
