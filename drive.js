const CLIENT_ID = "YOUR_CLIENT_ID_HERE.apps.googleusercontent.com";
const SCOPES = "https://www.googleapis.com/auth/drive.file";
const DEFAULT_FILENAME = "story_state.json";

export class GoogleDriveSync {
  constructor() {
    this.accessToken = null;
    this.tokenClient = null;
    this.fileId = localStorage.getItem("storyengine_drive_file_id") || null;
    this.fileName = localStorage.getItem("storyengine_drive_file_name") || DEFAULT_FILENAME;
  }

  isConfigured() {
    return CLIENT_ID && !CLIENT_ID.startsWith("YOUR_CLIENT_ID");
  }

  init() {
    if (!this.isConfigured()) {
      throw new Error("Google Drive Client ID is not configured in drive.js yet.");
    }
    if (!window.google?.accounts?.oauth2) {
      throw new Error("Google Identity script is still loading—try again in a moment.");
    }
    this.tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: SCOPES,
      callback: () => {}
    });
  }

  authenticate() {
    return new Promise((resolve, reject) => {
      if (!this.tokenClient) this.init();
      this.tokenClient.callback = (resp) => {
        if (resp.error) reject(new Error(resp.error));
        else {
          this.accessToken = resp.access_token;
          resolve(this.accessToken);
        }
      };
      this.tokenClient.requestAccessToken({ prompt: this.accessToken ? "" : "consent" });
    });
  }

  async ensureToken() {
    if (!this.accessToken) await this.authenticate();
  }

  setActiveFile(id, name) {
    this.fileId = id;
    this.fileName = name;
    localStorage.setItem("storyengine_drive_file_id", id);
    localStorage.setItem("storyengine_drive_file_name", name);
  }

  async findExistingFile(filename = this.fileName) {
    await this.ensureToken();
    const q = encodeURIComponent(`name='${filename}' and trashed=false`);
    const res = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,modifiedTime)`, {
      headers: { Authorization: `Bearer ${this.accessToken}` }
    });
    const data = await res.json();
    if (data.files && data.files.length > 0) {
      this.setActiveFile(data.files[0].id, data.files[0].name);
      return this.fileId;
    }
    return null;
  }

  async loadState() {
    await this.ensureToken();
    const id = this.fileId || (await this.findExistingFile());
    if (!id) throw new Error(`No ${this.fileName} found in Drive yet. Click "Drive Save" first.`);

    const res = await fetch(`https://www.googleapis.com/drive/v3/files/${id}?alt=media`, {
      headers: { Authorization: `Bearer ${this.accessToken}` }
    });
    if (!res.ok) {
      this.fileId = null;
      localStorage.removeItem("storyengine_drive_file_id");
      throw new Error("Could not read file from Drive. Try opening again.");
    }
    return { data: await res.json(), fileName: this.fileName };
  }

  // Overwrite active Drive file in place (or create default if none exists yet)
  async saveState(storyStateObj) {
    await this.ensureToken();
    const id = this.fileId || (await this.findExistingFile());
    alert("Save 1")
    if (id) {
      const jsonBody = JSON.stringify(storyStateObj, null, 2);
      const res = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=media`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${this.accessToken}`,
          "Content-Type": "application/json"
        },
        body: jsonBody
      });
      if (!res.ok) throw new Error(`Drive update failed (${res.status})`);
      return this.fileName;
    }
    return await this.saveStateAs(storyStateObj, this.fileName);
  }

  // Always create a new file in Google Drive and switch active pointer to it
  async saveStateAs(storyStateObj, requestedName) {
    await this.ensureToken();
    const cleanName = requestedName.endsWith(".json") ? requestedName : `${requestedName}.json`;
    const jsonBody = JSON.stringify(storyStateObj, null, 2);
    alert("Save 2")
    const metadata = { name: cleanName, mimeType: "application/json" };
    const form = new FormData();
    form.append("metadata", new Blob([JSON.stringify(metadata)], { type: "application/json" }));
    form.append("file", new Blob([jsonBody], { type: "application/json" }));

    const res = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart", {
      method: "POST",
      headers: { Authorization: `Bearer ${this.accessToken}` },
      body: form
    });
    if (!res.ok) throw new Error(`Drive Save As failed (${res.status})`);
    const created = await res.json();
    this.setActiveFile(created.id, cleanName);
    return cleanName;
  }
}
