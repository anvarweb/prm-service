// ===== Резервное копирование Google Drive (задел, ни к чему не подключён) =====
//
// Модуль сохраняет/восстанавливает данные приложения в приватной папке
// приложения (appDataFolder) Google Drive пользователя. Никаких публичных
// хранилищ: данные пассажиров не должны лежать без авторизации.
//
// Использование (когда понадобится):
//   import { saveToGoogleDrive, restoreFromGoogleDrive, setClientId } from './oauthDrive';
//   await setClientId(clientId);          // один раз, сохраняется в localStorage
//   await saveToGoogleDrive(userId, json) // сохранить AppData
//   const json = await restoreFromGoogleDrive(userId)

const CLIENT_ID_KEY = 'prm_google_client_id';
const FILE_PREFIX_KEY = 'prm_google_drive_file_';
const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const FILE_NAME = (userId: string) => `prm-service-${userId}.json`;

interface TokenClient {
  requestAccessToken(): void;
}

interface GoogleOAuth {
  initTokenClient(opts: {
    client_id: string;
    scope: string;
    callback: (resp: { access_token?: string }) => void;
  }): TokenClient;
}

declare global {
  interface Window {
    google?: { accounts?: { oauth2?: GoogleOAuth } };
  }
}

export function getClientId(): string {
  return localStorage.getItem(CLIENT_ID_KEY) || '';
}

export function setClientId(id: string): void {
  localStorage.setItem(CLIENT_ID_KEY, (id || '').trim());
}

let gisPromise: Promise<void> | null = null;

function loadGis(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (gisPromise) return gisPromise;
  gisPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Не удалось загрузить Google Identity Services'));
    document.head.appendChild(s);
  });
  return gisPromise;
}

function requestToken(clientId: string): Promise<string> {
  return loadGis().then(
    () =>
      new Promise<string>((resolve, reject) => {
        const oauth = window.google?.accounts?.oauth2;
        if (!oauth) {
          reject(new Error('Google Identity Services недоступен'));
          return;
        }
        const client = oauth.initTokenClient({
          client_id: clientId,
          scope: SCOPE,
          callback: (resp) => {
            if (resp.access_token) resolve(resp.access_token);
            else reject(new Error('Доступ не выдан'));
          },
        });
        client.requestAccessToken();
      })
  );
}

async function driveRequest(
  token: string,
  url: string,
  init?: RequestInit
): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: { ...(init?.headers || {}), Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`Google Drive: ошибка ${res.status}`);
  return res;
}

async function findFileId(token: string, userId: string): Promise<string | null> {
  const cached = localStorage.getItem(FILE_PREFIX_KEY + userId);
  if (cached) return cached;
  const q = encodeURIComponent(`name = '${FILE_NAME(userId)}'`);
  const res = await driveRequest(
    token,
    `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id,name)`
  );
  const data: unknown = await res.json();
  const files =
    data && typeof data === 'object' && Array.isArray((data as { files?: unknown }).files)
      ? ((data as { files: Array<{ id?: string }> }).files)
      : [];
  const id = files[0]?.id || null;
  if (id) localStorage.setItem(FILE_PREFIX_KEY + userId, id);
  return id;
}

// Сохранить AppData (строка JSON) в appDataFolder.
export async function saveToGoogleDrive(userId: string, json: string): Promise<void> {
  const clientId = getClientId();
  if (!clientId) throw new Error('Google Client ID не задан');
  const token = await requestToken(clientId);
  const boundary = 'prm-service-boundary';
  const metadata = JSON.stringify({
    name: FILE_NAME(userId),
    parents: ['appDataFolder'],
    mimeType: 'application/json',
  });
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n${json}\r\n--${boundary}--`;

  const fileId = await findFileId(token, userId);
  if (fileId) {
    await driveRequest(token, `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=multipart`, {
      method: 'PATCH',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    });
  } else {
    const res = await driveRequest(
      token,
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart',
      {
        method: 'POST',
        headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
        body,
      }
    );
    const data: unknown = await res.json();
    const id = (data as { id?: string }).id;
    if (id) localStorage.setItem(FILE_PREFIX_KEY + userId, id);
  }
}

// Восстановить AppData (строка JSON) из appDataFolder.
export async function restoreFromGoogleDrive(userId: string): Promise<string | null> {
  const clientId = getClientId();
  if (!clientId) throw new Error('Google Client ID не задан');
  const token = await requestToken(clientId);
  const fileId = await findFileId(token, userId);
  if (!fileId) return null;
  const res = await driveRequest(token, `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`);
  return res.text();
}
