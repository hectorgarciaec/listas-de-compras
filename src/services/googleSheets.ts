import {
  LIST_FILE_PREFIX,
  SHEET_TABS,
  type CategoryItem,
  type ProductItem,
  type ShareEntry,
  type StoreItem,
} from '../types/shopping';
import { healSheetData } from '../utils/calculations';
import { getAccessToken } from './googleAuth';
import { ensureAppFolders, ensureListPhotosFolder, tagAndMoveSpreadsheetToAppFolder } from './googleDrive';

const SHEETS_API = 'https://sheets.googleapis.com/v4/spreadsheets';

const HEADER_TIENDAS = ['ID_Tienda', 'Nombre', 'Orden'];
const HEADER_CATEGORIAS = ['ID_Cat', 'Tienda', 'Nombre', 'Orden'];
const HEADER_PRODUCTOS = [
  'ID_Prod',
  'Tienda',
  'Categoria',
  'Orden',
  'Nombre',
  'Cantidad',
  'Precio_Unitario',
  'Precio_Total',
  'Foto_URL',
  'Tachado',
  'Actualizado_En',
  'Ubicacion',
];
const HEADER_COMPARTIDOS = [
  'Email_Invitado',
  'Nombre_Invitado',
  'Invitado_Por_Nombre',
  'Invitado_Por_Email',
  'Estado',
  'Fecha',
];

async function sheetsFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const token = await getAccessToken();
  if (!token) throw new Error('Sesión expirada. Inicia sesión con Google nuevamente.');
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(url, { ...init, headers, cache: 'no-store' });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Error de Google Sheets (${res.status}): ${body.slice(0, 200)}`);
  }
  return res;
}

export async function createShoppingSpreadsheet(listName: string): Promise<{
  spreadsheetId: string;
  fileName: string;
  photosFolderId: string;
}> {
  const fileName = `${LIST_FILE_PREFIX}${listName.trim()}`;
  const { rootFolderId } = await ensureAppFolders();
  const photosFolderId = await ensureListPhotosFolder(listName);

  const createRes = await sheetsFetch(SHEETS_API, {
    method: 'POST',
    body: JSON.stringify({
      properties: {
        title: fileName,
        locale: 'es_EC',
      },
      sheets: [
        { properties: { sheetId: 1, title: SHEET_TABS.TIENDAS, gridProperties: { frozenRowCount: 1 } } },
        { properties: { sheetId: 2, title: SHEET_TABS.CATEGORIAS, gridProperties: { frozenRowCount: 1 } } },
        { properties: { sheetId: 3, title: SHEET_TABS.PRODUCTOS, gridProperties: { frozenRowCount: 1 } } },
        { properties: { sheetId: 4, title: SHEET_TABS.COMPARTIDOS, gridProperties: { frozenRowCount: 1 } } },
      ],
    }),
  });
  const created = (await createRes.json()) as { spreadsheetId: string };
  const spreadsheetId = created.spreadsheetId;

  // Tag & move to app folder in Drive
  await tagAndMoveSpreadsheetToAppFolder(spreadsheetId, rootFolderId, photosFolderId);

  // Write headers
  await sheetsFetch(`${SHEETS_API}/${spreadsheetId}/values:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({
      valueInputOption: 'USER_ENTERED',
      data: [
        { range: `${SHEET_TABS.TIENDAS}!A1:C1`, values: [HEADER_TIENDAS] },
        { range: `${SHEET_TABS.CATEGORIAS}!A1:D1`, values: [HEADER_CATEGORIAS] },
        { range: `${SHEET_TABS.PRODUCTOS}!A1:L1`, values: [HEADER_PRODUCTOS] },
        { range: `${SHEET_TABS.COMPARTIDOS}!A1:F1`, values: [HEADER_COMPARTIDOS] },
      ],
    }),
  });

  // Format header rows bold & currency USD ($#,##0.00) on Precio_Unitario (G) and Precio_Total (H)
  await sheetsFetch(`${SHEETS_API}/${spreadsheetId}:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({
      requests: [1, 2, 3, 4].map((sheetId) => ({
        repeatCell: {
          range: { sheetId, startRowIndex: 0, endRowIndex: 1 },
          cell: {
            userEnteredFormat: {
              textFormat: { bold: true },
              backgroundColor: { red: 0.94, green: 0.96, blue: 0.97 },
            },
          },
          fields: 'userEnteredFormat(textFormat,backgroundColor)',
        },
      })).concat([
        {
          repeatCell: {
            range: {
              sheetId: 3,
              startRowIndex: 1,
              endRowIndex: 1000,
              startColumnIndex: 6,
              endColumnIndex: 8,
            },
            cell: {
              userEnteredFormat: {
                numberFormat: { type: 'CURRENCY', pattern: '$#,##0.00' },
              },
            },
            fields: 'userEnteredFormat.numberFormat',
          },
        } as unknown as {
          repeatCell: {
            range: { sheetId: number; startRowIndex: number; endRowIndex: number };
            cell: { userEnteredFormat: { textFormat: { bold: boolean }; backgroundColor: { red: number; green: number; blue: number } } };
            fields: string;
          };
        },
      ]),
    }),
  });

  return { spreadsheetId, fileName, photosFolderId };
}

export async function readShoppingSpreadsheet(spreadsheetId: string): Promise<{
  stores: StoreItem[];
  categories: CategoryItem[];
  products: ProductItem[];
  shares: ShareEntry[];
  wasHealed: boolean;
}> {
  const ranges = [
    `${SHEET_TABS.TIENDAS}!A2:C`,
    `${SHEET_TABS.CATEGORIAS}!A2:D`,
    `${SHEET_TABS.PRODUCTOS}!A2:L`,
    `${SHEET_TABS.COMPARTIDOS}!A2:F`,
  ]
    .map((r) => `ranges=${encodeURIComponent(r)}`)
    .join('&');

  const res = await sheetsFetch(
    `${SHEETS_API}/${spreadsheetId}/values:batchGet?${ranges}&valueRenderOption=UNFORMATTED_VALUE`
  );
  const data = (await res.json()) as {
    valueRanges?: Array<{ values?: Array<Array<string | number | boolean>> }>;
  };

  const vr = data.valueRanges ?? [];
  const healed = healSheetData({
    rawStores: vr[0]?.values ?? [],
    rawCategories: vr[1]?.values ?? [],
    rawProducts: vr[2]?.values ?? [],
    rawShares: vr[3]?.values ?? [],
  });

  return healed;
}

export async function writeShoppingSpreadsheet(params: {
  spreadsheetId: string;
  stores: StoreItem[];
  categories: CategoryItem[];
  products: ProductItem[];
  shares: ShareEntry[];
}): Promise<void> {
  const { spreadsheetId, stores, categories, products, shares } = params;

  // Clear existing rows (keep headers at row 1)
  await sheetsFetch(`${SHEETS_API}/${spreadsheetId}/values:batchClear`, {
    method: 'POST',
    body: JSON.stringify({
      ranges: [
        `${SHEET_TABS.TIENDAS}!A2:C`,
        `${SHEET_TABS.CATEGORIAS}!A2:D`,
        `${SHEET_TABS.PRODUCTOS}!A2:L`,
        `${SHEET_TABS.COMPARTIDOS}!A2:F`,
      ],
    }),
  });

  const storeRows = stores
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((s, idx) => [s.id, s.name, idx + 1]);

  const catRows = categories
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((c, idx) => [c.id, c.storeName, c.name, c.order || idx + 1]);

  const prodRows = products.map((p, idx) => {
    const rowNumber = idx + 2;
    return [
      p.id,
      p.storeName,
      p.categoryName,
      p.order,
      p.name,
      Number(p.quantity) || 0,
      Number(p.unitPrice) || 0,
      `=F${rowNumber}*G${rowNumber}`, // Real Google Sheets formula!
      p.photoUrl || '',
      p.checked ? 'TRUE' : 'FALSE',
      p.updatedAt || new Date().toISOString(),
      p.location || '',
    ];
  });

  const shareRows = shares.map((s) => [
    s.invitedEmail,
    s.invitedName,
    s.invitedByName,
    s.invitedByEmail,
    s.status,
    s.date,
  ]);

  const updates: Array<{ range: string; values: Array<Array<string | number>> }> = [
    { range: `${SHEET_TABS.TIENDAS}!A1:C1`, values: [HEADER_TIENDAS] },
    { range: `${SHEET_TABS.CATEGORIAS}!A1:D1`, values: [HEADER_CATEGORIAS] },
    { range: `${SHEET_TABS.PRODUCTOS}!A1:L1`, values: [HEADER_PRODUCTOS] },
    { range: `${SHEET_TABS.COMPARTIDOS}!A1:F1`, values: [HEADER_COMPARTIDOS] },
  ];

  if (storeRows.length > 0) {
    updates.push({
      range: `${SHEET_TABS.TIENDAS}!A2:C${storeRows.length + 1}`,
      values: storeRows,
    });
  }
  if (catRows.length > 0) {
    updates.push({
      range: `${SHEET_TABS.CATEGORIAS}!A2:D${catRows.length + 1}`,
      values: catRows,
    });
  }
  if (prodRows.length > 0) {
    updates.push({
      range: `${SHEET_TABS.PRODUCTOS}!A2:L${prodRows.length + 1}`,
      values: prodRows,
    });
  }
  if (shareRows.length > 0) {
    updates.push({
      range: `${SHEET_TABS.COMPARTIDOS}!A2:F${shareRows.length + 1}`,
      values: shareRows,
    });
  }

  await sheetsFetch(`${SHEETS_API}/${spreadsheetId}/values:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({
      valueInputOption: 'USER_ENTERED',
      data: updates,
    }),
  });
}

export function getGoogleSheetUrl(spreadsheetId: string): string {
  return `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
}
