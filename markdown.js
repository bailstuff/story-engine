export class MarkdownManager {
  constructor() {
    this.text = "";
    this.fileName = "manuscript.md";
    this.fileHandle = null;
    this.isDirty = false;
  }

  getStats() {
    const trimmed = this.text.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    const chars = this.text.length;
    const lines = this.text ? this.text.split("\n").length : 0;
    return { words, chars, lines };
  }

  getHeadings() {
    const headings = [];
    const lines = this.text.split("\n");
    let offset = 0;

    lines.forEach((line, idx) => {
      const match = line.match(/^(#{1,4})\s+(.+)$/);
      if (match) {
        headings.push({
          id: `md-heading-${idx}`,
          level: match[1].length,
          title: match[2].trim(),
          offset
        });
      }
      offset += line.length + 1;
    });

    return headings;
  }

  async openFromDisk() {
    if ("showOpenFilePicker" in window) {
      const [handle] = await window.showOpenFilePicker({
        types: [
          {
            description: "Markdown & Story Files",
            accept: { "text/markdown": [".md", ".nwd", ".markdown", ".txt"] }
          }
        ]
      });
      this.fileHandle = handle;
      const file = await handle.getFile();
      this.fileName = file.name;
      this.text = await file.text();
      this.isDirty = false;
      return this.fileName;
    }

    return new Promise((resolve, reject) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".md,.nwd,.markdown,.txt";
      input.onchange = async (e) => {
        try {
          const file = e.target.files[0];
          if (!file) return;
          this.fileHandle = null;
          this.fileName = file.name;
          this.text = await file.text();
          this.isDirty = false;
          resolve(this.fileName);
        } catch (err) {
          reject(err);
        }
      };
      input.click();
    });
  }

  async saveToDisk(forceSaveAs = false) {
    if ("showSaveFilePicker" in window) {
      if (!this.fileHandle || forceSaveAs) {
        this.fileHandle = await window.showSaveFilePicker({
          suggestedName: this.fileName || "manuscript.md",
          types: [
            {
              description: "Markdown File",
              accept: { "text/markdown": [".md", ".nwd"] }
            }
          ]
        });
        this.fileName = this.fileHandle.name;
      }
      const writable = await this.fileHandle.createWritable();
      await writable.write(this.text);
      await writable.close();
      this.isDirty = false;
      return this.fileName;
    }

    let targetName = this.fileName || "manuscript.md";
    if (forceSaveAs) {
      const entered = prompt("Save Markdown file as:", targetName);
      if (!entered) return null;
      targetName = /\.(md|nwd|txt)$/i.test(entered) ? entered : `${entered}.md`;
      this.fileName = targetName;
    }

    const blob = new Blob([this.text], { type: "text/markdown;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = targetName;
    a.click();
    this.isDirty = false;
    return targetName;
  }

  escapeHTML(str) {
    return String(str ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  formatInline(escapedLine) {
    return escapedLine
      // Inline code
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      // Bold & italic
      .replace(/\*\*\*(.+?)\*\*\*/g, "<strong><em>$1</em></strong>")
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/\*(.+?)\*/g, "<em>$1</em>")
      // Highlight StoryEngine PK tags (e.g., CHAR_01, SC_01, TM_01)
      .replace(
        /\b((?:NOV|CHAR|CH|ACT|CHP|SC|SUB|BT|BEAT|LYR|TM|RL|RUL|CRB|CLU|REV)_[A-Z0-9_]+)\b/g,
        '<span class="pk-tag">$1</span>'
      );
  }

  toHTML() {
    if (!this.text.trim()) {
      return '<p class="muted">Start typing Markdown on the left or click <strong>Open .md</strong> to load a story file.</p>';
    }

    const lines = this.text.split("\n");
    const out = [];
    let inUl = false;
    let inOl = false;

    const closeLists = () => {
      if (inUl) {
        out.push("</ul>");
        inUl = false;
      }
      if (inOl) {
        out.push("</ol>");
        inOl = false;
      }
    };

    lines.forEach((rawLine, idx) => {
      const line = rawLine.trimEnd();
      const escaped = this.escapeHTML(line);

      if (!line.trim()) {
        closeLists();
        return;
      }

      // Horizontal rule
      if (/^---+$/.test(line.trim())) {
        closeLists();
        out.push("<hr />");
        return;
      }

      // Headings (# through ####)
      const hMatch = line.match(/^(#{1,4})\s+(.+)$/);
      if (hMatch) {
        closeLists();
        const level = hMatch[1].length;
        const inner = this.formatInline(this.escapeHTML(hMatch[2].trim()));
        out.push(`<h${level} id="md-heading-${idx}">${inner}</h${level}>`);
        return;
      }

      // Blockquote
      if (line.startsWith("> ")) {
        closeLists();
        out.push(`<blockquote>${this.formatInline(escaped.slice(2))}</blockquote>`);
        return;
      }

      // Unordered list
      if (/^[-*]\s+/.test(line)) {
        if (inOl) {
          out.push("</ol>");
          inOl = false;
        }
        if (!inUl) {
          out.push("<ul>");
          inUl = true;
        }
        out.push(`<li>${this.formatInline(escaped.replace(/^[-*]\s+/, ""))}</li>`);
        return;
      }

      // Ordered list
      if (/^\d+\.\s+/.test(line)) {
        if (inUl) {
          out.push("</ul>");
          inUl = false;
        }
        if (!inOl) {
          out.push("<ol>");
          inOl = true;
        }
        out.push(`<li>${this.formatInline(escaped.replace(/^\d+\.\s+/, ""))}</li>`);
        return;
      }

      closeLists();
      out.push(`<p>${this.formatInline(escaped)}</p>`);
    });

    closeLists();
    return out.join("\n");
  }
}
