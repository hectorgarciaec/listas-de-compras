import {
  APP_PROPERTY_KEY,
  APP_PROPERTY_VALUE,
  APP_VERSION_KEY,
  APP_VERSION_VALUE,
  DRIVE_APP_FOLDER,
  DRIVE_DEFAULT_PHOTOS_FOLDER_ID,
  DRIVE_MAIN_SHEET_ID,
  DRIVE_PHOTOS_FOLDER,
  DRIVE_ROOT_FOLDER_ID,
  LIST_FILE_PREFIX,
} from '../types/shopping';
import { getAccessToken } from './googleAuth';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';

export interface DriveFileMeta {
  id: string;
  name: string;
  mimeType: string;
  shared?: boolean;
  owners?: Array<{ displayName?: string; emailAddress?: string }>;
  appProperties?: Record<string, string>;
}

async function driveFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const token = await getAccessToken();
  if (!token) throw new Error('Sesión expirada. Inicia sesión con Google nuevamente.');
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(url, { ...init, headers, cache: 'no-store' });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Error de Google Drive (${res.status}): ${body.slice(0, 200)}`);
  }
  return res;
}

async function findFolder(name: string, parentId?: string): Promise<string | null> {
  const parts = [
    `name = '${name.replace(/'/g, "\\'")}'`,
    `mimeType = 'application/vnd.google-apps.folder'`,
    `trashed = false`,
  ];
  if (parentId) parts.push(`'${parentId}' in parents`);
  const q = encodeURIComponent(parts.join(' and '));
  const res = await driveFetch(`${DRIVE_API}/files?q=${q}&fields=files(id,name)&pageSize=5`);
  const data = (await res.json()) as { files?: Array<{ id: string }> };
  return data.files?.[0]?.id ?? null;
}

async function createFolder(name: string, parentId?: string): Promise<string> {
  const metadata: Record<string, unknown> = {
    name,
    mimeType: 'application/vnd.google-apps.folder',
    appProperties: {
      [APP_PROPERTY_KEY]: APP_PROPERTY_VALUE,
      [APP_VERSION_KEY]: APP_VERSION_VALUE,
    },
  };
  if (parentId) metadata.parents = [parentId];
  const res = await driveFetch(`${DRIVE_API}/files?fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(metadata),
  });
  const data = (await res.json()) as { id: string };
  return data.id;
}

async function isAccessibleFolderId(folderId: string): Promise<boolean> {
  if (!folderId) return false;
  try {
    const res = await driveFetch(
      `${DRIVE_API}/files/${encodeURIComponent(folderId)}?fields=id,mimeType,trashed`
    );
    const meta = (await res.json()) as { id?: string; mimeType?: string; trashed?: boolean };
    return (
      Boolean(meta.id) &&
      meta.mimeType === 'application/vnd.google-apps.folder' &&
      meta.trashed !== true
    );
  } catch {
    return false;
  }
}

export async function ensureAppFolders(): Promise<{ rootFolderId: string; photosFolderId: string }> {
  let rootFolderId: string | null = (await isAccessibleFolderId(DRIVE_ROOT_FOLDER_ID))
    ? DRIVE_ROOT_FOLDER_ID
    : null;
  if (!rootFolderId) {
    rootFolderId = await findFolder(DRIVE_APP_FOLDER);
  }
  if (!rootFolderId) {
    rootFolderId = await createFolder(DRIVE_APP_FOLDER);
  }

  let photosFolderId: string | null = (await isAccessibleFolderId(DRIVE_DEFAULT_PHOTOS_FOLDER_ID))
    ? DRIVE_DEFAULT_PHOTOS_FOLDER_ID
    : null;
  if (!photosFolderId) {
    photosFolderId = await findFolder(DRIVE_PHOTOS_FOLDER, rootFolderId);
  }
  if (!photosFolderId) {
    photosFolderId = await createFolder(DRIVE_PHOTOS_FOLDER, rootFolderId);
  }
  return { rootFolderId, photosFolderId };
}

export async function ensureListPhotosFolder(listName: string, listId?: string): Promise<string> {
  const safeName = listName.trim() || 'General';
  if (
    listId === DRIVE_MAIN_SHEET_ID ||
    safeName.toLowerCase() === 'lista de compras'
  ) {
    if (await isAccessibleFolderId(DRIVE_DEFAULT_PHOTOS_FOLDER_ID)) {
      return DRIVE_DEFAULT_PHOTOS_FOLDER_ID;
    }
  }
  const { photosFolderId } = await ensureAppFolders();
  let folderId = await findFolder(safeName, photosFolderId);
  if (!folderId) {
    folderId = await createFolder(safeName, photosFolderId);
  }
  return folderId;
}

export async function listShoppingSpreadsheets(): Promise<{
  owned: DriveFileMeta[];
  sharedWithMe: DriveFileMeta[];
}> {
  const fields = 'files(id,name,mimeType,shared,owners(displayName,emailAddress),appProperties)';
  const matchesApp = (f: DriveFileMeta) =>
    f.id === DRIVE_MAIN_SHEET_ID ||
    f.appProperties?.[APP_PROPERTY_KEY] === APP_PROPERTY_VALUE ||
    f.name.startsWith(LIST_FILE_PREFIX);

  const [ownedRes, sharedRes] = await Promise.all([
    driveFetch(
      `${DRIVE_API}/files?q=${encodeURIComponent(
        `mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false and 'me' in owners`
      )}&fields=${encodeURIComponent(fields)}&pageSize=100`
    ),
    driveFetch(
      `${DRIVE_API}/files?q=${encodeURIComponent(
        `mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false and sharedWithMe = true`
      )}&fields=${encodeURIComponent(fields)}&pageSize=100`
    ),
  ]);

  const ownedData = (await ownedRes.json()) as { files?: DriveFileMeta[] };
  const sharedData = (await sharedRes.json()) as { files?: DriveFileMeta[] };

  return {
    owned: (ownedData.files ?? []).filter(matchesApp),
    sharedWithMe: (sharedData.files ?? []).filter(matchesApp),
  };
}

export async function ensureSpreadsheetAppProperties(
  fileId: string,
  photosFolderId: string
): Promise<void> {
  await driveFetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      appProperties: {
        [APP_PROPERTY_KEY]: APP_PROPERTY_VALUE,
        [APP_VERSION_KEY]: APP_VERSION_VALUE,
        photosFolderId,
      },
    }),
  });
}

export async function tagAndMoveSpreadsheetToAppFolder(
  fileId: string,
  rootFolderId: string,
  photosFolderId: string
): Promise<void> {
  const metaRes = await driveFetch(`${DRIVE_API}/files/${fileId}?fields=parents`);
  const meta = (await metaRes.json()) as { parents?: string[] };
  const removeParents = (meta.parents ?? []).filter((p) => p !== rootFolderId).join(',');
  const query = removeParents
    ? `?addParents=${encodeURIComponent(rootFolderId)}&removeParents=${encodeURIComponent(removeParents)}`
    : `?addParents=${encodeURIComponent(rootFolderId)}`;

  await driveFetch(`${DRIVE_API}/files/${fileId}${query}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      appProperties: {
        [APP_PROPERTY_KEY]: APP_PROPERTY_VALUE,
        [APP_VERSION_KEY]: APP_VERSION_VALUE,
        photosFolderId,
      },
    }),
  });
}

export async function renameDriveFile(fileId: string, newListName: string): Promise<string> {
  const fileName = `${LIST_FILE_PREFIX}${newListName.trim()}`;
  await driveFetch(`${DRIVE_API}/files/${fileId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: fileName }),
  });
  return fileName;
}

export async function deleteDriveFile(fileId: string): Promise<void> {
  await driveFetch(`${DRIVE_API}/files/${fileId}`, {
    method: 'DELETE',
  });
}

export async function shareFileWithEmail(
  fileId: string,
  email: string,
  role: 'writer' | 'reader' = 'writer'
): Promise<void> {
  await driveFetch(`${DRIVE_API}/files/${fileId}/permissions?sendNotificationEmail=true`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'user',
      role,
      emailAddress: email.trim().toLowerCase(),
    }),
  });
}

export async function uploadProductPhotoToDrive(params: {
  blob: Blob;
  mimeType: string;
  fileName: string;
  photosFolderId: string;
}): Promise<string> {
  const boundary = `-------shoppinglist${Date.now()}`;
  const metadata = {
    name: params.fileName,
    parents: [params.photosFolderId],
    appProperties: {
      [APP_PROPERTY_KEY]: APP_PROPERTY_VALUE,
    },
  };

  const formBody = new Blob(
    [
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n`,
      `--${boundary}\r\nContent-Type: ${params.mimeType}\r\n\r\n`,
      params.blob,
      `\r\n--${boundary}--`,
    ],
    { type: `multipart/related; boundary=${boundary}` }
  );

  const res = await driveFetch(
    `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,webViewLink,thumbnailLink`,
    {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body: formBody,
    }
  );
  const data = (await res.json()) as { id: string; webViewLink?: string; thumbnailLink?: string };

  // Make readable via link so collaborators and Gemini can render/access it
  await driveFetch(`${DRIVE_API}/files/${data.id}/permissions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'anyone', role: 'reader' }),
  }).catch(() => undefined);

  return `https://lh3.googleusercontent.com/d/${data.id}=w1024`;
}
