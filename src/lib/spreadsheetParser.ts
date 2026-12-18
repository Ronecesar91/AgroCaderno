import * as XLSX from 'xlsx';
import { CreateEntryInput, CreateOperationInput } from './firestoreService';
import { clampStr, SCHEMA_LIMITS } from '../types/caderno';

export type SheetImportTarget =
  | 'plantio'
  | 'compra_insumo'
  | 'trato'
  | 'aplicacao_insumo'
  | 'colheita_destino';

export const SHEET_TARGET_LABELS: Record<SheetImportTarget, string> = {
  plantio: '1 - Controle de Plantio',
  compra_insumo: '2 - Compra de Insumos',
  trato: '3 - Tratos Culturais',
  aplicacao_insumo: '4 - Aplicação de Insumos',
  colheita_destino: '5 - Colheita / Destino',
};

export interface ParsedSheetTab {
  sheetName: string;
  detectedTarget: SheetImportTarget;
  entries: CreateEntryInput[];
  operations: CreateOperationInput[];
  skippedEmptyRows: number;
  minDate: string | null;
  maxDate: string | null;
  rowCount: number;
  matrix: string[][];
}

export interface ParsedWorkbookResult {
  tabs: ParsedSheetTab[];
  totalRows: number;
}

function normalizeHeader(h: string): string {
  return h
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function detectDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/, 1)[0] || '';
  let commas = 0;
  let semis = 0;
  let tabs = 0;
  let inQuotes = false;
  for (let i = 0; i < firstLine.length; i++) {
    const ch = firstLine[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes) {
      if (ch === ',') commas++;
      else if (ch === ';') semis++;
      else if (ch === '\t') tabs++;
    }
  }
  if (tabs >= commas && tabs >= semis && tabs > 0) return '\t';
  if (semis > commas) return ';';
  return ',';
}

function parseDelimitedRows(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(field.trim());
        field = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(field.trim());
        rows.push(row);
        row = [];
        field = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(field.trim());
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }

  return rows;
}

function tryParseExplicitDate(raw: string, fallbackYear?: string): string | null {
  const clean = raw.trim();
  if (!clean) return null;

  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    return clean;
  }

  const rangeMatch = clean.match(/^(\d{1,2})\s+e\s+\d{1,2}\/(\d{1,2})\/(\d{2,4})$/i);
  if (rangeMatch) {
    const day = rangeMatch[1].padStart(2, '0');
    const month = rangeMatch[2].padStart(2, '0');
    const yr = rangeMatch[3].length === 2 ? `20${rangeMatch[3]}` : rangeMatch[3];
    return `${yr}-${month}-${day}`;
  }

  const fullMatch = clean.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (fullMatch) {
    const day = fullMatch[1].padStart(2, '0');
    const month = fullMatch[2].padStart(2, '0');
    const yr = fullMatch[3].length === 2 ? `20${fullMatch[3]}` : fullMatch[3];
    return `${yr}-${month}-${day}`;
  }

  const shortMatch = clean.match(/^(\d{1,2})[/-](\d{1,2})$/);
  if (shortMatch && fallbackYear) {
    const day = shortMatch[1].padStart(2, '0');
    const month = shortMatch[2].padStart(2, '0');
    return `${fallbackYear}-${month}-${day}`;
  }

  return null;
}

function parseDateCell(
  raw: string,
  fallbackDate: string
): { isoDate: string; notePrefix?: string } {
  const clean = raw.trim();
  if (!clean) {
    return { isoDate: fallbackDate };
  }

  const explicit = tryParseExplicitDate(clean, fallbackDate.slice(0, 4));
  if (explicit) {
    const isRange = /^\d{1,2}\s+e\s+\d{1,2}\//i.test(clean);
    return isRange ? { isoDate: explicit, notePrefix: `Data original: ${clean}` } : { isoDate: explicit };
  }

  return { isoDate: fallbackDate, notePrefix: `Data original: ${clean}` };
}

function parseDecimalNumber(raw: string): number | undefined {
  const clean = raw.trim();
  if (!clean) return undefined;
  let numStr = clean.replace(/[^\d.,-]/g, '');
  if (!numStr) return undefined;
  if (numStr.includes(',') && numStr.includes('.')) {
    numStr = numStr.replace(/\./g, '').replace(',', '.');
  } else if (numStr.includes(',')) {
    numStr = numStr.replace(',', '.');
  }
  const n = Number(numStr);
  return Number.isFinite(n) ? n : undefined;
}

function parseCurrencyBRL(raw: string): number | undefined {
  const clean = raw.trim();
  if (!clean) return undefined;
  const n = parseDecimalNumber(clean);
  if (n === undefined || n < 0) return undefined;
  return Number(n.toFixed(2));
}

function parseQuantityAndUnit(
  raw: string,
  defaultUnit = 'un'
): { quantity: number; unit: string; quantityText: string } {
  const clean = raw.trim();
  if (!clean) {
    return { quantity: 1, unit: defaultUnit, quantityText: '' };
  }

  const match = clean.match(/^(\d+(?:[.,]\d+)?)\s*(.*)$/);
  if (match) {
    const qty = parseDecimalNumber(match[1]) ?? 1;
    const rest = match[2].trim();
    const unit = clampStr(rest || defaultUnit, SCHEMA_LIMITS.UNIT_MAX) || defaultUnit;
    return {
      quantity: qty,
      unit,
      quantityText: clampStr(clean, SCHEMA_LIMITS.QUANTIDADE_MAX),
    };
  }

  return {
    quantity: 1,
    unit: clampStr(clean, SCHEMA_LIMITS.UNIT_MAX) || defaultUnit,
    quantityText: clampStr(clean, SCHEMA_LIMITS.QUANTIDADE_MAX),
  };
}

function formatWorksheetCell(cell: XLSX.CellObject | undefined): string {
  if (!cell) return '';
  if (
    cell.t === 'n' &&
    typeof cell.v === 'number' &&
    cell.z &&
    XLSX.SSF.is_date(String(cell.z))
  ) {
    const parsed = XLSX.SSF.parse_date_code(cell.v);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${String(parsed.y).padStart(4, '0')}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
  }

  if (cell.t === 'd' && cell.v instanceof Date) {
    const d = cell.v;
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  }

  const formatted = cell.w ?? (cell.v != null ? String(cell.v) : '');
  return formatted.trim();
}

function sheetToStringMatrix(sheet: XLSX.WorkSheet): string[][] {
  const ref = sheet['!ref'];
  if (!ref) return [];
  const range = XLSX.utils.decode_range(ref);
  const maxRows = Math.min(range.e.r, range.s.r + 20000);
  const maxCols = Math.min(range.e.c, range.s.c + 60);

  // Propagate merged-cell values across ALL columns (dates, procedencia, cultura, destino, etc.)
  const mergedLookup = new Map<string, string>();
  const merges = sheet['!merges'] || [];
  for (const m of merges) {
    if (m.e.r < range.s.r || m.s.r > maxRows || m.e.c < range.s.c || m.s.c > maxCols) continue;
    let mergeVal = formatWorksheetCell(
      sheet[XLSX.utils.encode_cell({ r: m.s.r, c: m.s.c })] as XLSX.CellObject | undefined
    );
    if (!mergeVal) {
      const scanEndR = Math.min(m.e.r, maxRows);
      const scanEndC = Math.min(m.e.c, maxCols);
      for (let mr = m.s.r; mr <= scanEndR && !mergeVal; mr++) {
        for (let mc = m.s.c; mc <= scanEndC && !mergeVal; mc++) {
          mergeVal = formatWorksheetCell(
            sheet[XLSX.utils.encode_cell({ r: mr, c: mc })] as XLSX.CellObject | undefined
          );
        }
      }
    }
    if (mergeVal) {
      const startR = Math.max(m.s.r, range.s.r);
      const endR = Math.min(m.e.r, maxRows);
      const startC = Math.max(m.s.c, range.s.c);
      const endC = Math.min(m.e.c, maxCols);
      for (let mr = startR; mr <= endR; mr++) {
        for (let mc = startC; mc <= endC; mc++) {
          mergedLookup.set(`${mr}:${mc}`, mergeVal);
        }
      }
    }
  }

  const matrix: string[][] = [];
  for (let r = range.s.r; r <= maxRows; r++) {
    const row: string[] = [];
    for (let c = range.s.c; c <= maxCols; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = sheet[addr] as XLSX.CellObject | undefined;
      const val = formatWorksheetCell(cell) || mergedLookup.get(`${r}:${c}`) || '';
      row.push(val);
    }
    matrix.push(row);
  }
  return matrix;
}

const HEADER_KEYWORDS = [
  'data',
  'cultura',
  'rua',
  'canteiro',
  'setor',
  'quantidade',
  'procedencia',
  'responsavel',
  'insumo',
  'finalidade',
  'servico realizado',
  'tempo',
  'tamanho area',
  'unidade de medida',
  'destino',
  'preco',
];

function findHeaderRowIndex(matrix: string[][]): {
  headerIdx: number;
  hasHeader: boolean;
  headerNorm: string[];
} {
  let bestIdx = -1;
  let bestScore = 0;

  const limit = Math.min(matrix.length, 15);
  for (let i = 0; i < limit; i++) {
    const row = matrix[i];
    if (!row || row.every((c) => !c.trim())) continue;
    const norm = row.map(normalizeHeader);
    let score = 0;
    for (const cell of norm) {
      if (!cell) continue;
      if (HEADER_KEYWORDS.some((kw) => cell === kw || cell.includes(kw))) {
        score += 1;
      }
    }
    // Require >= 2 header columns so a single-cell title banner ("Tratos culturais", "Aplicação de insumo") in row 1 is skipped
    if (score >= 2 && score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  if (bestIdx >= 0) {
    return {
      headerIdx: bestIdx,
      hasHeader: true,
      headerNorm: matrix[bestIdx].map(normalizeHeader),
    };
  }

  let firstNonEmpty = 0;
  while (firstNonEmpty < matrix.length && matrix[firstNonEmpty].every((c) => !c.trim())) {
    firstNonEmpty++;
  }
  return {
    headerIdx: firstNonEmpty,
    hasHeader: false,
    headerNorm: [],
  };
}

export function detectSheetTarget(sheetName: string, matrix: string[][]): SheetImportTarget {
  const sNorm = normalizeHeader(sheetName);
  const { hasHeader, headerNorm } = findHeaderRowIndex(matrix);
  const joinedHeaders = headerNorm.join(' | ');

  // 1. Strong header signature match
  if (hasHeader) {
    if (
      joinedHeaders.includes('servico realizado') ||
      joinedHeaders.includes('tamanho area') ||
      (joinedHeaders.includes('tempo') && !joinedHeaders.includes('insumo'))
    ) {
      return 'trato';
    }
    if (
      joinedHeaders.includes('quantidade de insumo') ||
      (joinedHeaders.includes('insumo') && joinedHeaders.includes('tempo')) ||
      (joinedHeaders.includes('insumo') && joinedHeaders.includes('cultura'))
    ) {
      return 'aplicacao_insumo';
    }
    if (
      joinedHeaders.includes('unidade de medida') ||
      joinedHeaders.includes('destino') ||
      joinedHeaders.includes('preco do produto') ||
      joinedHeaders.includes('preco por kg')
    ) {
      return 'colheita_destino';
    }
    if (
      joinedHeaders.includes('insumo') &&
      (joinedHeaders.includes('finalidade') || joinedHeaders.includes('procedencia'))
    ) {
      return 'compra_insumo';
    }
    if (
      joinedHeaders.includes('rua canteiro') ||
      joinedHeaders.includes('n canteiro') ||
      (joinedHeaders.includes('cultura') && joinedHeaders.includes('setor'))
    ) {
      return 'plantio';
    }
  }

  // 2. Fallback to sheet tab name
  if (sNorm.includes('compra')) return 'compra_insumo';
  if (sNorm.includes('trato')) return 'trato';
  if (sNorm.includes('aplicacao') || sNorm.includes('aplica')) return 'aplicacao_insumo';
  if (sNorm.includes('colheita') || sNorm.includes('destino') || sNorm.includes('venda')) {
    return 'colheita_destino';
  }
  return 'plantio';
}

function findFirstDateInColumn(matrix: string[][], startIdx: number, dateCol: number): string {
  if (dateCol >= 0) {
    for (let i = startIdx; i < matrix.length; i++) {
      const cell = matrix[i]?.[dateCol]?.trim();
      if (!cell) continue;
      const parsed = tryParseExplicitDate(cell);
      if (parsed) return parsed;
    }
  }
  return new Date().toISOString().slice(0, 10);
}

function findCol(
  hasHeader: boolean,
  headerNorm: string[],
  keywords: string[],
  defaultIdx: number
): number {
  if (!hasHeader) return defaultIdx;
  const exact = headerNorm.findIndex((h) => keywords.some((k) => h === k));
  if (exact >= 0) return exact;
  const partial = headerNorm.findIndex((h) => keywords.some((k) => h.includes(k)));
  return partial >= 0 ? partial : -1;
}

export function parseMatrixForTarget(
  sheetName: string,
  matrix: string[][],
  target: SheetImportTarget
): ParsedSheetTab {
  if (matrix.length === 0) {
    return {
      sheetName,
      detectedTarget: target,
      entries: [],
      operations: [],
      skippedEmptyRows: 0,
      minDate: null,
      maxDate: null,
      rowCount: 0,
      matrix,
    };
  }

  const { headerIdx, hasHeader, headerNorm } = findHeaderRowIndex(matrix);
  const startIdx = hasHeader ? headerIdx + 1 : headerIdx;
  let skippedEmptyRows = 0;
  let minDate: string | null = null;
  let maxDate: string | null = null;

  const trackDate = (isoDate: string) => {
    if (!minDate || isoDate < minDate) minDate = isoDate;
    if (!maxDate || isoDate > maxDate) maxDate = isoDate;
  };

  if (target === 'plantio') {
    const colMap = {
      data: findCol(hasHeader, headerNorm, ['data', 'data plantio', 'data do plantio'], 0),
      cultura: findCol(hasHeader, headerNorm, ['cultura', 'variedade'], 1),
      tipoLocal: findCol(hasHeader, headerNorm, ['rua canteiro', 'rua', 'tipo', 'local'], 2),
      setor: findCol(hasHeader, headerNorm, ['setor'], 3),
      numeroCanteiro: findCol(hasHeader, headerNorm, ['n canteiro rua', 'n canteiro', 'numero', 'canteiro'], 4),
      quantidade: findCol(hasHeader, headerNorm, ['quantidade sementes mudas', 'quantidade', 'qtd'], 5),
      procedencia: findCol(hasHeader, headerNorm, ['procedencia', 'origem'], 6),
      responsavel: findCol(hasHeader, headerNorm, ['responsavel'], 7),
      status: hasHeader ? findCol(hasHeader, headerNorm, ['status'], -1) : -1,
      observacoes: hasHeader ? findCol(hasHeader, headerNorm, ['observacoes', 'observacao', 'notas'], -1) : -1,
    };

    const entries: CreateEntryInput[] = [];
    let lastDate = findFirstDateInColumn(matrix, startIdx, colMap.data);

    for (let i = startIdx; i < matrix.length; i++) {
      const cells = matrix[i];
      if (!cells || cells.every((c) => !c.trim())) {
        skippedEmptyRows++;
        continue;
      }

      const get = (idx: number) => (idx >= 0 && idx < cells.length ? cells[idx].trim() : '');
      const rawCultura = get(colMap.cultura);
      const setor = clampStr(get(colMap.setor), SCHEMA_LIMITS.SETOR_MAX);
      const numeroCanteiro = clampStr(get(colMap.numeroCanteiro), SCHEMA_LIMITS.NUMERO_CANTEIRO_MAX);
      const quantidade = clampStr(get(colMap.quantidade), SCHEMA_LIMITS.QUANTIDADE_MAX);
      const procedencia = clampStr(get(colMap.procedencia), SCHEMA_LIMITS.PROCEDENCIA_MAX);

      // Skip rows that have no plant data
      if (!rawCultura && !setor && !numeroCanteiro && !procedencia) {
        skippedEmptyRows++;
        continue;
      }

      const rawDate = get(colMap.data);
      const { isoDate, notePrefix } = parseDateCell(rawDate, lastDate);
      lastDate = isoDate;
      trackDate(isoDate);

      const cultura = clampStr(rawCultura, SCHEMA_LIMITS.CULTURA_MAX) || 'Registro de Campo';
      const tipoLocal = clampStr(get(colMap.tipoLocal), SCHEMA_LIMITS.TIPO_LOCAL_MAX) || 'Canteiro';
      const responsavel = clampStr(get(colMap.responsavel), SCHEMA_LIMITS.RESPONSAVEL_MAX);
      const rawObs = get(colMap.observacoes);
      const observacoes = clampStr(
        [notePrefix, rawObs].filter(Boolean).join(' · '),
        SCHEMA_LIMITS.OBSERVACOES_MAX
      );

      const rawStatus = get(colMap.status).toLowerCase();
      const status =
        rawStatus === 'ativo' ||
        rawStatus === 'colhido' ||
        rawStatus === 'replantado' ||
        rawStatus === 'arquivado'
          ? rawStatus
          : undefined;

      entries.push({
        dataPlantio: clampStr(isoDate, SCHEMA_LIMITS.DATA_PLANTIO_MAX),
        cultura,
        tipoLocal,
        setor,
        numeroCanteiro,
        quantidade,
        procedencia,
        responsavel,
        observacoes,
        status,
      });
    }

    return {
      sheetName,
      detectedTarget: target,
      entries,
      operations: [],
      skippedEmptyRows,
      minDate,
      maxDate,
      rowCount: entries.length,
      matrix,
    };
  }

  const operations: CreateOperationInput[] = [];

  if (target === 'compra_insumo') {
    const colMap = {
      data: findCol(hasHeader, headerNorm, ['data'], 0),
      insumo: findCol(hasHeader, headerNorm, ['insumo', 'produto', 'item'], 1),
      quantidade: findCol(hasHeader, headerNorm, ['quantidade', 'qtd'], 2),
      finalidade: findCol(hasHeader, headerNorm, ['finalidade', 'categoria', 'uso'], 3),
      procedencia: findCol(hasHeader, headerNorm, ['procedencia', 'fornecedor', 'origem'], 4),
    };

    let lastDate = findFirstDateInColumn(matrix, startIdx, colMap.data);

    for (let i = startIdx; i < matrix.length; i++) {
      const cells = matrix[i];
      if (!cells || cells.every((c) => !c.trim())) {
        skippedEmptyRows++;
        continue;
      }
      const get = (idx: number) => (idx >= 0 && idx < cells.length ? cells[idx].trim() : '');
      const insumo = get(colMap.insumo);
      if (!insumo) {
        skippedEmptyRows++;
        continue;
      }

      const rawDate = get(colMap.data);
      const { isoDate, notePrefix } = parseDateCell(rawDate, lastDate);
      lastDate = isoDate;
      trackDate(isoDate);

      const { quantity, unit, quantityText } = parseQuantityAndUnit(get(colMap.quantidade), 'un');
      const finalidade = get(colMap.finalidade);
      const procedencia = get(colMap.procedencia);

      operations.push({
        operationType: 'compra_insumo',
        date: clampStr(isoDate, SCHEMA_LIMITS.DATA_PLANTIO_MAX),
        title: clampStr(insumo, SCHEMA_LIMITS.OP_TITLE_MAX),
        category: clampStr(finalidade, SCHEMA_LIMITS.INVENTORY_CATEGORY_MAX) || 'Insumo',
        quantity,
        quantityText: quantityText || undefined,
        unit,
        counterparty: clampStr(procedencia, SCHEMA_LIMITS.PROCEDENCIA_MAX) || undefined,
        notes: !rawDate && !notePrefix ? 'Data não informada na planilha' : notePrefix,
        status: 'concluido',
      });
    }
  } else if (target === 'trato') {
    const colMap = {
      data: findCol(hasHeader, headerNorm, ['data'], 0),
      servico: findCol(hasHeader, headerNorm, ['servico realizado', 'servico', 'trato', 'atividade'], 1),
      tempo: findCol(hasHeader, headerNorm, ['tempo', 'periodo', 'turno'], 2),
      culturaTalhao: findCol(hasHeader, headerNorm, ['cultura e talhao', 'cultura', 'talhao'], 3),
      quantidade: findCol(hasHeader, headerNorm, ['quantidade', 'qtd'], 4),
      responsavel: findCol(hasHeader, headerNorm, ['responsavel'], 5),
      area: findCol(hasHeader, headerNorm, ['tamanho area ou canteiro', 'tamanho area', 'area', 'canteiro'], 6),
    };

    let lastDate = findFirstDateInColumn(matrix, startIdx, colMap.data);

    for (let i = startIdx; i < matrix.length; i++) {
      const cells = matrix[i];
      if (!cells || cells.every((c) => !c.trim())) {
        skippedEmptyRows++;
        continue;
      }
      const get = (idx: number) => (idx >= 0 && idx < cells.length ? cells[idx].trim() : '');
      const servico = get(colMap.servico);
      const culturaTalhao = get(colMap.culturaTalhao);
      if (!servico && !culturaTalhao) {
        skippedEmptyRows++;
        continue;
      }

      const rawDate = get(colMap.data);
      const { isoDate, notePrefix } = parseDateCell(rawDate, lastDate);
      lastDate = isoDate;
      trackDate(isoDate);

      const { quantity, unit, quantityText } = parseQuantityAndUnit(get(colMap.quantidade), 'serviço');
      const tempo = get(colMap.tempo);
      const responsavel = get(colMap.responsavel);
      const area = get(colMap.area);

      operations.push({
        operationType: 'trato',
        date: clampStr(isoDate, SCHEMA_LIMITS.DATA_PLANTIO_MAX),
        title: clampStr(servico || culturaTalhao, SCHEMA_LIMITS.OP_TITLE_MAX),
        category: 'Trato Cultural',
        cropPlot: clampStr(culturaTalhao, SCHEMA_LIMITS.CROP_PLOT_MAX) || undefined,
        tempo: clampStr(tempo, SCHEMA_LIMITS.TEMPO_MAX) || undefined,
        canteiro: clampStr(area, SCHEMA_LIMITS.NUMERO_CANTEIRO_MAX) || undefined,
        quantity,
        quantityText: quantityText || undefined,
        unit,
        responsible: clampStr(responsavel, SCHEMA_LIMITS.RESPONSAVEL_MAX) || undefined,
        notes: notePrefix,
        status: 'concluido',
      });
    }
  } else if (target === 'aplicacao_insumo') {
    const colMap = {
      data: findCol(hasHeader, headerNorm, ['data'], 0),
      insumo: findCol(hasHeader, headerNorm, ['insumo', 'produto'], 1),
      quantidade: findCol(hasHeader, headerNorm, ['quantidade de insumo', 'quantidade', 'dose'], 2),
      cultura: findCol(hasHeader, headerNorm, ['cultura', 'cultura e talhao'], 3),
      finalidade: findCol(hasHeader, headerNorm, ['finalidade', 'categoria'], 4),
      tempo: findCol(hasHeader, headerNorm, ['tempo', 'periodo', 'horario'], 5),
      responsavel: findCol(hasHeader, headerNorm, ['responsavel'], 6),
    };

    let lastDate = findFirstDateInColumn(matrix, startIdx, colMap.data);

    for (let i = startIdx; i < matrix.length; i++) {
      const cells = matrix[i];
      if (!cells || cells.every((c) => !c.trim())) {
        skippedEmptyRows++;
        continue;
      }
      const get = (idx: number) => (idx >= 0 && idx < cells.length ? cells[idx].trim() : '');
      const insumo = get(colMap.insumo);
      if (!insumo) {
        skippedEmptyRows++;
        continue;
      }

      const rawDate = get(colMap.data);
      const { isoDate, notePrefix } = parseDateCell(rawDate, lastDate);
      lastDate = isoDate;
      trackDate(isoDate);

      const { quantity, unit, quantityText } = parseQuantityAndUnit(get(colMap.quantidade), 'aplicação');
      const cultura = get(colMap.cultura);
      const finalidade = get(colMap.finalidade);
      const tempo = get(colMap.tempo);
      const responsavel = get(colMap.responsavel);

      operations.push({
        operationType: 'aplicacao_insumo',
        date: clampStr(isoDate, SCHEMA_LIMITS.DATA_PLANTIO_MAX),
        title: clampStr(insumo, SCHEMA_LIMITS.OP_TITLE_MAX),
        category: clampStr(finalidade, SCHEMA_LIMITS.INVENTORY_CATEGORY_MAX) || 'Aplicação',
        cropPlot: clampStr(cultura, SCHEMA_LIMITS.CROP_PLOT_MAX) || undefined,
        tempo: clampStr(tempo, SCHEMA_LIMITS.TEMPO_MAX) || undefined,
        quantity,
        quantityText: quantityText || undefined,
        unit,
        responsible: clampStr(responsavel, SCHEMA_LIMITS.RESPONSAVEL_MAX) || undefined,
        notes: notePrefix,
        status: 'concluido',
      });
    }
  } else if (target === 'colheita_destino') {
    const colMap = {
      data: findCol(hasHeader, headerNorm, ['data'], 0),
      cultura: findCol(hasHeader, headerNorm, ['cultura e talhao', 'cultura', 'produto'], 1),
      quantidade: findCol(hasHeader, headerNorm, ['quantidade', 'qtd'], 2),
      unidade: findCol(hasHeader, headerNorm, ['unidade de medida', 'unidade', 'un'], 3),
      destino: findCol(hasHeader, headerNorm, ['destino', 'cliente', 'comprador'], 4),
      precoProduto: findCol(hasHeader, headerNorm, ['preco do produto', 'preco unitario', 'valor unitario'], 5),
      precoPorKg: findCol(hasHeader, headerNorm, ['preco por kg', 'subtotal'], 6),
      precoQtd: findCol(hasHeader, headerNorm, ['preco da quantidade', 'valor total', 'total'], 7),
    };

    let lastDate = findFirstDateInColumn(matrix, startIdx, colMap.data);

    for (let i = startIdx; i < matrix.length; i++) {
      const cells = matrix[i];
      if (!cells || cells.every((c) => !c.trim())) {
        skippedEmptyRows++;
        continue;
      }
      const get = (idx: number) => (idx >= 0 && idx < cells.length ? cells[idx].trim() : '');
      const cultura = get(colMap.cultura);
      if (!cultura) {
        skippedEmptyRows++;
        continue;
      }

      const rawDate = get(colMap.data);
      const { isoDate, notePrefix } = parseDateCell(rawDate, lastDate);
      lastDate = isoDate;
      trackDate(isoDate);

      const rawQty = get(colMap.quantidade);
      const rawUnit = get(colMap.unidade) || 'un';
      const qty = parseDecimalNumber(rawQty) ?? 0;
      const unit = clampStr(rawUnit, SCHEMA_LIMITS.UNIT_MAX) || 'un';
      const quantityText = rawQty ? clampStr(`${rawQty} ${unit}`.trim(), SCHEMA_LIMITS.QUANTIDADE_MAX) : undefined;
      const destino = get(colMap.destino);

      const unitPrice = parseCurrencyBRL(get(colMap.precoProduto));
      const colTotalQtd = parseCurrencyBRL(get(colMap.precoQtd));
      const colPorKg = parseCurrencyBRL(get(colMap.precoPorKg));
      const totalValue =
        colTotalQtd ??
        colPorKg ??
        (unitPrice !== undefined && qty > 0 ? Number((unitPrice * qty).toFixed(2)) : undefined);

      operations.push({
        operationType: 'colheita_destino',
        date: clampStr(isoDate, SCHEMA_LIMITS.DATA_PLANTIO_MAX),
        title: clampStr(cultura, SCHEMA_LIMITS.OP_TITLE_MAX),
        cropPlot: clampStr(cultura, SCHEMA_LIMITS.CROP_PLOT_MAX) || undefined,
        category: clampStr(destino, SCHEMA_LIMITS.INVENTORY_CATEGORY_MAX) || 'Colheita',
        counterparty: clampStr(destino, SCHEMA_LIMITS.PROCEDENCIA_MAX) || undefined,
        quantity: qty,
        quantityText,
        unit,
        unitPrice,
        totalValue,
        notes: notePrefix,
        status: 'concluido',
      });
    }
  }

  return {
    sheetName,
    detectedTarget: target,
    entries: [],
    operations,
    skippedEmptyRows,
    minDate,
    maxDate,
    rowCount: operations.length,
    matrix,
  };
}

export async function decodeSpreadsheetFile(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(buffer);
  const cleaned = utf8.replace(/^\uFEFF/, '');
  if (cleaned.includes('\uFFFD')) {
    return new TextDecoder('windows-1252').decode(buffer).replace(/^\uFEFF/, '');
  }
  return cleaned;
}

export async function parseWorkbookFile(file: File): Promise<ParsedWorkbookResult> {
  const lower = file.name.toLowerCase();
  const isExcel =
    lower.endsWith('.xlsx') ||
    lower.endsWith('.xls') ||
    lower.endsWith('.xlsm') ||
    lower.endsWith('.ods');

  if (!isExcel) {
    const text = (await decodeSpreadsheetFile(file)).replace(/^\uFEFF/, '').trim();
    if (!text) return { tabs: [], totalRows: 0 };
    const delimiter = detectDelimiter(text);
    const matrix = parseDelimitedRows(text, delimiter);
    const target = detectSheetTarget(file.name, matrix);
    const parsedTab = parseMatrixForTarget(file.name, matrix, target);
    return {
      tabs: parsedTab.rowCount > 0 ? [parsedTab] : [],
      totalRows: parsedTab.rowCount,
    };
  }

  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', cellNF: true });
  const sheetNames = workbook.SheetNames || [];
  const tabs: ParsedSheetTab[] = [];
  let totalRows = 0;

  for (const sheetName of sheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const matrix = sheetToStringMatrix(sheet);
    const target = detectSheetTarget(sheetName, matrix);
    const parsed = parseMatrixForTarget(sheetName, matrix, target);
    tabs.push(parsed);
    totalRows += parsed.rowCount;
  }

  return { tabs, totalRows };
}
