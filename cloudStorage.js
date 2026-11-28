import * as googleDrive from './googleDrive.js';
import * as oneDrive from './oneDrive.js';

const PROVIDERS = {
  google: googleDrive,
  onedrive: oneDrive,
};

let activeSession = {
  provider: localStorage.getItem('story_cloud_provider') || 'google',
  fileId: null,
  fileName: 'story_state.json',
};

export function setProvider(providerKey) {
  if (!PROVIDERS[providerKey]) {
    throw new Error(`Unsupported storage provider: ${providerKey}`);
  }
  activeSession.provider = providerKey;
  activeSession.fileId = null; // Reset file handle when switching clouds
  localStorage.setItem('story_cloud_provider', providerKey);
}

export function getProviderName() {
  return activeSession.provider === 'onedrive' ? 'Microsoft OneDrive' : 'Google Drive';
}

export async function openFromCloud() {
  const adapter = PROVIDERS[activeSession.provider];
  const result = await adapter.openFile('Story-Engine', 'story_state.json');
  activeSession.fileId = result.fileId;
  activeSession.fileName = result.fileName;
  return result.data;
}

export async function saveAsToCloud(storyStateObj, newFileName) {
  const cleanName = newFileName.endsWith('.json') ? newFileName : `${newFileName}.json`;
  activeSession.fileId = null; // Force creation/lookup under the new filename
  activeSession.fileName = cleanName;
  return saveToCloud(storyStateObj);
}

export async function saveToCloud(storyStateObj) {
  const adapter = PROVIDERS[activeSession.provider];
  const jsonText = JSON.stringify(storyStateObj, null, 2);
  const result = await adapter.saveFile({
    folderName: 'Story-Engine',
    fileName: activeSession.fileName,
    fileId: activeSession.fileId,
    content: jsonText,
  });
  activeSession.fileId = result.fileId;
  return result;
}
