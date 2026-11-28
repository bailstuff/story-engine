// Requires <script src="https://accounts.google.com/gsi/client" async defer></script> in index.html
const GOOGLE_CLIENT_ID = 'YOUR_GOOGLE_WEB_CLIENT_ID.apps.googleusercontent.com';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive';

let accessToken = null;
let tokenClient = null;

function getAccessToken() {
  return new Promise((resolve, reject) => {
    if (accessToken) {
      resolve(accessToken);
      return;
    }
    if (!window.google?.accounts?.oauth2) {
      reject(new Error('Google Identity Services script has not loaded yet.'));
      return;
    }
    if (!tokenClient) {
      tokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: GOOGLE_CLIENT_ID,
        scope: DRIVE_SCOPE,
        callback: (resp) => {
          if (resp.error) {
            reject(new Error(resp.error_description || resp.error));
            return;
          }
          accessToken = resp.access_token;
          resolve(accessToken);
        },
      });
    }
    tokenClient.requestAccessToken({ prompt: '' });
  });
}

async function driveFetch(url, options = {}) {
  const token = await getAccessToken();
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
  });
  if (res.status === 401) {
    // Token expired; clear and retry once
    accessToken = null;
    const freshToken = await getAccessToken();
    return fetch(url, {
      ...options,
      headers: {
        Authorization: `Bearer ${freshToken}`,
        ...(options.headers || {}),
      },
    });
  }
  return res;
}

async function getOrCreateFolder(folderName) {
  const q = encodeURIComponent(
    `name = '${folderName}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  );
  const searchRes = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)`
  );
  const searchData = await searchRes.json();
  if (searchData.files?.length > 0) {
    return searchData.files[0].id;
  }

  const createRes = await driveFetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: folderName,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  const created = await createRes.json();
  return created.id;
}

async function findFileInFolder(folderId, fileName) {
  const q = encodeURIComponent(
    `name = '${fileName}' and '${folderId}' in parents and trashed = false`
  );
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)`
  );
  const data = await res.json();
  return data.files?.[0] || null;
}

export async function openFile(folderName, fileName) {
  const folderId = await getOrCreateFolder(folderName);
  const file = await findFileInFolder(folderId, fileName);
  if (!file) {
    throw new Error(`'${fileName}' not found in Google Drive/${folderName}.`);
  }

  const contentRes = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${file.id}?alt=media`
  );
  if (!contentRes.ok) {
    throw new Error(`Google Drive read failed (${contentRes.status})`);
  }
  const data = await contentRes.json();
  return { fileId: file.id, fileName: file.name, data };
}

export async function saveFile({ folderName, fileName, fileId, content }) {
  const folderId = await getOrCreateFolder(folderName);
  let targetId = fileId;

  if (!targetId) {
    const existing = await findFileInFolder(folderId, fileName);
    if (existing) targetId = existing.id;
  }

  // Overwrite existing file in place
  if (targetId) {
    const patchRes = await driveFetch(
      `https://www.googleapis.com/upload/drive/v3/files/${targetId}?uploadType=media`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: content,
      }
    );
    if (!patchRes.ok) {
      throw new Error(`Google Drive update failed (${patchRes.status})`);
    }
    const updated = await patchRes.json();
    return { fileId: updated.id, fileName: updated.name };
  }

  // Create new file inside Story-Engine folder
  const boundary = 'story_engine_boundary_2026';
  const metadata = JSON.stringify({
    name: fileName,
    parents: [folderId],
    mimeType: 'application/json',
  });
  const multipartBody =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${metadata}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json\r\n\r\n` +
    `${content}\r\n` +
    `--${boundary}--`;

  const createRes = await driveFetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name',
    {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body: multipartBody,
    }
  );
  if (!createRes.ok) {
    throw new Error(`Google Drive create failed (${createRes.status})`);
  }
  const created = await createRes.json();
  return { fileId: created.id, fileName: created.name };
}
