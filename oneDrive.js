// Requires <script src="https://alcdn.msauth.net/browser/2.38.3/js/msal-browser.min.js"></script> in index.html
const MSAL_CONFIG = {
  auth: {
    clientId: 'YOUR_AZURE_SPA_CLIENT_ID',
    authority: 'https://login.microsoftonline.com/consumers', // Personal Microsoft accounts (or 'common' for personal + work/school)
    redirectUri: 'https://bailstuff.github.io',
  },
};

const GRAPH_SCOPES = ['Files.ReadWrite'];
let msalInstance = null;

async function getAccessToken() {
  if (!msalInstance) {
    msalInstance = new window.msal.PublicClientApplication(MSAL_CONFIG);
    await msalInstance.initialize();
  }
  const accounts = msalInstance.getAllAccounts();
  if (accounts.length > 0) {
    try {
      const silent = await msalInstance.acquireTokenSilent({
        scopes: GRAPH_SCOPES,
        account: accounts[0],
      });
      return silent.accessToken;
    } catch {
      // Fall back to interactive popup if token expired
    }
  }
  const loginRes = await msalInstance.loginPopup({ scopes: GRAPH_SCOPES });
  return loginRes.accessToken;
}

export async function openFile(folderName, fileName) {
  const token = await getAccessToken();
  const pathUrl = `https://graph.microsoft.com/v1.0/me/drive/root:/${encodeURIComponent(folderName)}/${encodeURIComponent(fileName)}`;

  const metaRes = await fetch(pathUrl, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!metaRes.ok) {
    throw new Error(`OneDrive file not found (${metaRes.status}). Save a project first.`);
  }
  const meta = await metaRes.json();

  const contentRes = await fetch(`${pathUrl}:/content`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await contentRes.json();

  return { fileId: meta.id, fileName: meta.name, data };
}

export async function saveFile({ folderName, fileName, fileId, content }) {
  const token = await getAccessToken();
  // PUT to path creates the Story-Engine folder automatically and overwrites story_state.json in place
  const uploadUrl = fileId
    ? `https://graph.microsoft.com/v1.0/me/drive/items/${encodeURIComponent(fileId)}/content`
    : `https://graph.microsoft.com/v1.0/me/drive/root:/${encodeURIComponent(folderName)}/${encodeURIComponent(fileName)}:/content`;

  const res = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: content,
  });
  if (!res.ok) {
    throw new Error(`OneDrive save failed (${res.status})`);
  }
  const saved = await res.json();
  return { fileId: saved.id, fileName: saved.name };
}
