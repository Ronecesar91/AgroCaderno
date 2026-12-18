import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  clampNum,
  clampStr,
  EntryStatus,
  FarmOperation,
  FieldAttachment,
  FieldEntry,
  FieldReminder,
  FieldSector,
  generateSafeId,
  InventoryItem,
  OperationStatus,
  OperationTypeKind,
  ReminderStatus,
  SCHEMA_LIMITS,
  SubscriptionPlan,
  SubscriptionStatus,
  UserAccount,
  UserRole,
} from '../types/caderno';
import { db, handleFirestoreError, OperationType } from './firebase';

const BOOTSTRAP_ADMIN_EMAIL = 'ronecesar91@gmail.com';

export async function ensureUserAccount(
  user: User,
  defaultFarmName?: string
): Promise<UserAccount> {
  const userPath = `users/${user.uid}`;
  const privatePath = `users/${user.uid}/private/info`;

  try {
    const userRef = doc(db, 'users', user.uid);
    const snap = await getDoc(userRef);

    const isBootstrapAdmin =
      Boolean(user.emailVerified) &&
      user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL;

    if (!snap.exists()) {
      const displayName = clampStr(
        user.displayName || user.email?.split('@')[0] || 'Produtor',
        SCHEMA_LIMITS.DISPLAY_NAME_MAX
      );
      const cleanFarmName = clampStr(
        defaultFarmName?.trim() || 'Minha Propriedade',
        SCHEMA_LIMITS.FARM_NAME_MAX
      );
      const newAccount: Record<string, unknown> = {
        uid: user.uid,
        displayName,
        role: isBootstrapAdmin ? 'admin' : 'user',
        subscriptionPlan: isBootstrapAdmin ? 'cooperative' : 'trial',
        subscriptionStatus: isBootstrapAdmin ? 'active' : 'trialing',
        farmName: cleanFarmName,
        maxEntries: isBootstrapAdmin ? 100000 : 500,
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (user.photoURL) {
        newAccount.photoURL = clampStr(user.photoURL, 500);
      }

      await setDoc(userRef, newAccount);

      await setDoc(doc(db, 'users', user.uid, 'private', 'info'), {
        uid: user.uid,
        email: clampStr(user.email || '', 200),
        updatedAt: serverTimestamp(),
      });

      return {
        ...(newAccount as unknown as UserAccount),
      };
    }

    const privRef = doc(db, 'users', user.uid, 'private', 'info');
    const privSnap = await getDoc(privRef);
    if (!privSnap.exists() && user.email) {
      await setDoc(privRef, {
        uid: user.uid,
        email: clampStr(user.email, 200),
        updatedAt: serverTimestamp(),
      });
    }

    return snap.data() as UserAccount;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${userPath} | ${privatePath}`);
  }
}

export interface CreateEntryInput {
  id?: string;
  dataPlantio: string;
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
  status?: EntryStatus;
}

export async function createFieldEntry(userId: string, input: CreateEntryInput): Promise<string> {
  const entryId = input.id && SCHEMA_LIMITS.ID_PATTERN.test(input.id) ? input.id : generateSafeId('ent');
  const path = `workspaces/${userId}/entries/${entryId}`;
  try {
    const payload: Record<string, unknown> = {
      id: entryId,
      userId,
      dataPlantio: clampStr(input.dataPlantio, SCHEMA_LIMITS.DATA_PLANTIO_MAX) || new Date().toISOString().slice(0, 10),
      cultura: clampStr(input.cultura, SCHEMA_LIMITS.CULTURA_MAX) || 'Cultura',
      tipoLocal: clampStr(input.tipoLocal, SCHEMA_LIMITS.TIPO_LOCAL_MAX) || 'Canteiro',
      setor: clampStr(input.setor, SCHEMA_LIMITS.SETOR_MAX),
      numeroCanteiro: clampStr(input.numeroCanteiro, SCHEMA_LIMITS.NUMERO_CANTEIRO_MAX),
      quantidade: clampStr(input.quantidade, SCHEMA_LIMITS.QUANTIDADE_MAX),
      procedencia: clampStr(input.procedencia, SCHEMA_LIMITS.PROCEDENCIA_MAX),
      responsavel: clampStr(input.responsavel, SCHEMA_LIMITS.RESPONSAVEL_MAX),
      observacoes: clampStr(input.observacoes, SCHEMA_LIMITS.OBSERVACOES_MAX),
      status: input.status || 'ativo',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (input.fotoUrl) {
      payload.fotoUrl = clampStr(input.fotoUrl, SCHEMA_LIMITS.FOTO_URL_MAX);
    }
    if (input.fotoNome) {
      payload.fotoNome = clampStr(input.fotoNome, SCHEMA_LIMITS.FOTO_NOME_MAX);
    }

    await setDoc(doc(db, 'workspaces', userId, 'entries', entryId), payload);
    return entryId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function batchImportFieldEntries(
  userId: string,
  inputs: CreateEntryInput[],
  onProgress?: (done: number, total: number) => void
): Promise<number> {
  const path = `workspaces/${userId}/entries`;
  const CHUNK_SIZE = 200;
  let imported = 0;

  try {
    for (let i = 0; i < inputs.length; i += CHUNK_SIZE) {
      const slice = inputs.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);

      for (const item of slice) {
        const entryId =
          item.id && SCHEMA_LIMITS.ID_PATTERN.test(item.id)
            ? item.id
            : generateSafeId('imp');

        const payload: Record<string, unknown> = {
          id: entryId,
          userId,
          dataPlantio:
            clampStr(item.dataPlantio, SCHEMA_LIMITS.DATA_PLANTIO_MAX) ||
            new Date().toISOString().slice(0, 10),
          cultura: clampStr(item.cultura, SCHEMA_LIMITS.CULTURA_MAX) || 'Cultura',
          tipoLocal: clampStr(item.tipoLocal, SCHEMA_LIMITS.TIPO_LOCAL_MAX) || 'Canteiro',
          setor: clampStr(item.setor, SCHEMA_LIMITS.SETOR_MAX),
          numeroCanteiro: clampStr(item.numeroCanteiro, SCHEMA_LIMITS.NUMERO_CANTEIRO_MAX),
          quantidade: clampStr(item.quantidade, SCHEMA_LIMITS.QUANTIDADE_MAX),
          procedencia: clampStr(item.procedencia, SCHEMA_LIMITS.PROCEDENCIA_MAX),
          responsavel: clampStr(item.responsavel, SCHEMA_LIMITS.RESPONSAVEL_MAX),
          observacoes: clampStr(item.observacoes, SCHEMA_LIMITS.OBSERVACOES_MAX),
          status: item.status || 'ativo',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };

        batch.set(doc(db, 'workspaces', userId, 'entries', entryId), payload);
      }

      await batch.commit();
      imported += slice.length;
      onProgress?.(imported, inputs.length);
    }

    return imported;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateFieldEntry(
  userId: string,
  entryId: string,
  patch: Partial<Omit<FieldEntry, 'id' | 'userId' | 'createdAt' | 'updatedAt'>>
): Promise<void> {
  const path = `workspaces/${userId}/entries/${entryId}`;
  try {
    const clean: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (patch.dataPlantio !== undefined) clean.dataPlantio = clampStr(patch.dataPlantio, SCHEMA_LIMITS.DATA_PLANTIO_MAX);
    if (patch.cultura !== undefined) clean.cultura = clampStr(patch.cultura, SCHEMA_LIMITS.CULTURA_MAX);
    if (patch.tipoLocal !== undefined) clean.tipoLocal = clampStr(patch.tipoLocal, SCHEMA_LIMITS.TIPO_LOCAL_MAX);
    if (patch.setor !== undefined) clean.setor = clampStr(patch.setor, SCHEMA_LIMITS.SETOR_MAX);
    if (patch.numeroCanteiro !== undefined) clean.numeroCanteiro = clampStr(patch.numeroCanteiro, SCHEMA_LIMITS.NUMERO_CANTEIRO_MAX);
    if (patch.quantidade !== undefined) clean.quantidade = clampStr(patch.quantidade, SCHEMA_LIMITS.QUANTIDADE_MAX);
    if (patch.procedencia !== undefined) clean.procedencia = clampStr(patch.procedencia, SCHEMA_LIMITS.PROCEDENCIA_MAX);
    if (patch.responsavel !== undefined) clean.responsavel = clampStr(patch.responsavel, SCHEMA_LIMITS.RESPONSAVEL_MAX);
    if (patch.observacoes !== undefined) clean.observacoes = clampStr(patch.observacoes, SCHEMA_LIMITS.OBSERVACOES_MAX);
    if (patch.fotoUrl !== undefined) clean.fotoUrl = clampStr(patch.fotoUrl, SCHEMA_LIMITS.FOTO_URL_MAX);
    if (patch.fotoNome !== undefined) clean.fotoNome = clampStr(patch.fotoNome, SCHEMA_LIMITS.FOTO_NOME_MAX);
    if (patch.status !== undefined) clean.status = patch.status;

    await updateDoc(doc(db, 'workspaces', userId, 'entries', entryId), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteFieldEntry(userId: string, entryId: string): Promise<void> {
  const path = `workspaces/${userId}/entries/${entryId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', userId, 'entries', entryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createFieldAttachment(
  userId: string,
  attachment: Omit<FieldAttachment, 'id' | 'userId' | 'createdAt'>
): Promise<string> {
  const attachmentId = generateSafeId('att');
  const path = `workspaces/${userId}/attachments/${attachmentId}`;
  try {
    await setDoc(doc(db, 'workspaces', userId, 'attachments', attachmentId), {
      id: attachmentId,
      userId,
      entryId: clampStr(attachment.entryId, SCHEMA_LIMITS.ID_MAX),
      fileName: clampStr(attachment.fileName, SCHEMA_LIMITS.FOTO_NOME_MAX),
      storagePath: clampStr(attachment.storagePath || '', 300),
      downloadUrl: clampStr(attachment.downloadUrl, SCHEMA_LIMITS.FOTO_URL_MAX),
      mimeType: clampStr(attachment.mimeType || 'image/jpeg', 80),
      sizeBytes: typeof attachment.sizeBytes === 'number' ? attachment.sizeBytes : 0,
      caption: clampStr(attachment.caption || '', 300),
      createdAt: serverTimestamp(),
    });
    return attachmentId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createFieldReminder(
  userId: string,
  input: {
    entryId?: string;
    titulo: string;
    cultura?: string;
    setor?: string;
    dueDate: string;
    notifyPush?: boolean;
    notes?: string;
  }
): Promise<string> {
  const reminderId = generateSafeId('rem');
  const path = `workspaces/${userId}/reminders/${reminderId}`;
  try {
    const payload: Record<string, unknown> = {
      id: reminderId,
      userId,
      titulo: clampStr(input.titulo, SCHEMA_LIMITS.REMINDER_TITULO_MAX) || 'Lembrete de Campo',
      dueDate: clampStr(input.dueDate, SCHEMA_LIMITS.REMINDER_DUE_MAX),
      status: 'pendente' as ReminderStatus,
      notifyPush: input.notifyPush !== false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (input.entryId) payload.entryId = clampStr(input.entryId, SCHEMA_LIMITS.ID_MAX);
    if (input.cultura) payload.cultura = clampStr(input.cultura, SCHEMA_LIMITS.CULTURA_MAX);
    if (input.setor) payload.setor = clampStr(input.setor, SCHEMA_LIMITS.SETOR_MAX);
    if (input.notes) payload.notes = clampStr(input.notes, SCHEMA_LIMITS.REMINDER_NOTES_MAX);

    await setDoc(doc(db, 'workspaces', userId, 'reminders', reminderId), payload);
    return reminderId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateFieldReminder(
  userId: string,
  reminderId: string,
  patch: Partial<Pick<FieldReminder, 'titulo' | 'dueDate' | 'status' | 'notifyPush' | 'notes'>>
): Promise<void> {
  const path = `workspaces/${userId}/reminders/${reminderId}`;
  try {
    const clean: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (patch.titulo !== undefined) clean.titulo = clampStr(patch.titulo, SCHEMA_LIMITS.REMINDER_TITULO_MAX);
    if (patch.dueDate !== undefined) clean.dueDate = clampStr(patch.dueDate, SCHEMA_LIMITS.REMINDER_DUE_MAX);
    if (patch.status !== undefined) clean.status = patch.status;
    if (patch.notifyPush !== undefined) clean.notifyPush = Boolean(patch.notifyPush);
    if (patch.notes !== undefined) clean.notes = clampStr(patch.notes, SCHEMA_LIMITS.REMINDER_NOTES_MAX);

    await updateDoc(doc(db, 'workspaces', userId, 'reminders', reminderId), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteFieldReminder(userId: string, reminderId: string): Promise<void> {
  const path = `workspaces/${userId}/reminders/${reminderId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', userId, 'reminders', reminderId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateUserProfileSettings(
  userId: string,
  patch: {
    displayName?: string;
    farmName?: string;
  }
): Promise<void> {
  const path = `users/${userId}`;
  try {
    const clean: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (patch.displayName !== undefined) clean.displayName = clampStr(patch.displayName, SCHEMA_LIMITS.DISPLAY_NAME_MAX);
    if (patch.farmName !== undefined) clean.farmName = clampStr(patch.farmName, SCHEMA_LIMITS.FARM_NAME_MAX);

    await updateDoc(doc(db, 'users', userId), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export interface AdminSubscriberRow extends UserAccount {
  email?: string;
}

export async function listAllSubscribers(): Promise<AdminSubscriberRow[]> {
  const path = 'users';
  try {
    const q = query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    const rows: AdminSubscriberRow[] = [];
    for (const d of snap.docs) {
      const account = d.data() as UserAccount;
      let email = '';
      try {
        const privSnap = await getDoc(doc(db, 'users', d.id, 'private', 'info'));
        if (privSnap.exists()) {
          email = (privSnap.data() as { email?: string }).email || '';
        }
      } catch {
        // Ignore missing private doc
      }
      rows.push({ ...account, email });
    }
    return rows;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminUpdateSubscriber(
  targetUserId: string,
  patch: {
    role?: UserRole;
    subscriptionPlan?: SubscriptionPlan;
    subscriptionStatus?: SubscriptionStatus;
    expiresAt?: string;
    maxEntries?: number;
    adminNotes?: string;
  }
): Promise<void> {
  const path = `users/${targetUserId}`;
  try {
    const clean: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (patch.role !== undefined) clean.role = patch.role;
    if (patch.subscriptionPlan !== undefined) clean.subscriptionPlan = patch.subscriptionPlan;
    if (patch.subscriptionStatus !== undefined) clean.subscriptionStatus = patch.subscriptionStatus;
    if (patch.expiresAt !== undefined) clean.expiresAt = clampStr(patch.expiresAt, 40);
    if (patch.maxEntries !== undefined) clean.maxEntries = Number(patch.maxEntries);
    if (patch.adminNotes !== undefined) clean.adminNotes = clampStr(patch.adminNotes, SCHEMA_LIMITS.ADMIN_NOTES_MAX);

    await updateDoc(doc(db, 'users', targetUserId), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function checkEntryLimitCount(userId: string): Promise<number> {
  const path = `workspaces/${userId}/entries`;
  try {
    const q = query(
      collection(db, 'workspaces', userId, 'entries'),
      where('userId', '==', userId),
      limit(500)
    );
    const snap = await getDocs(q);
    return snap.size;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// ---------- Setores Personalizados ----------

export async function createFieldSector(
  userId: string,
  input: { name: string; notes?: string }
): Promise<string> {
  const sectorId = generateSafeId('sec');
  const path = `workspaces/${userId}/sectors/${sectorId}`;
  try {
    const payload: Record<string, unknown> = {
      id: sectorId,
      userId,
      name: clampStr(input.name, SCHEMA_LIMITS.SETOR_MAX) || 'Setor',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (input.notes?.trim()) {
      payload.notes = clampStr(input.notes, SCHEMA_LIMITS.SECTOR_NOTES_MAX);
    }
    await setDoc(doc(db, 'workspaces', userId, 'sectors', sectorId), payload);
    return sectorId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateFieldSector(
  userId: string,
  sectorId: string,
  patch: Partial<Pick<FieldSector, 'name' | 'notes'>>
): Promise<void> {
  const path = `workspaces/${userId}/sectors/${sectorId}`;
  try {
    const clean: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (patch.name !== undefined) {
      clean.name = clampStr(patch.name, SCHEMA_LIMITS.SETOR_MAX) || 'Setor';
    }
    if (patch.notes !== undefined) {
      clean.notes = clampStr(patch.notes, SCHEMA_LIMITS.SECTOR_NOTES_MAX);
    }
    await updateDoc(doc(db, 'workspaces', userId, 'sectors', sectorId), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteFieldSector(userId: string, sectorId: string): Promise<void> {
  const path = `workspaces/${userId}/sectors/${sectorId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', userId, 'sectors', sectorId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------- Estoque de Insumos ----------

export interface CreateInventoryInput {
  id?: string;
  name: string;
  category: string;
  unit: string;
  quantity: number;
  minQuantity?: number;
  unitCost?: number;
  supplier?: string;
  lastPurchaseDate?: string;
  notes?: string;
}

export async function createInventoryItem(
  userId: string,
  input: CreateInventoryInput
): Promise<string> {
  const itemId =
    input.id && SCHEMA_LIMITS.ID_PATTERN.test(input.id) ? input.id : generateSafeId('inv');
  const path = `workspaces/${userId}/inventory/${itemId}`;
  try {
    const payload: Record<string, unknown> = {
      id: itemId,
      userId,
      name: clampStr(input.name, SCHEMA_LIMITS.INVENTORY_NAME_MAX) || 'Insumo',
      category: clampStr(input.category, SCHEMA_LIMITS.INVENTORY_CATEGORY_MAX) || 'Outros',
      unit: clampStr(input.unit, SCHEMA_LIMITS.UNIT_MAX) || 'un',
      quantity: clampNum(input.quantity),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (input.minQuantity !== undefined) payload.minQuantity = clampNum(input.minQuantity);
    if (input.unitCost !== undefined) payload.unitCost = clampNum(input.unitCost);
    if (input.supplier?.trim()) payload.supplier = clampStr(input.supplier, SCHEMA_LIMITS.PROCEDENCIA_MAX);
    if (input.lastPurchaseDate?.trim()) {
      payload.lastPurchaseDate = clampStr(input.lastPurchaseDate, SCHEMA_LIMITS.DATA_PLANTIO_MAX);
    }
    if (input.notes?.trim()) payload.notes = clampStr(input.notes, SCHEMA_LIMITS.REMINDER_NOTES_MAX);

    await setDoc(doc(db, 'workspaces', userId, 'inventory', itemId), payload);
    return itemId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateInventoryItem(
  userId: string,
  itemId: string,
  patch: Partial<
    Pick<
      InventoryItem,
      | 'name'
      | 'category'
      | 'unit'
      | 'quantity'
      | 'minQuantity'
      | 'unitCost'
      | 'supplier'
      | 'lastPurchaseDate'
      | 'notes'
    >
  >
): Promise<void> {
  const path = `workspaces/${userId}/inventory/${itemId}`;
  try {
    const clean: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (patch.name !== undefined) {
      clean.name = clampStr(patch.name, SCHEMA_LIMITS.INVENTORY_NAME_MAX) || 'Insumo';
    }
    if (patch.category !== undefined) {
      clean.category = clampStr(patch.category, SCHEMA_LIMITS.INVENTORY_CATEGORY_MAX) || 'Outros';
    }
    if (patch.unit !== undefined) {
      clean.unit = clampStr(patch.unit, SCHEMA_LIMITS.UNIT_MAX) || 'un';
    }
    if (patch.quantity !== undefined) clean.quantity = clampNum(patch.quantity);
    if (patch.minQuantity !== undefined) clean.minQuantity = clampNum(patch.minQuantity);
    if (patch.unitCost !== undefined) clean.unitCost = clampNum(patch.unitCost);
    if (patch.supplier !== undefined) {
      clean.supplier = clampStr(patch.supplier, SCHEMA_LIMITS.PROCEDENCIA_MAX);
    }
    if (patch.lastPurchaseDate !== undefined) {
      clean.lastPurchaseDate = clampStr(patch.lastPurchaseDate, SCHEMA_LIMITS.DATA_PLANTIO_MAX);
    }
    if (patch.notes !== undefined) {
      clean.notes = clampStr(patch.notes, SCHEMA_LIMITS.REMINDER_NOTES_MAX);
    }

    await updateDoc(doc(db, 'workspaces', userId, 'inventory', itemId), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteInventoryItem(userId: string, itemId: string): Promise<void> {
  const path = `workspaces/${userId}/inventory/${itemId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', userId, 'inventory', itemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------- Operações (Vendas, Compras de Insumos, Tratos Realizados, Uso de Insumo) ----------

export interface CreateOperationInput {
  id?: string;
  operationType: OperationTypeKind;
  date: string;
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
  status?: OperationStatus;
}

export async function ensureFieldSectorsExist(
  userId: string,
  sectorNames: string[],
  existingSectors: FieldSector[]
): Promise<number> {
  const existingSet = new Set(existingSectors.map((s) => s.name.trim().toLowerCase()));
  const uniqueToCreate: string[] = [];
  for (const raw of sectorNames) {
    const clean = clampStr(raw, SCHEMA_LIMITS.SETOR_MAX);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!existingSet.has(key)) {
      existingSet.add(key);
      uniqueToCreate.push(clean);
    }
  }
  if (uniqueToCreate.length === 0) return 0;

  const path = `workspaces/${userId}/sectors`;
  try {
    const CHUNK = 200;
    for (let i = 0; i < uniqueToCreate.length; i += CHUNK) {
      const slice = uniqueToCreate.slice(i, i + CHUNK);
      const batch = writeBatch(db);
      for (const name of slice) {
        const sectorId = generateSafeId('sec');
        batch.set(doc(db, 'workspaces', userId, 'sectors', sectorId), {
          id: sectorId,
          userId,
          name,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
    return uniqueToCreate.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function batchImportFarmOperations(
  userId: string,
  inputs: CreateOperationInput[],
  onProgress?: (done: number, total: number) => void
): Promise<number> {
  const path = `workspaces/${userId}/operations`;
  const CHUNK_SIZE = 200;
  let imported = 0;

  try {
    for (let i = 0; i < inputs.length; i += CHUNK_SIZE) {
      const slice = inputs.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);

      for (const item of slice) {
        const opId =
          item.id && SCHEMA_LIMITS.ID_PATTERN.test(item.id)
            ? item.id
            : generateSafeId('opi');

        const qty = clampNum(item.quantity);
        const unitPrice = item.unitPrice !== undefined ? clampNum(item.unitPrice) : undefined;
        const totalValue =
          item.totalValue !== undefined
            ? clampNum(item.totalValue, 0, 100000000)
            : unitPrice !== undefined && qty > 0
            ? clampNum(Number((unitPrice * qty).toFixed(2)), 0, 100000000)
            : undefined;

        const payload: Record<string, unknown> = {
          id: opId,
          userId,
          operationType: item.operationType,
          date:
            clampStr(item.date, SCHEMA_LIMITS.DATA_PLANTIO_MAX) ||
            new Date().toISOString().slice(0, 10),
          title: clampStr(item.title, SCHEMA_LIMITS.OP_TITLE_MAX) || 'Registro',
          quantity: qty,
          unit: clampStr(item.unit, SCHEMA_LIMITS.UNIT_MAX) || 'un',
          status: item.status || 'concluido',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };

        if (item.category?.trim()) {
          payload.category = clampStr(item.category, SCHEMA_LIMITS.INVENTORY_CATEGORY_MAX);
        }
        if (item.sector?.trim()) {
          payload.sector = clampStr(item.sector, SCHEMA_LIMITS.SETOR_MAX);
        }
        if (item.canteiro?.trim()) {
          payload.canteiro = clampStr(item.canteiro, SCHEMA_LIMITS.NUMERO_CANTEIRO_MAX);
        }
        if (item.cropPlot?.trim()) {
          payload.cropPlot = clampStr(item.cropPlot, SCHEMA_LIMITS.CROP_PLOT_MAX);
        }
        if (item.tempo?.trim()) {
          payload.tempo = clampStr(item.tempo, SCHEMA_LIMITS.TEMPO_MAX);
        }
        if (item.quantityText?.trim()) {
          payload.quantityText = clampStr(item.quantityText, SCHEMA_LIMITS.QUANTIDADE_MAX);
        }
        if (unitPrice !== undefined) payload.unitPrice = unitPrice;
        if (totalValue !== undefined) payload.totalValue = totalValue;
        if (item.counterparty?.trim()) {
          payload.counterparty = clampStr(item.counterparty, SCHEMA_LIMITS.PROCEDENCIA_MAX);
        }
        if (item.responsible?.trim()) {
          payload.responsible = clampStr(item.responsible, SCHEMA_LIMITS.RESPONSAVEL_MAX);
        }
        if (item.notes?.trim()) {
          payload.notes = clampStr(item.notes, SCHEMA_LIMITS.OBSERVACOES_MAX);
        }

        batch.set(doc(db, 'workspaces', userId, 'operations', opId), payload);
      }

      await batch.commit();
      imported += slice.length;
      onProgress?.(imported, inputs.length);
    }

    return imported;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createFarmOperation(
  userId: string,
  input: CreateOperationInput,
  stockSync?: {
    mode: 'add' | 'deduct' | 'none';
    existingItem?: InventoryItem | null;
    minQuantity?: number;
  }
): Promise<{ opId: string; inventoryItemId?: string }> {
  const opId =
    input.id && SCHEMA_LIMITS.ID_PATTERN.test(input.id) ? input.id : generateSafeId('opr');
  const path = `workspaces/${userId}/operations/${opId}`;

  try {
    const batch = writeBatch(db);
    let resolvedInventoryId = input.inventoryItemId?.trim() || '';
    const qty = clampNum(input.quantity);
    const unitPrice = input.unitPrice !== undefined ? clampNum(input.unitPrice) : undefined;
    const totalValue =
      input.totalValue !== undefined
        ? clampNum(input.totalValue, 0, 100000000)
        : unitPrice !== undefined
        ? clampNum(unitPrice * qty, 0, 100000000)
        : undefined;

    if (stockSync && stockSync.mode === 'add') {
      if (stockSync.existingItem) {
        resolvedInventoryId = stockSync.existingItem.id;
        const invRef = doc(db, 'workspaces', userId, 'inventory', resolvedInventoryId);
        const invPatch: Record<string, unknown> = {
          quantity: clampNum(stockSync.existingItem.quantity + qty),
          lastPurchaseDate: clampStr(input.date, SCHEMA_LIMITS.DATA_PLANTIO_MAX),
          updatedAt: serverTimestamp(),
        };
        if (unitPrice !== undefined && unitPrice > 0) {
          invPatch.unitCost = unitPrice;
        }
        if (input.counterparty?.trim()) {
          invPatch.supplier = clampStr(input.counterparty, SCHEMA_LIMITS.PROCEDENCIA_MAX);
        }
        batch.update(invRef, invPatch);
      } else {
        resolvedInventoryId = generateSafeId('inv');
        const invRef = doc(db, 'workspaces', userId, 'inventory', resolvedInventoryId);
        const newInv: Record<string, unknown> = {
          id: resolvedInventoryId,
          userId,
          name: clampStr(input.title, SCHEMA_LIMITS.INVENTORY_NAME_MAX) || 'Insumo',
          category: clampStr(input.category, SCHEMA_LIMITS.INVENTORY_CATEGORY_MAX) || 'Outros',
          unit: clampStr(input.unit, SCHEMA_LIMITS.UNIT_MAX) || 'un',
          quantity: qty,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (stockSync.minQuantity !== undefined && stockSync.minQuantity > 0) {
          newInv.minQuantity = clampNum(stockSync.minQuantity);
        }
        if (unitPrice !== undefined && unitPrice > 0) {
          newInv.unitCost = unitPrice;
        } else if (totalValue !== undefined && totalValue > 0 && qty > 0) {
          newInv.unitCost = clampNum(Number((totalValue / qty).toFixed(2)));
        }
        if (input.counterparty?.trim()) {
          newInv.supplier = clampStr(input.counterparty, SCHEMA_LIMITS.PROCEDENCIA_MAX);
        }
        if (input.date) {
          newInv.lastPurchaseDate = clampStr(input.date, SCHEMA_LIMITS.DATA_PLANTIO_MAX);
        }
        batch.set(invRef, newInv);
      }
    } else if (stockSync && stockSync.mode === 'deduct' && stockSync.existingItem && qty > 0) {
      resolvedInventoryId = stockSync.existingItem.id;
      const invRef = doc(db, 'workspaces', userId, 'inventory', resolvedInventoryId);
      batch.update(invRef, {
        quantity: clampNum(Math.max(0, stockSync.existingItem.quantity - qty)),
        updatedAt: serverTimestamp(),
      });
    }

    const opPayload: Record<string, unknown> = {
      id: opId,
      userId,
      operationType: input.operationType,
      date: clampStr(input.date, SCHEMA_LIMITS.DATA_PLANTIO_MAX) || new Date().toISOString().slice(0, 10),
      title: clampStr(input.title, SCHEMA_LIMITS.OP_TITLE_MAX) || 'Registro',
      quantity: qty,
      unit: clampStr(input.unit, SCHEMA_LIMITS.UNIT_MAX) || 'un',
      status: input.status || 'concluido',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (input.category?.trim()) opPayload.category = clampStr(input.category, SCHEMA_LIMITS.INVENTORY_CATEGORY_MAX);
    if (input.sector?.trim()) opPayload.sector = clampStr(input.sector, SCHEMA_LIMITS.SETOR_MAX);
    if (input.canteiro?.trim()) opPayload.canteiro = clampStr(input.canteiro, SCHEMA_LIMITS.NUMERO_CANTEIRO_MAX);
    if (input.cropPlot?.trim()) opPayload.cropPlot = clampStr(input.cropPlot, SCHEMA_LIMITS.CROP_PLOT_MAX);
    if (input.tempo?.trim()) opPayload.tempo = clampStr(input.tempo, SCHEMA_LIMITS.TEMPO_MAX);
    if (input.quantityText?.trim()) opPayload.quantityText = clampStr(input.quantityText, SCHEMA_LIMITS.QUANTIDADE_MAX);
    if (unitPrice !== undefined) opPayload.unitPrice = unitPrice;
    if (totalValue !== undefined) opPayload.totalValue = totalValue;
    if (input.counterparty?.trim()) opPayload.counterparty = clampStr(input.counterparty, SCHEMA_LIMITS.PROCEDENCIA_MAX);
    if (resolvedInventoryId) opPayload.inventoryItemId = clampStr(resolvedInventoryId, SCHEMA_LIMITS.ID_MAX);
    if (stockSync?.mode === 'add' || input.addedToStock) opPayload.addedToStock = true;
    if (input.responsible?.trim()) opPayload.responsible = clampStr(input.responsible, SCHEMA_LIMITS.RESPONSAVEL_MAX);
    if (input.notes?.trim()) opPayload.notes = clampStr(input.notes, SCHEMA_LIMITS.OBSERVACOES_MAX);

    batch.set(doc(db, 'workspaces', userId, 'operations', opId), opPayload);
    await batch.commit();

    return { opId, inventoryItemId: resolvedInventoryId || undefined };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateFarmOperation(
  userId: string,
  opId: string,
  patch: Partial<Omit<FarmOperation, 'id' | 'userId' | 'createdAt' | 'updatedAt'>>
): Promise<void> {
  const path = `workspaces/${userId}/operations/${opId}`;
  try {
    const clean: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (patch.operationType !== undefined) clean.operationType = patch.operationType;
    if (patch.date !== undefined) clean.date = clampStr(patch.date, SCHEMA_LIMITS.DATA_PLANTIO_MAX);
    if (patch.title !== undefined) clean.title = clampStr(patch.title, SCHEMA_LIMITS.OP_TITLE_MAX) || 'Registro';
    if (patch.category !== undefined) clean.category = clampStr(patch.category, SCHEMA_LIMITS.INVENTORY_CATEGORY_MAX);
    if (patch.sector !== undefined) clean.sector = clampStr(patch.sector, SCHEMA_LIMITS.SETOR_MAX);
    if (patch.canteiro !== undefined) clean.canteiro = clampStr(patch.canteiro, SCHEMA_LIMITS.NUMERO_CANTEIRO_MAX);
    if (patch.cropPlot !== undefined) clean.cropPlot = clampStr(patch.cropPlot, SCHEMA_LIMITS.CROP_PLOT_MAX);
    if (patch.tempo !== undefined) clean.tempo = clampStr(patch.tempo, SCHEMA_LIMITS.TEMPO_MAX);
    if (patch.quantity !== undefined) clean.quantity = clampNum(patch.quantity);
    if (patch.quantityText !== undefined) clean.quantityText = clampStr(patch.quantityText, SCHEMA_LIMITS.QUANTIDADE_MAX);
    if (patch.unit !== undefined) clean.unit = clampStr(patch.unit, SCHEMA_LIMITS.UNIT_MAX) || 'un';
    if (patch.unitPrice !== undefined) clean.unitPrice = clampNum(patch.unitPrice);
    if (patch.totalValue !== undefined) clean.totalValue = clampNum(patch.totalValue, 0, 100000000);
    if (patch.counterparty !== undefined) clean.counterparty = clampStr(patch.counterparty, SCHEMA_LIMITS.PROCEDENCIA_MAX);
    if (patch.responsible !== undefined) clean.responsible = clampStr(patch.responsible, SCHEMA_LIMITS.RESPONSAVEL_MAX);
    if (patch.notes !== undefined) clean.notes = clampStr(patch.notes, SCHEMA_LIMITS.OBSERVACOES_MAX);
    if (patch.status !== undefined) clean.status = patch.status;

    await updateDoc(doc(db, 'workspaces', userId, 'operations', opId), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteFarmOperation(userId: string, opId: string): Promise<void> {
  const path = `workspaces/${userId}/operations/${opId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', userId, 'operations', opId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearWorkspaceDatabase(
  userId: string,
  onProgress?: (deletedCount: number) => void
): Promise<number> {
  const subcollections = [
    'entries',
    'operations',
    'inventory',
    'sectors',
    'reminders',
    'attachments',
  ] as const;

  let totalDeleted = 0;

  for (const colName of subcollections) {
    const colPath = `workspaces/${userId}/${colName}`;
    try {
      while (true) {
        const q = query(
          collection(db, 'workspaces', userId, colName),
          where('userId', '==', userId),
          limit(200)
        );
        const snap = await getDocs(q);
        if (snap.empty) break;

        const batch = writeBatch(db);
        for (const docSnap of snap.docs) {
          batch.delete(docSnap.ref);
        }
        await batch.commit();
        totalDeleted += snap.size;
        onProgress?.(totalDeleted);

        if (snap.size < 200) break;
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, colPath);
    }
  }

  return totalDeleted;
}


