import type {
  CategoryItem,
  ProductItem,
  ShareEntry,
  ShareStatus,
  ShoppingListData,
  StoreItem,
} from '../types/shopping';

export function generateId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36).slice(-5);
  return `${prefix}_${ts}${rand}`;
}

export function normalizeName(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

export function parseNumericValue(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    // Strip currency symbols and whitespace; support comma decimal if needed
    const cleaned = value.replace(/[^0-9.,-]/g, '').trim();
    if (!cleaned) return fallback;
    const normalized =
      cleaned.includes(',') && !cleaned.includes('.')
        ? cleaned.replace(',', '.')
        : cleaned.replace(/,/g, '');
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

export function parseBooleanValue(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value === 1;
  if (typeof value === 'string') {
    const v = value.trim().toLowerCase();
    return v === 'true' || v === '1' || v === 'si' || v === 'sí' || v === 'x' || v === 'yes';
  }
  return false;
}

export function normalizePhotoUrl(raw: unknown): string {
  const url = String(raw ?? '').trim();
  if (!url) return '';
  // Ignore Google Docs URLs (e.g. accidental 1-byte .gdoc placeholders created by Gemini)
  if (url.includes('docs.google.com/document/')) return '';
  // Convert Google Drive viewer links into direct renderable image URLs
  const fileIdMatch =
    url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/) ||
    url.match(/drive\.google\.com\/open\?id=([a-zA-Z0-9_-]+)/) ||
    url.match(/drive\.google\.com\/uc\?.*id=([a-zA-Z0-9_-]+)/);
  if (fileIdMatch?.[1]) {
    return `https://lh3.googleusercontent.com/d/${fileIdMatch[1]}=w1024`;
  }
  return url;
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function calculateProductTotal(quantity: number, unitPrice: number): number {
  const q = Number.isFinite(quantity) && quantity >= 0 ? quantity : 0;
  const p = Number.isFinite(unitPrice) && unitPrice >= 0 ? unitPrice : 0;
  return roundMoney(q * p);
}

/**
 * Calculates total for a store EXCLUDING checked ("tachados") items.
 */
export function calculateStoreTotal(products: ProductItem[], storeName: string): number {
  const target = storeName.trim().toLowerCase();
  const sum = products.reduce((acc, item) => {
    if (item.storeName.trim().toLowerCase() !== target) return acc;
    if (item.checked) return acc;
    return acc + calculateProductTotal(item.quantity, item.unitPrice);
  }, 0);
  return roundMoney(sum);
}

export function formatUSD(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function formatQuantity(qty: number): string {
  if (!Number.isFinite(qty)) return '0';
  return Number.isInteger(qty) ? String(qty) : qty.toFixed(2).replace(/\.?0+$/, '');
}

/**
 * Returns unique category names across all stores of a list, indicating whether
 * each already exists in `currentStoreName`.
 */
export function getAvailableCategoriesAcrossStores(
  categories: CategoryItem[],
  currentStoreName: string
): Array<{ name: string; existsInCurrentStore: boolean; stores: string[] }> {
  const map = new Map<string, { name: string; existsInCurrentStore: boolean; stores: Set<string> }>();
  const currentLower = currentStoreName.trim().toLowerCase();

  for (const cat of categories) {
    const key = cat.name.trim().toLowerCase();
    if (!key) continue;
    if (!map.has(key)) {
      map.set(key, {
        name: cat.name.trim(),
        existsInCurrentStore: false,
        stores: new Set<string>(),
      });
    }
    const entry = map.get(key)!;
    entry.stores.add(cat.storeName);
    if (cat.storeName.trim().toLowerCase() === currentLower) {
      entry.existsInCurrentStore = true;
    }
  }

  return Array.from(map.values())
    .map((e) => ({
      name: e.name,
      existsInCurrentStore: e.existsInCurrentStore,
      stores: Array.from(e.stores),
    }))
    .sort((a, b) => {
      if (a.existsInCurrentStore !== b.existsInCurrentStore) {
        return a.existsInCurrentStore ? 1 : -1;
      }
      return a.name.localeCompare(b.name, 'es');
    });
}

export function isListActivelyShared(shares: ShareEntry[]): boolean {
  return shares.some((s) => s.status === 'Aceptada');
}

export function normalizeShareStatus(raw: unknown): ShareStatus {
  const v = String(raw ?? '').trim().toLowerCase();
  if (v === 'aceptada' || v === 'accepted') return 'Aceptada';
  if (v === 'rechazada' || v === 'rejected') return 'Rechazada';
  return 'Pendiente';
}

export interface HealResult {
  stores: StoreItem[];
  categories: CategoryItem[];
  products: ProductItem[];
  shares: ShareEntry[];
  wasHealed: boolean;
}

/**
 * Resiliencia ante ediciones de Gemini:
 * Si Gemini agregó filas nuevas sin ID_Prod, sin Orden, con Tachado vacío o con
 * Tienda/Categoria que aún no existían en sus pestañas respectivas, completa
 * automáticamente los metadatos faltantes sin perder datos.
 */
export function healSheetData(params: {
  rawStores: Array<Array<string | number | boolean>>;
  rawCategories: Array<Array<string | number | boolean>>;
  rawProducts: Array<Array<string | number | boolean>>;
  rawShares: Array<Array<string | number | boolean>>;
}): HealResult {
  let wasHealed = false;
  const nowIso = new Date().toISOString();

  // 1. Tiendas: ID_Tienda | Nombre | Orden
  const stores: StoreItem[] = [];
  const storeMap = new Map<string, StoreItem>();
  for (let i = 0; i < params.rawStores.length; i++) {
    const row = params.rawStores[i];
    const name = normalizeName(String(row?.[1] ?? ''));
    if (!name) continue;
    let id = String(row?.[0] ?? '').trim();
    if (!id) {
      id = generateId('t');
      wasHealed = true;
    }
    const rawOrder = row?.[2];
    const order =
      rawOrder !== undefined && rawOrder !== ''
        ? parseNumericValue(rawOrder, stores.length + 1)
        : stores.length + 1;
    if (rawOrder === undefined || rawOrder === '') wasHealed = true;
    const item: StoreItem = { id, name, order };
    const key = name.toLowerCase();
    if (!storeMap.has(key)) {
      stores.push(item);
      storeMap.set(key, item);
    }
  }

  // 2. Categorias: ID_Cat | Tienda | Nombre | Orden
  const categories: CategoryItem[] = [];
  const categoryKeySet = new Set<string>();
  for (let i = 0; i < params.rawCategories.length; i++) {
    const row = params.rawCategories[i];
    const storeName = normalizeName(String(row?.[1] ?? ''));
    const name = normalizeName(String(row?.[2] ?? ''));
    if (!name || !storeName) continue;

    // Ensure store exists
    if (!storeMap.has(storeName.toLowerCase())) {
      const newStore: StoreItem = {
        id: generateId('t'),
        name: storeName,
        order: stores.length + 1,
      };
      stores.push(newStore);
      storeMap.set(storeName.toLowerCase(), newStore);
      wasHealed = true;
    }

    const canonicalStore = storeMap.get(storeName.toLowerCase())!.name;
    let id = String(row?.[0] ?? '').trim();
    if (!id) {
      id = generateId('c');
      wasHealed = true;
    }
    const rawOrder = row?.[3];
    const order =
      rawOrder !== undefined && rawOrder !== ''
        ? parseNumericValue(rawOrder, categories.length + 1)
        : categories.length + 1;
    if (rawOrder === undefined || rawOrder === '') wasHealed = true;

    const key = `${canonicalStore.toLowerCase()}::${name.toLowerCase()}`;
    if (!categoryKeySet.has(key)) {
      categoryKeySet.add(key);
      categories.push({ id, storeName: canonicalStore, name, order });
    }
  }

  // 3. Productos: ID_Prod | Tienda | Categoria | Orden | Nombre | Cantidad | Precio_Unitario | Precio_Total | Foto_URL | Tachado | Actualizado_En
  const products: ProductItem[] = [];
  for (let i = 0; i < params.rawProducts.length; i++) {
    const row = params.rawProducts[i];
    const name = normalizeName(String(row?.[4] ?? ''));
    if (!name) continue;

    let id = String(row?.[0] ?? '').trim();
    if (!id) {
      id = generateId('p');
      wasHealed = true;
    }

    const rawStore = normalizeName(String(row?.[1] ?? '')) || stores[0]?.name || 'General';
    if (!row?.[1]) wasHealed = true;

    if (!storeMap.has(rawStore.toLowerCase())) {
      const newStore: StoreItem = {
        id: generateId('t'),
        name: rawStore,
        order: stores.length + 1,
      };
      stores.push(newStore);
      storeMap.set(rawStore.toLowerCase(), newStore);
      wasHealed = true;
    }
    const storeName = storeMap.get(rawStore.toLowerCase())!.name;

    const categoryName = normalizeName(String(row?.[2] ?? '')) || 'General';
    if (!row?.[2]) wasHealed = true;

    const catKey = `${storeName.toLowerCase()}::${categoryName.toLowerCase()}`;
    if (!categoryKeySet.has(catKey)) {
      categoryKeySet.add(catKey);
      categories.push({
        id: generateId('c'),
        storeName,
        name: categoryName,
        order: categories.filter((c) => c.storeName.toLowerCase() === storeName.toLowerCase()).length + 1,
      });
      wasHealed = true;
    }

    const existingCatCount = products.filter(
      (p) =>
        p.storeName.toLowerCase() === storeName.toLowerCase() &&
        p.categoryName.toLowerCase() === categoryName.toLowerCase()
    ).length;

    const rawOrder = row?.[3];
    const order =
      rawOrder !== undefined && String(rawOrder).trim() !== ''
        ? parseNumericValue(rawOrder, existingCatCount + 1)
        : existingCatCount + 1;
    if (rawOrder === undefined || String(rawOrder).trim() === '') wasHealed = true;

    const quantity = Math.max(0, parseNumericValue(row?.[5], 1));
    const unitPrice = Math.max(0, parseNumericValue(row?.[6], 0));
    const totalPrice = calculateProductTotal(quantity, unitPrice);
    const rawPhotoUrl = String(row?.[8] ?? '').trim();
    const photoUrl = normalizePhotoUrl(rawPhotoUrl);
    if (rawPhotoUrl !== photoUrl && rawPhotoUrl !== '') wasHealed = true;

    const rawChecked = row?.[9];
    const checked = parseBooleanValue(rawChecked);
    if (rawChecked === undefined || String(rawChecked).trim() === '') wasHealed = true;

    // Never mark wasHealed solely for missing timestamp or optional Ubicacion — avoids needless full-sheet rewrites
    const updatedAt = String(row?.[10] ?? '').trim() || nowIso;
    const location = normalizeName(String(row?.[11] ?? ''));

    products.push({
      id,
      storeName,
      categoryName,
      order,
      name,
      quantity,
      unitPrice,
      totalPrice,
      photoUrl,
      checked,
      updatedAt,
      location,
    });
  }

  // 4. Compartidos: Email_Invitado | Nombre_Invitado | Invitado_Por_Nombre | Invitado_Por_Email | Estado | Fecha
  const shares: ShareEntry[] = [];
  for (let i = 0; i < params.rawShares.length; i++) {
    const row = params.rawShares[i];
    const invitedEmail = String(row?.[0] ?? '').trim().toLowerCase();
    if (!invitedEmail) continue;
    shares.push({
      invitedEmail,
      invitedName: String(row?.[1] ?? '').trim() || invitedEmail.split('@')[0],
      invitedByName: String(row?.[2] ?? '').trim(),
      invitedByEmail: String(row?.[3] ?? '').trim().toLowerCase(),
      status: normalizeShareStatus(row?.[4]),
      date: String(row?.[5] ?? '').trim() || nowIso,
    });
  }

  // Sort consistently
  stores.sort((a, b) => a.order - b.order);
  categories.sort((a, b) => a.order - b.order);
  products.sort((a, b) => a.order - b.order);

  return { stores, categories, products, shares, wasHealed };
}

export function extractDisplayNameFromFileName(fileName: string, prefix = 'Lista de Compras - '): string {
  if (fileName.startsWith(prefix)) {
    return fileName.slice(prefix.length).trim() || fileName;
  }
  return fileName;
}

export function getStoreLocations(products: ProductItem[], storeName: string): string[] {
  const target = storeName.trim().toLowerCase();
  const map = new Map<string, string>();
  for (const p of products) {
    if (p.storeName.trim().toLowerCase() !== target) continue;
    const loc = normalizeName(p.location ?? '');
    if (!loc) continue;
    const key = loc.toLowerCase();
    if (!map.has(key)) map.set(key, loc);
  }
  return Array.from(map.values()).sort((a, b) =>
    a.localeCompare(b, 'es', { numeric: true, sensitivity: 'base' })
  );
}

export function cloneListWithUpdatedTotals(list: ShoppingListData): ShoppingListData {
  return {
    ...list,
    products: list.products.map((p) => ({
      ...p,
      totalPrice: calculateProductTotal(p.quantity, p.unitPrice),
    })),
  };
}
