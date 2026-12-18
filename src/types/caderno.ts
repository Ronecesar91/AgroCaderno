export type UserRole = 'user' | 'admin';
export type SubscriptionPlan = 'trial' | 'pro' | 'cooperative';
export type SubscriptionStatus = 'trialing' | 'active' | 'past_due' | 'suspended';
export type EntryStatus = 'ativo' | 'colhido' | 'replantado' | 'arquivado';
export type ReminderStatus = 'pendente' | 'concluido' | 'adiado';
export type OperationTypeKind =
  | 'compra_insumo'
  | 'trato'
  | 'aplicacao_insumo'
  | 'colheita_destino'
  | 'venda'
  | 'uso_insumo';
export type OperationStatus = 'concluido' | 'pendente' | 'cancelado';

export const SCHEMA_LIMITS = {
  ID_MAX: 128,
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  DISPLAY_NAME_MAX: 120,
  FARM_NAME_MAX: 120,
  ADMIN_NOTES_MAX: 300,
  DATA_PLANTIO_MAX: 20,
  CULTURA_MAX: 100,
  TIPO_LOCAL_MAX: 60,
  SETOR_MAX: 60,
  SECTOR_NOTES_MAX: 300,
  NUMERO_CANTEIRO_MAX: 140,
  QUANTIDADE_MAX: 120,
  PROCEDENCIA_MAX: 140,
  RESPONSAVEL_MAX: 120,
  OBSERVACOES_MAX: 1000,
  FOTO_URL_MAX: 1000,
  FOTO_NOME_MAX: 200,
  REMINDER_TITULO_MAX: 140,
  REMINDER_DUE_MAX: 30,
  REMINDER_NOTES_MAX: 500,
  INVENTORY_NAME_MAX: 100,
  INVENTORY_CATEGORY_MAX: 200,
  UNIT_MAX: 30,
  OP_TITLE_MAX: 120,
  CROP_PLOT_MAX: 200,
  TEMPO_MAX: 80,
} as const;

export interface UserAccount {
  uid: string;
  displayName: string;
  photoURL?: string;
  role: UserRole;
  subscriptionPlan: SubscriptionPlan;
  subscriptionStatus: SubscriptionStatus;
  farmName?: string;
  maxEntries?: number;
  expiresAt?: string;
  adminNotes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserPrivateInfo {
  uid: string;
  email: string;
  phone?: string;
  updatedAt?: unknown;
}

export interface FieldSector {
  id: string;
  userId: string;
  name: string;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FieldEntry {
  id: string;
  userId: string;
  dataPlantio: string; // YYYY-MM-DD
  cultura: string;
  tipoLocal: string;
  setor: string;
  numeroCanteiro: string;
  quantidade: string;
  procedencia: string;
  responsavel: string;
  observacoes?: string;
  fotoUrl?: string;
  fotoNome?: string;
  status: EntryStatus;
  hasPendingWrites?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InventoryItem {
  id: string;
  userId: string;
  name: string;
  category: string;
  unit: string;
  quantity: number;
  minQuantity?: number;
  unitCost?: number;
  supplier?: string;
  lastPurchaseDate?: string;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FarmOperation {
  id: string;
  userId: string;
  operationType: OperationTypeKind;
  date: string; // YYYY-MM-DD
  title: string;
  category?: string;
  sector?: string;
  canteiro?: string;
  cropPlot?: string;
  tempo?: string;
  quantity: number;
  quantityText?: string;
  unit: string;
  unitPrice?: number;
  totalValue?: number;
  counterparty?: string;
  inventoryItemId?: string;
  addedToStock?: boolean;
  responsible?: string;
  notes?: string;
  status: OperationStatus;
  hasPendingWrites?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FieldReminder {
  id: string;
  userId: string;
  entryId?: string;
  titulo: string;
  cultura?: string;
  setor?: string;
  dueDate: string; // YYYY-MM-DD
  status: ReminderStatus;
  notifyPush: boolean;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FieldAttachment {
  id: string;
  userId: string;
  entryId: string;
  fileName: string;
  storagePath?: string;
  downloadUrl: string;
  mimeType?: string;
  sizeBytes?: number;
  caption?: string;
  createdAt?: unknown;
}

export function clampStr(value: string | undefined | null, maxLen: number): string {
  if (!value) return '';
  return value.trim().slice(0, maxLen);
}

export function clampNum(value: number | undefined | null, min = 0, max = 10000000): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  return Math.min(max, Math.max(min, n));
}

export function generateSafeId(prefix = 'rec'): string {
  const rand = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
    : Math.random().toString(36).slice(2, 14);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.slice(0, SCHEMA_LIMITS.ID_MAX);
}
