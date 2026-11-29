import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  User
} from 'firebase/auth';
import { getFirebaseApp } from './firebaseClient';

// Configured Google Drive OAuth scopes (matches applet OAuth configuration)
export const DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.activity',
  'https://www.googleapis.com/auth/drive.activity.readonly',
  'https://www.googleapis.com/auth/drive.appdata',
  'https://www.googleapis.com/auth/drive.apps.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.install',
  'https://www.googleapis.com/auth/drive.meet.readonly',
  'https://www.googleapis.com/auth/drive.metadata',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
  'https://www.googleapis.com/auth/drive.photos.readonly',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.scripts',
];

const app = getFirebaseApp();
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
DRIVE_SCOPES.forEach((scope) => provider.addScope(scope));
provider.setCustomParameters({ prompt: 'select_account' });

// Strictly in-memory token caching (never persisted in localStorage or sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;
let cachedUser: User | null = null;

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
  iconLink?: string;
  thumbnailLink?: string;
  parents?: string[];
  trashed?: boolean;
  shared?: boolean;
  owners?: Array<{ displayName?: string; emailAddress?: string }>;
}

export interface DriveAboutInfo {
  user?: {
    displayName?: string;
    emailAddress?: string;
    photoLink?: string;
  };
  storageQuota?: {
    limit?: string;
    usage?: string;
    usageInDrive?: string;
  };
}

export interface DriveActivityItem {
  timestamp: string;
  actionType: string;
  targetTitle: string;
  targetName?: string;
  actorText: string;
}

export class DriveAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DriveAuthError';
  }
}

export const initDriveAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    cachedUser = user;
    if (user) {
      if (cachedAccessToken) {
        if (onAuthSuccess) onAuthSuccess(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        if (onAuthFailure) onAuthFailure();
      }
    } else {
      cachedAccessToken = null;
      if (onAuthFailure) onAuthFailure();
    }
  });
};

export const signInWithGoogleDrive = async (): Promise<{ user: User; accessToken: string }> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Failed to obtain Google Drive access token from sign-in.');
    }
    cachedAccessToken = credential.accessToken;
    cachedUser = result.user;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
};

export const signOutGoogleDrive = async (): Promise<void> => {
  cachedAccessToken = null;
  cachedUser = null;
  await auth.signOut();
};

export const getDriveAccessToken = (): string | null => {
  return cachedAccessToken;
};

export const getDriveCurrentUser = (): User | null => {
  return cachedUser || auth.currentUser;
};

async function requireToken(): Promise<string> {
  if (!cachedAccessToken) {
    throw new DriveAuthError('Google Drive authorization required. Please sign in with Google.');
  }
  return cachedAccessToken;
}

async function driveFetch(url: string, init?: RequestInit): Promise<Response> {
  const token = await requireToken();
  const headers = new Headers(init?.headers || {});
  headers.set('Authorization', `Bearer ${token}`);

  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) {
    cachedAccessToken = null;
    throw new DriveAuthError('Google Drive session expired. Please sign in with Google again.');
  }
  return res;
}

export const FOLDER_MIME_TYPE = 'application/vnd.google-apps.folder';
export const ASTRA_FOLDER_NAME = 'ASTRA.EDU Assessments';

export async function getDriveAbout(): Promise<DriveAboutInfo> {
  const res = await driveFetch(
    'https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress,photoLink),storageQuota(limit,usage,usageInDrive)'
  );
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Failed to fetch Drive account info: ${errText}`);
  }
  return res.json();
}

export async function listDriveFiles(options?: {
  folderId?: string;
  searchQuery?: string;
  mimeFilter?: 'all' | 'folders' | 'banks' | 'docs' | 'sheets' | 'images';
  pageToken?: string;
}): Promise<{ files: DriveFileItem[]; nextPageToken?: string }> {
  const clauses: string[] = ['trashed = false'];

  if (options?.folderId && !options?.searchQuery?.trim()) {
    clauses.push(`'${options.folderId.replace(/'/g, "\\'")}' in parents`);
  }

  if (options?.searchQuery?.trim()) {
    const cleanSearch = options.searchQuery.trim().replace(/'/g, "\\'");
    clauses.push(`name contains '${cleanSearch}'`);
  }

  if (options?.mimeFilter === 'folders') {
    clauses.push(`mimeType = '${FOLDER_MIME_TYPE}'`);
  } else if (options?.mimeFilter === 'banks') {
    clauses.push(
      `(name contains '.xml' or name contains '.json' or mimeType = 'text/xml' or mimeType = 'application/xml' or mimeType = 'application/json' or mimeType = '${FOLDER_MIME_TYPE}')`
    );
  } else if (options?.mimeFilter === 'docs') {
    clauses.push(
      `(mimeType = 'application/pdf' or mimeType = 'application/vnd.google-apps.document' or mimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' or mimeType = 'text/plain' or mimeType = '${FOLDER_MIME_TYPE}')`
    );
  } else if (options?.mimeFilter === 'sheets') {
    clauses.push(
      `(mimeType = 'application/vnd.google-apps.spreadsheet' or mimeType = 'text/csv' or name contains '.csv' or mimeType = '${FOLDER_MIME_TYPE}')`
    );
  } else if (options?.mimeFilter === 'images') {
    clauses.push(`(mimeType contains 'image/' or mimeType = '${FOLDER_MIME_TYPE}')`);
  }

  const params = new URLSearchParams({
    q: clauses.join(' and '),
    fields:
      'nextPageToken, files(id, name, mimeType, size, modifiedTime, webViewLink, iconLink, thumbnailLink, parents, trashed, shared, owners(displayName,emailAddress))',
    orderBy: 'folder,modifiedTime desc',
    pageSize: '50',
  });

  if (options?.pageToken) {
    params.set('pageToken', options.pageToken);
  }

  const res = await driveFetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`);
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody?.error?.message || `Failed to list Drive files (${res.status})`);
  }
  return res.json();
}

export async function findDriveFileByName(name: string, parentId?: string): Promise<DriveFileItem | null> {
  const cleanName = name.replace(/'/g, "\\'");
  const clauses = [`trashed = false`, `name = '${cleanName}'`];
  if (parentId) {
    clauses.push(`'${parentId.replace(/'/g, "\\'")}' in parents`);
  }
  const params = new URLSearchParams({
    q: clauses.join(' and '),
    fields: 'files(id, name, mimeType, size, modifiedTime, webViewLink, parents)',
    pageSize: '5',
  });
  const res = await driveFetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`);
  if (!res.ok) return null;
  const data = await res.json();
  return data?.files?.[0] || null;
}

export async function createDriveFolder(name: string, parentId?: string): Promise<DriveFileItem> {
  const metadata: Record<string, any> = {
    name: name.trim(),
    mimeType: FOLDER_MIME_TYPE,
  };
  if (parentId && parentId !== 'root') {
    metadata.parents = [parentId];
  }

  const res = await driveFetch(
    'https://www.googleapis.com/drive/v3/files?fields=id,name,mimeType,modifiedTime,webViewLink,parents',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(metadata),
    }
  );
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody?.error?.message || 'Failed to create Google Drive folder');
  }
  return res.json();
}

export async function ensureAstraFolder(): Promise<DriveFileItem> {
  const cleanName = ASTRA_FOLDER_NAME.replace(/'/g, "\\'");
  const params = new URLSearchParams({
    q: `trashed = false and name = '${cleanName}' and mimeType = '${FOLDER_MIME_TYPE}' and 'root' in parents`,
    fields: 'files(id, name, mimeType, modifiedTime, webViewLink, parents)',
    pageSize: '1',
  });
  const res = await driveFetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`);
  if (res.ok) {
    const data = await res.json();
    if (data?.files?.[0]) {
      return data.files[0];
    }
  }
  return createDriveFolder(ASTRA_FOLDER_NAME);
}

export async function uploadFileToDrive(params: {
  name: string;
  content: string | Blob;
  mimeType: string;
  targetMimeType?: string;
  parentId?: string;
  existingFileId?: string;
}): Promise<DriveFileItem> {
  const metadata: Record<string, any> = {
    name: params.name,
  };
  if (params.targetMimeType) {
    metadata.mimeType = params.targetMimeType;
  }
  if (!params.existingFileId && params.parentId && params.parentId !== 'root') {
    metadata.parents = [params.parentId];
  }

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json' })
  );
  const fileBlob =
    params.content instanceof Blob
      ? params.content
      : new Blob([params.content], { type: params.mimeType });
  form.append('file', fileBlob);

  const isUpdate = Boolean(params.existingFileId);
  const endpoint = isUpdate
    ? `https://www.googleapis.com/upload/drive/v3/files/${params.existingFileId}?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,webViewLink,parents`
    : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,webViewLink,parents`;

  const res = await driveFetch(endpoint, {
    method: isUpdate ? 'PATCH' : 'POST',
    body: form,
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody?.error?.message || `Failed to upload "${params.name}" to Google Drive`);
  }
  return res.json();
}

export async function downloadDriveFileText(fileId: string, mimeType?: string): Promise<string> {
  let url = `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`;
  if (mimeType === 'application/vnd.google-apps.document') {
    url = `https://www.googleapis.com/drive/v3/files/${fileId}/export?mimeType=text/plain`;
  } else if (mimeType === 'application/vnd.google-apps.spreadsheet') {
    url = `https://www.googleapis.com/drive/v3/files/${fileId}/export?mimeType=text/csv`;
  }

  const res = await driveFetch(url);
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody?.error?.message || `Failed to download file content (${res.status})`);
  }
  return res.text();
}

export async function downloadDriveFileBlob(fileId: string, mimeType?: string): Promise<Blob> {
  let url = `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`;
  if (mimeType === 'application/vnd.google-apps.document') {
    url = `https://www.googleapis.com/drive/v3/files/${fileId}/export?mimeType=application/pdf`;
  } else if (mimeType === 'application/vnd.google-apps.spreadsheet') {
    url = `https://www.googleapis.com/drive/v3/files/${fileId}/export?mimeType=text/csv`;
  }

  const res = await driveFetch(url);
  if (!res.ok) {
    throw new Error(`Failed to download file (${res.status})`);
  }
  return res.blob();
}

export async function renameDriveFile(fileId: string, newName: string): Promise<DriveFileItem> {
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${fileId}?fields=id,name,mimeType,size,modifiedTime,webViewLink`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newName.trim() }),
    }
  );
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody?.error?.message || 'Failed to rename Google Drive file');
  }
  return res.json();
}

export async function trashDriveFile(fileId: string): Promise<void> {
  const res = await driveFetch(`https://www.googleapis.com/drive/v3/files/${fileId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ trashed: true }),
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody?.error?.message || 'Failed to move file to Trash');
  }
}

export async function deleteDriveFilePermanently(fileId: string): Promise<void> {
  const res = await driveFetch(`https://www.googleapis.com/drive/v3/files/${fileId}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody?.error?.message || 'Failed to permanently delete file');
  }
}

export async function listDriveActivity(pageSize = 10): Promise<DriveActivityItem[]> {
  try {
    const res = await driveFetch('https://driveactivity.googleapis.com/v2/activity:query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pageSize }),
    });
    if (!res.ok) return [];
    const data = await res.json();
    const activities = Array.isArray(data?.activities) ? data.activities : [];

    return activities.map((act: any) => {
      const actionDetail = act.primaryActionDetail || {};
      const actionKey = Object.keys(actionDetail)[0] || 'activity';
      const target = act.targets?.[0]?.driveItem;
      const actor = act.actors?.[0]?.user?.knownUser;
      const timestamp = act.timestamp || act.timeRange?.endTime || '';
      return {
        timestamp,
        actionType: actionKey.toUpperCase(),
        targetTitle: target?.title || 'Google Drive Item',
        targetName: target?.name,
        actorText: actor?.isCurrentUser ? 'You' : actor?.personName || 'Collaborator',
      };
    });
  } catch {
    return [];
  }
}

export function formatDriveBytes(sizeStr?: string): string {
  if (!sizeStr) return '—';
  const bytes = Number(sizeStr);
  if (Number.isNaN(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
