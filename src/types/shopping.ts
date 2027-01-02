export interface UserProfile {
  email: string;
  name: string;
  picture?: string;
}

export interface StoreItem {
  id: string;
  name: string;
  order: number;
}

export interface CategoryItem {
  id: string;
  storeName: string;
  name: string;
  order: number;
}

export interface ProductItem {
  id: string;
  storeName: string;
  categoryName: string;
  order: number;
  name: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  photoUrl: string;
  checked: boolean;
  updatedAt: string;
  location?: string;
}

export type StoreGroupMode = 'category' | 'location';

export type ShareStatus = 'Pendiente' | 'Aceptada' | 'Rechazada';

export interface ShareEntry {
  invitedEmail: string;
  invitedName: string;
  invitedByName: string;
  invitedByEmail: string;
  status: ShareStatus;
  date: string;
}

export interface ShoppingListData {
  id: string; // Google Sheet fileId
  name: string; // Display name (without "Lista de Compras - ")
  fileName: string; // Full Drive file name
  ownerEmail: string;
  ownerName: string;
  isSharedWithMe: boolean;
  photosFolderId?: string;
  stores: StoreItem[];
  categories: CategoryItem[];
  products: ProductItem[];
  shares: ShareEntry[];
  lastSyncedAt?: string;
}

export interface PendingInvitation {
  listId: string;
  listName: string;
  invitedByName: string;
  invitedByEmail: string;
  invitedEmail: string;
  status: ShareStatus;
  date: string;
}

export type SyncState = 'idle' | 'syncing' | 'synced' | 'offline' | 'error';

export interface SheetSyncOperation {
  id: string;
  listId: string;
  createdAt: string;
  type: 'FULL_SYNC';
}

// Fixed Google Drive IDs (primary resources resolved by ID, never by name)
export const DRIVE_ROOT_FOLDER_ID = '1bZ_8EG-7bxqQCCqu-apaCIQ5AVpaQzUl';
export const DRIVE_MAIN_SHEET_ID = '1vuWZvloo4IE2xD_oUcuYBLQrazHDvBB3TPysmJXWA4c';
export const DRIVE_DEFAULT_PHOTOS_FOLDER_ID = '1iOpILlVIPQWn_CLOG-70AVwydadCJa_V';

// Fallback names / prefixes (used only if fixed IDs are inaccessible by another account)
export const DRIVE_APP_FOLDER = 'ListasDeComprasApp';
export const DRIVE_PHOTOS_FOLDER = 'Fotos';
export const LIST_FILE_PREFIX = 'Lista de Compras - ';
export const APP_PROPERTY_KEY = 'app';
export const APP_PROPERTY_VALUE = 'shopping_list_sheets';
export const APP_VERSION_KEY = 'version';
export const APP_VERSION_VALUE = '1';

export const SHEET_TABS = {
  TIENDAS: 'Tiendas',
  CATEGORIAS: 'Categorias',
  PRODUCTOS: 'Productos',
  COMPARTIDOS: 'Compartidos',
} as const;
