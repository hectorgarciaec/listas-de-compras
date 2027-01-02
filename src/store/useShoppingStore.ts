import { create } from 'zustand';
import {
  APP_PROPERTY_KEY,
  APP_PROPERTY_VALUE,
  DRIVE_DEFAULT_PHOTOS_FOLDER_ID,
  DRIVE_MAIN_SHEET_ID,
  LIST_FILE_PREFIX,
  type PendingInvitation,
  type ProductItem,
  type ShoppingListData,
  type StoreGroupMode,
  type SyncState,
  type UserProfile,
} from '../types/shopping';
import {
  calculateProductTotal,
  extractDisplayNameFromFileName,
  generateId,
  normalizeName,
} from '../utils/calculations';
import { loadStorageItem, removeStorageItem, saveStorageItem } from '../utils/storage';
import { createDemoInvitations, createDemoLists, DEMO_USER } from '../services/demoData';
import {
  attemptSilentTokenRefresh,
  consumeOAuthRedirectCallback,
  getStoredSession,
  isGoogleConfigured,
  signInWithGoogle,
  signOutGoogle,
} from '../services/googleAuth';
import {
  deleteDriveFile,
  ensureListPhotosFolder,
  ensureSpreadsheetAppProperties,
  listShoppingSpreadsheets,
  renameDriveFile,
  shareFileWithEmail,
  uploadProductPhotoToDrive,
} from '../services/googleDrive';
import {
  createShoppingSpreadsheet,
  getGoogleSheetUrl,
  readShoppingSpreadsheet,
  writeShoppingSpreadsheet,
} from '../services/googleSheets';
import type { CompressedImage } from '../utils/image';

const CACHE_KEY = 'shopping_app_lists_cache_v1';
const PENDING_QUEUE_KEY = 'shopping_app_pending_sync_v1';
const DEMO_MODE_KEY = 'shopping_app_demo_active';
const STORE_GROUP_MODES_KEY = 'shopping_app_store_group_modes_v1';

function loadStoreGroupModes(): Record<string, StoreGroupMode> {
  try {
    const raw = localStorage.getItem(STORE_GROUP_MODES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, StoreGroupMode>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveStoreGroupModes(modes: Record<string, StoreGroupMode>) {
  try {
    localStorage.setItem(STORE_GROUP_MODES_KEY, JSON.stringify(modes));
  } catch {
    // Ignore storage errors
  }
}

function storeModeKey(listId: string | null, storeName: string): string {
  return `${listId ?? 'default'}::${storeName.trim().toLowerCase()}`;
}

interface StoreState {
  initialized: boolean;
  user: UserProfile | null;
  sessionExpired: boolean;
  isDemoMode: boolean;
  googleConfigured: boolean;
  lists: ShoppingListData[];
  sharedPendingLists: ShoppingListData[];
  invitations: PendingInvitation[];
  activeListId: string | null;
  activeStoreName: string | null;
  storeGroupModes: Record<string, StoreGroupMode>;
  syncState: SyncState;
  lastSyncedAt: string | null;
  toastMessage: string | null;
  errorMessage: string | null;
  pendingSyncListIds: string[];

  // Lifecycle
  initialize: () => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  enterDemoMode: () => Promise<void>;
  logout: () => Promise<void>;
  syncNow: () => Promise<void>;
  clearToast: () => void;
  showToast: (msg: string) => void;

  // Lists
  selectList: (listId: string) => void;
  createList: (name: string) => Promise<void>;
  renameList: (listId: string, newName: string) => Promise<void>;
  deleteList: (listId: string) => Promise<void>;
  getActiveSheetUrl: () => string | null;

  // Stores
  selectStore: (storeName: string) => void;
  getStoreGroupMode: (storeName: string) => StoreGroupMode;
  setStoreGroupMode: (storeName: string, mode: StoreGroupMode) => void;
  addStore: (name: string) => void;
  renameStore: (storeId: string, newName: string) => void;
  deleteStore: (storeId: string) => void;

  // Categories
  addOrReuseCategory: (categoryName: string, storeName?: string) => void;
  renameCategory: (categoryId: string, newName: string) => void;
  deleteCategory: (categoryId: string) => void;

  // Products
  addProduct: (params: {
    storeName: string;
    categoryName: string;
    name: string;
    quantity: number;
    unitPrice: number;
    location?: string;
    photo?: CompressedImage | null;
  }) => Promise<void>;
  updateProduct: (
    productId: string,
    patch: Partial<
      Pick<
        ProductItem,
        'name' | 'quantity' | 'unitPrice' | 'photoUrl' | 'checked' | 'categoryName' | 'location'
      >
    >
  ) => void;
  updateProductPhoto: (productId: string, image: CompressedImage) => Promise<void>;
  removeProductPhoto: (productId: string) => void;
  deleteProduct: (productId: string) => void;
  toggleProductChecked: (productId: string) => void;
  reorderProductsInCategory: (
    storeName: string,
    categoryName: string,
    orderedProductIds: string[]
  ) => void;
  moveProductToCategory: (
    productId: string,
    targetCategoryName: string,
    targetOrder?: number
  ) => void;
  moveProductToLocation: (
    productId: string,
    targetLocation: string,
    targetOrder?: number
  ) => void;
  uncheckAllCheckedProducts: () => void;

  // Collaboration / Sharing
  shareActiveList: (email: string) => Promise<void>;
  acceptInvitation: (listId: string) => Promise<void>;
  rejectInvitation: (listId: string) => Promise<void>;
}

const syncTimers = new Map<string, ReturnType<typeof setTimeout>>();
let isSyncInFlight = false;
let localMutationVersion = 0;

function persistCache(lists: ShoppingListData[], activeListId: string | null) {
  void saveStorageItem(CACHE_KEY, JSON.stringify({ lists, activeListId }));
}

function scheduleBackgroundSync(
  listId: string,
  get: () => StoreState,
  set: (partial: Partial<StoreState>) => void
) {
  const existing = syncTimers.get(listId);
  if (existing) clearTimeout(existing);

  const pending = new Set(get().pendingSyncListIds);
  pending.add(listId);
  const pendingArr = Array.from(pending);
  set({ pendingSyncListIds: pendingArr });
  void saveStorageItem(PENDING_QUEUE_KEY, JSON.stringify(pendingArr));

  if (get().isDemoMode) {
    // Persist demo locally and mark synced
    persistCache(get().lists, get().activeListId);
    const now = new Date().toISOString();
    set({
      syncState: 'synced',
      lastSyncedAt: now,
      pendingSyncListIds: [],
    });
    void removeStorageItem(PENDING_QUEUE_KEY);
    return;
  }

  const timer = setTimeout(async () => {
    syncTimers.delete(listId);
    const list = get().lists.find((l) => l.id === listId);
    if (!list) return;

    if (!navigator.onLine) {
      set({ syncState: 'offline' });
      return;
    }

    set({ syncState: 'syncing' });
    try {
      await writeShoppingSpreadsheet({
        spreadsheetId: list.id,
        stores: list.stores,
        categories: list.categories,
        products: list.products,
        shares: list.shares,
      });
      const now = new Date().toISOString();
      const updatedPending = get().pendingSyncListIds.filter((id) => id !== listId);
      set({
        syncState: 'synced',
        lastSyncedAt: now,
        pendingSyncListIds: updatedPending,
        errorMessage: null,
        lists: get().lists.map((l) => (l.id === listId ? { ...l, lastSyncedAt: now } : l)),
      });
      persistCache(get().lists, get().activeListId);
      void saveStorageItem(PENDING_QUEUE_KEY, JSON.stringify(updatedPending));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al sincronizar con Google Sheets.';
      const isAuthExpired = msg.includes('(401)') || msg.toLowerCase().includes('sesión expirada');
      if (isAuthExpired) {
        set({
          syncState: 'offline',
          sessionExpired: true,
          errorMessage: msg,
        });
        attemptSilentTokenRefresh(get().user?.email);
      } else {
        set({
          syncState: navigator.onLine ? 'error' : 'offline',
          errorMessage: msg,
        });
        get().showToast('No se pudo guardar en Google Sheets; se reintentará al reconectar.');
      }
    }
  }, 550);

  syncTimers.set(listId, timer);
}

function mutateActiveList(
  get: () => StoreState,
  set: (partial: Partial<StoreState>) => void,
  updater: (list: ShoppingListData) => ShoppingListData
) {
  const { activeListId, lists } = get();
  if (!activeListId) return;
  localMutationVersion += 1;
  const nextLists = lists.map((l) => (l.id === activeListId ? updater(l) : l));
  set({ lists: nextLists });
  persistCache(nextLists, activeListId);
  scheduleBackgroundSync(activeListId, get, set);
}

export const useShoppingStore = create<StoreState>((set, get) => ({
  initialized: false,
  user: null,
  sessionExpired: false,
  isDemoMode: false,
  googleConfigured: isGoogleConfigured(),
  lists: [],
  sharedPendingLists: [],
  invitations: [],
  activeListId: null,
  activeStoreName: null,
  storeGroupModes: loadStoreGroupModes(),
  syncState: 'idle',
  lastSyncedAt: null,
  toastMessage: null,
  errorMessage: null,
  pendingSyncListIds: [],

  showToast: (msg) => {
    set({ toastMessage: msg });
    setTimeout(() => {
      if (get().toastMessage === msg) set({ toastMessage: null });
    }, 3200);
  },

  clearToast: () => set({ toastMessage: null }),

  initialize: async () => {
    const googleConfigured = isGoogleConfigured();
    const cacheRaw = await loadStorageItem(CACHE_KEY);
    const pendingRaw = await loadStorageItem(PENDING_QUEUE_KEY);

    let cachedLists: ShoppingListData[] = [];
    let cachedActiveId: string | null = null;
    if (cacheRaw) {
      try {
        const parsed = JSON.parse(cacheRaw) as { lists?: ShoppingListData[]; activeListId?: string | null };
        cachedLists = parsed.lists ?? [];
        cachedActiveId = parsed.activeListId ?? null;
      } catch {
        cachedLists = [];
      }
    }

    let pendingIds: string[] = [];
    if (pendingRaw) {
      try {
        pendingIds = JSON.parse(pendingRaw) as string[];
      } catch {
        pendingIds = [];
      }
    }

    // 1. Check if Google just redirected back with `#access_token=...`
    // Load cachedLists & pendingIds FIRST so any offline/expired edits are flushed to Sheets!
    try {
      const callbackSession = await consumeOAuthRedirectCallback();
      if (callbackSession && 'token' in callbackSession) {
        await removeStorageItem(DEMO_MODE_KEY);
        const activeId =
          cachedActiveId && cachedLists.some((l) => l.id === cachedActiveId)
            ? cachedActiveId
            : cachedLists[0]?.id ?? null;
        const activeList = cachedLists.find((l) => l.id === activeId);
        set({
          initialized: true,
          googleConfigured,
          isDemoMode: false,
          sessionExpired: false,
          user: callbackSession.user,
          lists: cachedLists,
          activeListId: activeId,
          activeStoreName: activeList?.stores[0]?.name ?? null,
          pendingSyncListIds: pendingIds,
          errorMessage: null,
        });
        await get().syncNow();
        return;
      }
    } catch (err) {
      set({
        initialized: true,
        googleConfigured,
        user: null,
        isDemoMode: false,
        errorMessage:
          err instanceof Error ? err.message : 'No se pudo completar el inicio de sesión.',
      });
      return;
    }

    const demoFlag = await loadStorageItem(DEMO_MODE_KEY);

    if (demoFlag === 'true') {
      const demoLists = cachedLists.length > 0 ? cachedLists : createDemoLists();
      const demoInvs = createDemoInvitations();
      const activeId = cachedActiveId && demoLists.some((l) => l.id === cachedActiveId)
        ? cachedActiveId
        : demoLists[0]?.id ?? null;
      const activeList = demoLists.find((l) => l.id === activeId);
      set({
        initialized: true,
        googleConfigured,
        isDemoMode: true,
        user: DEMO_USER,
        lists: demoLists,
        sharedPendingLists: demoInvs.map((d) => d.listData),
        invitations: demoInvs.map((d) => d.invitation),
        activeListId: activeId,
        activeStoreName: activeList?.stores[0]?.name ?? null,
        syncState: 'synced',
        lastSyncedAt: new Date().toISOString(),
        pendingSyncListIds: pendingIds,
      });
      return;
    }

    const session = await getStoredSession();
    if (session.user) {
      const activeId = cachedActiveId && cachedLists.some((l) => l.id === cachedActiveId)
        ? cachedActiveId
        : cachedLists[0]?.id ?? null;
      const activeList = cachedLists.find((l) => l.id === activeId);
      const needsRefresh = session.isExpired || !session.token;
      set({
        initialized: true,
        googleConfigured,
        isDemoMode: false,
        sessionExpired: needsRefresh,
        user: session.user,
        lists: cachedLists,
        activeListId: activeId,
        activeStoreName: activeList?.stores[0]?.name ?? null,
        pendingSyncListIds: pendingIds,
        syncState: needsRefresh ? 'offline' : 'idle',
      });
      if (needsRefresh) {
        // Automatically renew token silently without forcing a manual tap
        attemptSilentTokenRefresh(session.user.email);
      } else {
        void get().syncNow();
      }
      return;
    }

    // No stored Google session yet: enter the app immediately in local mode (no blocking login wall)
    const localLists = cachedLists.length > 0 ? cachedLists : createDemoLists();
    const localInvs = createDemoInvitations();
    const activeId =
      cachedActiveId && localLists.some((l) => l.id === cachedActiveId)
        ? cachedActiveId
        : localLists[0]?.id ?? null;
    const activeList = localLists.find((l) => l.id === activeId);
    set({
      initialized: true,
      googleConfigured,
      isDemoMode: true,
      sessionExpired: false,
      user: DEMO_USER,
      lists: localLists,
      sharedPendingLists: localInvs.map((d) => d.listData),
      invitations: localInvs.map((d) => d.invitation),
      activeListId: activeId,
      activeStoreName: activeList?.stores[0]?.name ?? null,
      syncState: 'idle',
      lastSyncedAt: activeList?.lastSyncedAt ?? null,
      pendingSyncListIds: pendingIds,
    });
  },

  loginWithGoogle: async () => {
    try {
      const hint = get().user?.email;
      const result = await signInWithGoogle(false, hint);
      // Full-page redirect flow navigates away; result is null unless mocked
      if (result) {
        await removeStorageItem(DEMO_MODE_KEY);
        set({ user: result.user, isDemoMode: false, errorMessage: null });
        await get().syncNow();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo iniciar sesión con Google.';
      set({ errorMessage: msg });
      get().showToast(msg);
    }
  },

  enterDemoMode: async () => {
    await saveStorageItem(DEMO_MODE_KEY, 'true');
    const demoLists = createDemoLists();
    const demoInvs = createDemoInvitations();
    persistCache(demoLists, demoLists[0].id);
    set({
      isDemoMode: true,
      user: DEMO_USER,
      lists: demoLists,
      sharedPendingLists: demoInvs.map((d) => d.listData),
      invitations: demoInvs.map((d) => d.invitation),
      activeListId: demoLists[0].id,
      activeStoreName: demoLists[0].stores[0]?.name ?? null,
      syncState: 'synced',
      lastSyncedAt: new Date().toISOString(),
      errorMessage: null,
    });
    get().showToast('Modo Demo activo (sin Google Client ID).');
  },

  logout: async () => {
    syncTimers.forEach((t) => clearTimeout(t));
    syncTimers.clear();
    isSyncInFlight = false;
    if (!get().isDemoMode) {
      await signOutGoogle();
    }
    await removeStorageItem(DEMO_MODE_KEY);
    await removeStorageItem(CACHE_KEY);
    await removeStorageItem(PENDING_QUEUE_KEY);
    set({
      user: null,
      sessionExpired: false,
      isDemoMode: false,
      lists: [],
      sharedPendingLists: [],
      invitations: [],
      activeListId: null,
      activeStoreName: null,
      syncState: 'idle',
      lastSyncedAt: null,
      pendingSyncListIds: [],
    });
  },

  syncNow: async () => {
    const { isDemoMode, user } = get();
    if (!user) return;
    if (isSyncInFlight) return;
    if (isDemoMode) {
      const now = new Date().toISOString();
      set({ syncState: 'synced', lastSyncedAt: now });
      get().showToast('Sincronizado (Modo Demo).');
      return;
    }

    if (!navigator.onLine) {
      set({ syncState: 'offline' });
      return;
    }

    isSyncInFlight = true;
    const syncStartMutationVersion = localMutationVersion;
    set({ syncState: 'syncing' });
    try {
      // Flush any pending local writes first (cancel duplicate debounce timers)
      const pending = Array.from(new Set([...get().pendingSyncListIds, ...syncTimers.keys()]));
      for (const listId of pending) {
        const pendingTimer = syncTimers.get(listId);
        if (pendingTimer) {
          clearTimeout(pendingTimer);
          syncTimers.delete(listId);
        }
        const localList = get().lists.find((l) => l.id === listId);
        if (localList) {
          await writeShoppingSpreadsheet({
            spreadsheetId: localList.id,
            stores: localList.stores,
            categories: localList.categories,
            products: localList.products,
            shares: localList.shares,
          });
        }
      }
      if (pending.length > 0) {
        set({ pendingSyncListIds: [] });
        void removeStorageItem(PENDING_QUEUE_KEY);
      }

      const { owned, sharedWithMe } = await listShoppingSpreadsheets();
      const allMeta = [
        ...owned.map((f) => ({ file: f, isSharedWithMe: false })),
        ...sharedWithMe.map((f) => ({ file: f, isSharedWithMe: true })),
      ];

      const loadedLists: ShoppingListData[] = [];
      const pendingLists: ShoppingListData[] = [];
      const invitations: PendingInvitation[] = [];
      const myEmail = user.email.toLowerCase();

      for (const { file, isSharedWithMe } of allMeta) {
        const data = await readShoppingSpreadsheet(file.id);

        // If Gemini added rows missing IDs/Orden/Tienda/Categoria/Tachado, write back auto-healed metadata
        if (data.wasHealed) {
          void writeShoppingSpreadsheet({
            spreadsheetId: file.id,
            stores: data.stores,
            categories: data.categories,
            products: data.products,
            shares: data.shares,
          }).catch(() => undefined);
        }

        const resolvedPhotosFolderId =
          file.appProperties?.photosFolderId ||
          (file.id === DRIVE_MAIN_SHEET_ID ? DRIVE_DEFAULT_PHOTOS_FOLDER_ID : undefined);

        // Keep main Sheet tagged with fixed appProperties for fast, rename-proof resolution
        if (
          !isSharedWithMe &&
          file.id === DRIVE_MAIN_SHEET_ID &&
          (file.appProperties?.[APP_PROPERTY_KEY] !== APP_PROPERTY_VALUE ||
            !file.appProperties?.photosFolderId)
        ) {
          void ensureSpreadsheetAppProperties(file.id, DRIVE_DEFAULT_PHOTOS_FOLDER_ID).catch(
            () => undefined
          );
        }

        const listData: ShoppingListData = {
          id: file.id,
          name: extractDisplayNameFromFileName(file.name, LIST_FILE_PREFIX),
          fileName: file.name,
          ownerEmail: file.owners?.[0]?.emailAddress?.toLowerCase() || user.email,
          ownerName: file.owners?.[0]?.displayName || user.name,
          isSharedWithMe,
          photosFolderId: resolvedPhotosFolderId,
          stores: data.stores,
          categories: data.categories,
          products: data.products,
          shares: data.shares,
          lastSyncedAt: new Date().toISOString(),
        };

        if (isSharedWithMe) {
          const myShare = data.shares.find((s) => s.invitedEmail.toLowerCase() === myEmail);
          if (myShare && myShare.status === 'Pendiente') {
            pendingLists.push(listData);
            invitations.push({
              listId: file.id,
              listName: listData.name,
              invitedByName: myShare.invitedByName || listData.ownerName,
              invitedByEmail: myShare.invitedByEmail || listData.ownerEmail,
              invitedEmail: myEmail,
              status: 'Pendiente',
              date: myShare.date,
            });
            continue;
          }
          if (myShare && myShare.status === 'Rechazada') {
            continue;
          }
        }

        loadedLists.push(listData);
      }

      // Never overwrite local state if the user edited anything while this poll was reading
      if (
        localMutationVersion !== syncStartMutationVersion ||
        syncTimers.size > 0 ||
        get().pendingSyncListIds.length > 0
      ) {
        return;
      }

      const prevActiveId = get().activeListId;
      const nextActiveId =
        prevActiveId && loadedLists.some((l) => l.id === prevActiveId)
          ? prevActiveId
          : loadedLists[0]?.id ?? null;
      const nextActiveList = loadedLists.find((l) => l.id === nextActiveId);
      const prevStore = get().activeStoreName;
      const matchedStore = prevStore
        ? nextActiveList?.stores.find((s) => s.name.toLowerCase() === prevStore.toLowerCase())
        : undefined;
      const nextStore = matchedStore?.name ?? nextActiveList?.stores[0]?.name ?? null;

      const now = new Date().toISOString();
      persistCache(loadedLists, nextActiveId);
      set({
        lists: loadedLists,
        sharedPendingLists: pendingLists,
        invitations,
        activeListId: nextActiveId,
        activeStoreName: nextStore,
        syncState: 'synced',
        sessionExpired: false,
        lastSyncedAt: now,
        errorMessage: null,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error sincronizando con Google Drive.';
      const isAuthExpired = msg.includes('(401)') || msg.toLowerCase().includes('sesión expirada');
      if (isAuthExpired) {
        // Attempt silent renewal automatically before surfacing any banner
        attemptSilentTokenRefresh(get().user?.email);
      }
      set({
        syncState: navigator.onLine ? (isAuthExpired ? 'offline' : 'error') : 'offline',
        sessionExpired: isAuthExpired ? true : get().sessionExpired,
        errorMessage: msg,
      });
    } finally {
      isSyncInFlight = false;
    }
  },

  selectList: (listId) => {
    const target = get().lists.find((l) => l.id === listId);
    if (!target) return;
    set({
      activeListId: listId,
      activeStoreName: target.stores[0]?.name ?? null,
    });
    persistCache(get().lists, listId);
  },

  createList: async (name) => {
    const clean = normalizeName(name);
    if (!clean) return;
    const { isDemoMode, user, lists } = get();
    if (!user) return;

    if (isDemoMode) {
      const newList: ShoppingListData = {
        id: generateId('demo_sheet'),
        name: clean,
        fileName: `${LIST_FILE_PREFIX}${clean}`,
        ownerEmail: user.email,
        ownerName: user.name,
        isSharedWithMe: false,
        lastSyncedAt: new Date().toISOString(),
        stores: [{ id: generateId('t'), name: 'Supermercado', order: 1 }],
        categories: [{ id: generateId('c'), storeName: 'Supermercado', name: 'General', order: 1 }],
        products: [],
        shares: [],
      };
      const nextLists = [...lists, newList];
      set({
        lists: nextLists,
        activeListId: newList.id,
        activeStoreName: newList.stores[0].name,
      });
      persistCache(nextLists, newList.id);
      get().showToast(`Lista "${clean}" creada.`);
      return;
    }

    set({ syncState: 'syncing' });
    try {
      const created = await createShoppingSpreadsheet(clean);
      const newList: ShoppingListData = {
        id: created.spreadsheetId,
        name: clean,
        fileName: created.fileName,
        ownerEmail: user.email,
        ownerName: user.name,
        isSharedWithMe: false,
        photosFolderId: created.photosFolderId,
        stores: [],
        categories: [],
        products: [],
        shares: [],
        lastSyncedAt: new Date().toISOString(),
      };
      const nextLists = [...lists, newList];
      set({
        lists: nextLists,
        activeListId: newList.id,
        activeStoreName: null,
        syncState: 'synced',
        lastSyncedAt: new Date().toISOString(),
      });
      persistCache(nextLists, newList.id);
      get().showToast(`Google Sheet "${clean}" creado.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo crear la lista.';
      set({ syncState: 'error', errorMessage: msg });
      get().showToast(msg);
    }
  },

  renameList: async (listId, newName) => {
    const clean = normalizeName(newName);
    if (!clean) return;
    const { isDemoMode, lists } = get();
    const fileName = `${LIST_FILE_PREFIX}${clean}`;

    const nextLists = lists.map((l) => (l.id === listId ? { ...l, name: clean, fileName } : l));
    set({ lists: nextLists });
    persistCache(nextLists, get().activeListId);

    if (!isDemoMode) {
      try {
        await renameDriveFile(listId, clean);
      } catch (err) {
        get().showToast(err instanceof Error ? err.message : 'Error renombrando en Drive.');
      }
    }
    get().showToast('Lista renombrada.');
  },

  deleteList: async (listId) => {
    const { isDemoMode, lists, activeListId } = get();
    const nextLists = lists.filter((l) => l.id !== listId);
    const nextActiveId =
      activeListId === listId ? nextLists[0]?.id ?? null : activeListId;
    const nextActiveList = nextLists.find((l) => l.id === nextActiveId);

    set({
      lists: nextLists,
      activeListId: nextActiveId,
      activeStoreName: nextActiveList?.stores[0]?.name ?? null,
    });
    persistCache(nextLists, nextActiveId);

    if (!isDemoMode) {
      try {
        await deleteDriveFile(listId);
      } catch (err) {
        get().showToast(err instanceof Error ? err.message : 'Error eliminando archivo en Drive.');
      }
    }
    get().showToast('Lista eliminada.');
  },

  getActiveSheetUrl: () => {
    const active = get().lists.find((l) => l.id === get().activeListId);
    if (!active || get().isDemoMode) return null;
    return getGoogleSheetUrl(active.id);
  },

  selectStore: (storeName) => set({ activeStoreName: storeName }),

  getStoreGroupMode: (storeName) => {
    const key = storeModeKey(get().activeListId, storeName);
    return get().storeGroupModes[key] ?? 'category';
  },

  setStoreGroupMode: (storeName, mode) => {
    const key = storeModeKey(get().activeListId, storeName);
    const next = { ...get().storeGroupModes, [key]: mode };
    saveStoreGroupModes(next);
    set({ storeGroupModes: next });
  },

  addStore: (name) => {
    const clean = normalizeName(name);
    if (!clean) return;
    mutateActiveList(get, set, (list) => {
      if (list.stores.some((s) => s.name.toLowerCase() === clean.toLowerCase())) return list;
      const newStore = {
        id: generateId('t'),
        name: clean,
        order: list.stores.length + 1,
      };
      return {
        ...list,
        stores: [...list.stores, newStore],
      };
    });
    set({ activeStoreName: clean });
    get().showToast(`Tienda "${clean}" agregada.`);
  },

  renameStore: (storeId, newName) => {
    const clean = normalizeName(newName);
    if (!clean) return;
    let oldName = '';
    let didRename = false;
    const activeList = get().lists.find((l) => l.id === get().activeListId);
    const target = activeList?.stores.find((s) => s.id === storeId);
    if (!target) return;
    if (target.name === clean) return;

    const duplicate = activeList?.stores.some(
      (s) => s.id !== storeId && s.name.toLowerCase() === clean.toLowerCase()
    );
    if (duplicate) {
      get().showToast(`Ya existe la tienda "${clean}" en esta lista.`);
      return;
    }

    oldName = target.name;
    const oldLower = oldName.toLowerCase();
    mutateActiveList(get, set, (list) => {
      didRename = true;
      return {
        ...list,
        stores: list.stores.map((s) => (s.id === storeId ? { ...s, name: clean } : s)),
        categories: list.categories.map((c) =>
          c.storeName.toLowerCase() === oldLower ? { ...c, storeName: clean } : c
        ),
        products: list.products.map((p) =>
          p.storeName.toLowerCase() === oldLower
            ? { ...p, storeName: clean, updatedAt: new Date().toISOString() }
            : p
        ),
      };
    });

    if (didRename) {
      const updates: Partial<StoreState> = {};
      if (get().activeStoreName?.toLowerCase() === oldLower) {
        updates.activeStoreName = clean;
      }
      const oldModeKey = storeModeKey(get().activeListId, oldName);
      const newModeKey = storeModeKey(get().activeListId, clean);
      if (get().storeGroupModes[oldModeKey]) {
        const nextModes = { ...get().storeGroupModes, [newModeKey]: get().storeGroupModes[oldModeKey] };
        delete nextModes[oldModeKey];
        saveStoreGroupModes(nextModes);
        updates.storeGroupModes = nextModes;
      }
      if (Object.keys(updates).length > 0) set(updates);
      get().showToast(`Tienda renombrada a "${clean}".`);
    }
  },

  deleteStore: (storeId) => {
    let removedName = '';
    mutateActiveList(get, set, (list) => {
      const target = list.stores.find((s) => s.id === storeId);
      if (!target) return list;
      removedName = target.name;
      return {
        ...list,
        stores: list.stores.filter((s) => s.id !== storeId),
        categories: list.categories.filter((c) => c.storeName !== removedName),
        products: list.products.filter((p) => p.storeName !== removedName),
      };
    });
    const activeList = get().lists.find((l) => l.id === get().activeListId);
    if (get().activeStoreName === removedName) {
      set({ activeStoreName: activeList?.stores[0]?.name ?? null });
    }
  },

  addOrReuseCategory: (categoryName, storeName) => {
    const clean = normalizeName(categoryName);
    const targetStore = storeName || get().activeStoreName;
    if (!clean || !targetStore) return;

    mutateActiveList(get, set, (list) => {
      const exists = list.categories.some(
        (c) =>
          c.storeName.toLowerCase() === targetStore.toLowerCase() &&
          c.name.toLowerCase() === clean.toLowerCase()
      );
      if (exists) return list;
      const storeCats = list.categories.filter(
        (c) => c.storeName.toLowerCase() === targetStore.toLowerCase()
      );
      return {
        ...list,
        categories: [
          ...list.categories,
          {
            id: generateId('c'),
            storeName: targetStore,
            name: clean,
            order: storeCats.length + 1,
          },
        ],
      };
    });
    get().showToast(`Categoría "${clean}" agregada.`);
  },

  renameCategory: (categoryId, newName) => {
    const clean = normalizeName(newName);
    if (!clean) return;
    mutateActiveList(get, set, (list) => {
      const target = list.categories.find((c) => c.id === categoryId);
      if (!target) return list;
      const oldName = target.name;
      if (oldName.toLowerCase() === clean.toLowerCase()) {
        return {
          ...list,
          categories: list.categories.map((c) =>
            c.id === categoryId ? { ...c, name: clean } : c
          ),
        };
      }
      // Prevent duplicate category names inside the same store
      const duplicate = list.categories.some(
        (c) =>
          c.id !== categoryId &&
          c.storeName.toLowerCase() === target.storeName.toLowerCase() &&
          c.name.toLowerCase() === clean.toLowerCase()
      );
      if (duplicate) {
        get().showToast(`Ya existe la categoría "${clean}" en esta tienda.`);
        return list;
      }
      return {
        ...list,
        categories: list.categories.map((c) =>
          c.id === categoryId ? { ...c, name: clean } : c
        ),
        products: list.products.map((p) =>
          p.storeName.toLowerCase() === target.storeName.toLowerCase() &&
          p.categoryName.toLowerCase() === oldName.toLowerCase()
            ? { ...p, categoryName: clean, updatedAt: new Date().toISOString() }
            : p
        ),
      };
    });
    get().showToast(`Categoría renombrada a "${clean}".`);
  },

  deleteCategory: (categoryId) => {
    let removedName = '';
    mutateActiveList(get, set, (list) => {
      const target = list.categories.find((c) => c.id === categoryId);
      if (!target) return list;
      removedName = target.name;
      return {
        ...list,
        categories: list.categories.filter((c) => c.id !== categoryId),
        products: list.products.filter(
          (p) =>
            !(
              p.storeName.toLowerCase() === target.storeName.toLowerCase() &&
              p.categoryName.toLowerCase() === target.name.toLowerCase()
            )
        ),
      };
    });
    if (removedName) get().showToast(`Categoría "${removedName}" eliminada.`);
  },

  addProduct: async ({ storeName, categoryName, name, quantity, unitPrice, location, photo }) => {
    const cleanName = normalizeName(name);
    if (!cleanName) return;
    const qty = Number.isFinite(quantity) && quantity >= 0 ? quantity : 1;
    const price = Number.isFinite(unitPrice) && unitPrice >= 0 ? unitPrice : 0;
    const activeList = get().lists.find((l) => l.id === get().activeListId);
    if (!activeList) return;

    let photoUrl = '';
    if (photo) {
      if (get().isDemoMode) {
        photoUrl = photo.dataUrl;
      } else {
        try {
          const folderId =
            activeList.photosFolderId ||
            (await ensureListPhotosFolder(activeList.name, activeList.id));
          photoUrl = await uploadProductPhotoToDrive({
            blob: photo.blob,
            mimeType: photo.mimeType,
            fileName: `${generateId('img')}.${photo.extension}`,
            photosFolderId: folderId,
          });
        } catch {
          photoUrl = photo.dataUrl;
          get().showToast('Foto guardada localmente (se reintentará subir).');
        }
      }
    }

    const now = new Date().toISOString();
    mutateActiveList(get, set, (list) => {
      const existingInCat = list.products.filter(
        (p) =>
          p.storeName.toLowerCase() === storeName.toLowerCase() &&
          p.categoryName.toLowerCase() === categoryName.toLowerCase()
      );
      const newProd: ProductItem = {
        id: generateId('p'),
        storeName,
        categoryName,
        order: existingInCat.length + 1,
        name: cleanName,
        quantity: qty,
        unitPrice: price,
        totalPrice: calculateProductTotal(qty, price),
        photoUrl,
        checked: false,
        updatedAt: now,
        location: normalizeName(location ?? ''),
      };
      return {
        ...list,
        products: [...list.products, newProd],
      };
    });
  },

  updateProduct: (productId, patch) => {
    const now = new Date().toISOString();
    mutateActiveList(get, set, (list) => ({
      ...list,
      products: list.products.map((p) => {
        if (p.id !== productId) return p;
        const nextQty = patch.quantity !== undefined ? Math.max(0, patch.quantity) : p.quantity;
        const nextUnit = patch.unitPrice !== undefined ? Math.max(0, patch.unitPrice) : p.unitPrice;
        const nextCategory =
          patch.categoryName !== undefined
            ? normalizeName(patch.categoryName) || p.categoryName
            : p.categoryName;
        const nextLocation =
          patch.location !== undefined ? normalizeName(patch.location) : p.location ?? '';
        return {
          ...p,
          ...patch,
          name: patch.name !== undefined ? normalizeName(patch.name) || p.name : p.name,
          categoryName: nextCategory,
          location: nextLocation,
          quantity: nextQty,
          unitPrice: nextUnit,
          totalPrice: calculateProductTotal(nextQty, nextUnit),
          updatedAt: now,
        };
      }),
    }));
  },

  updateProductPhoto: async (productId, image) => {
    // Show immediately optimistically
    get().updateProduct(productId, { photoUrl: image.dataUrl });
    if (get().isDemoMode) return;

    const activeList = get().lists.find((l) => l.id === get().activeListId);
    if (!activeList) return;
    try {
      const folderId =
        activeList.photosFolderId ||
        (await ensureListPhotosFolder(activeList.name, activeList.id));
      const driveUrl = await uploadProductPhotoToDrive({
        blob: image.blob,
        mimeType: image.mimeType,
        fileName: `${productId}_${Date.now()}.${image.extension}`,
        photosFolderId: folderId,
      });
      get().updateProduct(productId, { photoUrl: driveUrl });
      get().showToast('Foto actualizada en Google Drive.');
    } catch {
      get().showToast('No se pudo subir la foto a Drive.');
    }
  },

  removeProductPhoto: (productId) => {
    get().updateProduct(productId, { photoUrl: '' });
  },

  deleteProduct: (productId) => {
    mutateActiveList(get, set, (list) => ({
      ...list,
      products: list.products.filter((p) => p.id !== productId),
    }));
  },

  toggleProductChecked: (productId) => {
    mutateActiveList(get, set, (list) => ({
      ...list,
      products: list.products.map((p) =>
        p.id === productId
          ? { ...p, checked: !p.checked, updatedAt: new Date().toISOString() }
          : p
      ),
    }));
  },

  reorderProductsInCategory: (storeName, categoryName, orderedProductIds) => {
    const orderMap = new Map<string, number>();
    orderedProductIds.forEach((id, idx) => orderMap.set(id, idx + 1));
    mutateActiveList(get, set, (list) => ({
      ...list,
      products: list.products.map((p) => {
        if (
          p.storeName.toLowerCase() !== storeName.toLowerCase() ||
          p.categoryName.toLowerCase() !== categoryName.toLowerCase()
        ) {
          return p;
        }
        const newOrder = orderMap.get(p.id);
        return newOrder !== undefined ? { ...p, order: newOrder } : p;
      }),
    }));
  },

  moveProductToCategory: (productId, targetCategoryName, targetOrder) => {
    const cleanCat = normalizeName(targetCategoryName);
    if (!cleanCat) return;
    const now = new Date().toISOString();
    mutateActiveList(get, set, (list) => {
      const targetProd = list.products.find((p) => p.id === productId);
      if (!targetProd) return list;

      const storeLower = targetProd.storeName.toLowerCase();
      const targetCatLower = cleanCat.toLowerCase();
      const destItems = list.products
        .filter(
          (p) =>
            p.id !== productId &&
            p.storeName.toLowerCase() === storeLower &&
            p.categoryName.toLowerCase() === targetCatLower
        )
        .sort((a, b) => a.order - b.order);

      const insertIdx =
        targetOrder !== undefined
          ? Math.max(0, Math.min(destItems.length, targetOrder - 1))
          : destItems.length;

      const updatedProd: ProductItem = {
        ...targetProd,
        categoryName: cleanCat,
        updatedAt: now,
      };
      destItems.splice(insertIdx, 0, updatedProd);
      const orderMap = new Map<string, number>();
      destItems.forEach((item, idx) => orderMap.set(item.id, idx + 1));

      return {
        ...list,
        products: list.products.map((p) => {
          if (p.id === productId) {
            return { ...updatedProd, order: orderMap.get(p.id) ?? insertIdx + 1 };
          }
          const nextOrder = orderMap.get(p.id);
          return nextOrder !== undefined ? { ...p, order: nextOrder } : p;
        }),
      };
    });
  },

  moveProductToLocation: (productId, targetLocation, targetOrder) => {
    const cleanLoc = normalizeName(targetLocation);
    const now = new Date().toISOString();
    mutateActiveList(get, set, (list) => {
      const targetProd = list.products.find((p) => p.id === productId);
      if (!targetProd) return list;

      const storeLower = targetProd.storeName.toLowerCase();
      const destItems = list.products
        .filter(
          (p) =>
            p.id !== productId &&
            p.storeName.toLowerCase() === storeLower &&
            normalizeName(p.location ?? '').toLowerCase() === cleanLoc.toLowerCase()
        )
        .sort((a, b) => a.order - b.order);

      const insertIdx =
        targetOrder !== undefined
          ? Math.max(0, Math.min(destItems.length, targetOrder - 1))
          : destItems.length;

      const updatedProd: ProductItem = {
        ...targetProd,
        location: cleanLoc,
        updatedAt: now,
      };
      destItems.splice(insertIdx, 0, updatedProd);
      const orderMap = new Map<string, number>();
      destItems.forEach((item, idx) => orderMap.set(item.id, idx + 1));

      return {
        ...list,
        products: list.products.map((p) => {
          if (p.id === productId) {
            return { ...updatedProd, order: orderMap.get(p.id) ?? insertIdx + 1 };
          }
          const nextOrder = orderMap.get(p.id);
          return nextOrder !== undefined ? { ...p, order: nextOrder } : p;
        }),
      };
    });
  },

  uncheckAllCheckedProducts: () => {
    const now = new Date().toISOString();
    mutateActiveList(get, set, (list) => ({
      ...list,
      products: list.products.map((p) => (p.checked ? { ...p, checked: false, updatedAt: now } : p)),
    }));
    get().showToast('Todos los productos han sido desmarcados.');
  },

  shareActiveList: async (email) => {
    const cleanEmail = email.trim().toLowerCase();
    const { isDemoMode, user, activeListId, lists } = get();
    const activeList = lists.find((l) => l.id === activeListId);
    if (!cleanEmail || !cleanEmail.includes('@') || !activeList || !user) return;

    if (!isDemoMode) {
      await shareFileWithEmail(activeList.id, cleanEmail, 'writer');
      if (activeList.photosFolderId) {
        await shareFileWithEmail(activeList.photosFolderId, cleanEmail, 'writer').catch(
          () => undefined
        );
      }
    }

    mutateActiveList(get, set, (list) => {
      const exists = list.shares.some((s) => s.invitedEmail.toLowerCase() === cleanEmail);
      const entry = {
        invitedEmail: cleanEmail,
        invitedName: cleanEmail.split('@')[0],
        invitedByName: user.name,
        invitedByEmail: user.email,
        status: 'Pendiente' as const,
        date: new Date().toISOString(),
      };
      return {
        ...list,
        shares: exists
          ? list.shares.map((s) => (s.invitedEmail.toLowerCase() === cleanEmail ? entry : s))
          : [...list.shares, entry],
      };
    });

    get().showToast(`Invitación enviada a ${cleanEmail}.`);
  },

  acceptInvitation: async (listId) => {
    const { isDemoMode, user, sharedPendingLists, invitations, lists } = get();
    if (!user) return;
    const target = sharedPendingLists.find((l) => l.id === listId);
    if (!target) return;

    const myEmail = user.email.toLowerCase();
    const updatedList: ShoppingListData = {
      ...target,
      shares: target.shares.map((s) =>
        s.invitedEmail.toLowerCase() === myEmail
          ? { ...s, invitedName: user.name, status: 'Aceptada' as const }
          : s
      ),
    };

    const nextLists = lists.some((l) => l.id === listId)
      ? lists.map((l) => (l.id === listId ? updatedList : l))
      : [...lists, updatedList];

    set({
      lists: nextLists,
      sharedPendingLists: sharedPendingLists.filter((l) => l.id !== listId),
      invitations: invitations.filter((i) => i.listId !== listId),
      activeListId: listId,
      activeStoreName: updatedList.stores[0]?.name ?? null,
    });
    persistCache(nextLists, listId);

    if (!isDemoMode) {
      await writeShoppingSpreadsheet({
        spreadsheetId: updatedList.id,
        stores: updatedList.stores,
        categories: updatedList.categories,
        products: updatedList.products,
        shares: updatedList.shares,
      });
    }
    get().showToast(`Lista "${updatedList.name}" aceptada.`);
  },

  rejectInvitation: async (listId) => {
    const { isDemoMode, user, sharedPendingLists, invitations } = get();
    if (!user) return;
    const target = sharedPendingLists.find((l) => l.id === listId);
    if (!target) return;

    const myEmail = user.email.toLowerCase();
    const updatedShares = target.shares.map((s) =>
      s.invitedEmail.toLowerCase() === myEmail
        ? { ...s, status: 'Rechazada' as const }
        : s
    );

    set({
      sharedPendingLists: sharedPendingLists.filter((l) => l.id !== listId),
      invitations: invitations.filter((i) => i.listId !== listId),
    });

    if (!isDemoMode) {
      await writeShoppingSpreadsheet({
        spreadsheetId: target.id,
        stores: target.stores,
        categories: target.categories,
        products: target.products,
        shares: updatedShares,
      });
    }
    get().showToast(`Invitación rechazada.`);
  },
}));
