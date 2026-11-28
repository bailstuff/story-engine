export class MarkdownManager {
  constructor() {
    this.text = "";
    this.fileName = "manuscript.md";
    this.fileHandle = null;
    this.isDirty = false;
    this.showMeta = true;
  }

  getStats() {
    const lines = this.text ? this.text.split("\n") : [];
    let proseWords = 0;

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith("%") || line.startsWith("@")) continue;
      const cleaned = line.replace(/^#{1,4}!?\s*/, "").trim();
      if (cleaned) {
        proseWords += cleaned.split(/\s+/).length;
      }
    }

    return {
      words: proseWords,
      chars: this.text.length,
      lines: lines.length
    };
  }

  getHeadings() {
    const headings = [];
    const lines = this.text.split("\n");
    let offset = 0;

    lines.forEach((line, idx) => {
      const match = line.match(/^(#{1,4})(!?)\s+(.+)$/);
      if (match) {
        headings.push({
          id: `md-heading-${idx}`,
          level: match[1].length,
          title: match[3].trim(),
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
            description: "Markdown & novelWriter Files",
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
              description: "Markdown / novelWriter File",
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
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*\*(.+?)\*\*\*/g, "<strong><em>$1</em></strong>")
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/\*(.+?)\*/g, "<em>$1</em>")
      .replace(/~~(.+?)~~/g, "<del>$1</del>")
      .replace(/==(.+?)==/g, "<mark>$1</mark>")
      .replace(
        /\b((?:NOV|CHAR|CH|ACT|CHP|SC|SUB|BT|BEAT|LYR|TM|RL|RUL|CRB|CLU|REV)_[A-Z0-9_]+)\b/g,
        '<span class="pk-tag">$1</span>'
      );
  }

  toHTML() {
    if (!this.text.trim()) {
      return '<p class="muted">Start typing Markdown or novelWriter syntax on the left, or click <strong>Open .md</strong> to load a file.</p>';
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
      const trimmed = line.trim();
      const escaped = this.escapeHTML(line);

      if (!trimmed) {
        closeLists();
        return;
      }

      // novelWriter metadata lines (@tag:, @char:, @pov:, @location:, @time:, etc.)
      const metaMatch = trimmed.match(/^@([a-zA-Z0-9_-]+):\s*(.*)$/);
      if (metaMatch) {
        closeLists();
        if (!this.showMeta) return;
        const key = this.escapeHTML(metaMatch[1]);
        const val = this.formatInline(this.escapeHTML(metaMatch[2]));
        out.push(
          `<div class="nwd-meta-line"><span class="nwd-meta-key">@${key}:</span> <span>${val}</span></div>`
        );
        return;
      }

      // novelWriter comment, synopsis, story, and ignored (%~) lines
      if (trimmed.startsWith("%")) {
        closeLists();
        if (!this.showMeta) return;

        if (trimmed.startsWith("%~")) {
          const body = this.formatInline(this.escapeHTML(trimmed.slice(2).trim()));
          out.push(
            `<div class="nwd-comment nwd-ignored"><span class="nwd-comment-label">Ignored (%~)</span> ${body}</div>`
          );
          return;
        }

        const specialMatch = trimmed.match(/^%(synopsis|short|story(?:\.[a-zA-Z0-9_-]+)?):\s*(.*)$/i);
        if (specialMatch) {
          const label = this.escapeHTML(specialMatch[1].toUpperCase());
          const body = this.formatInline(this.escapeHTML(specialMatch[2]));
          out.push(
            `<div class="nwd-synopsis"><span class="nwd-comment-label">${label}</span> ${body}</div>`
          );
          return;
        }

        const commentBody = this.formatInline(this.escapeHTML(trimmed.slice(1).trim()));
        out.push(`<div class="nwd-comment"><span class="nwd-comment-label">%</span> ${commentBody}</div>`);
        return;
      }

      // Horizontal rule
      if (/^---+$/.test(trimmed)) {
        closeLists();
        out.push("<hr />");
        return;
      }

      // novelWriter standalone ### scene break
      if (/^###\s*$/.test(trimmed)) {
        closeLists();
        out.push('<div class="scene-break">* * *</div>');
        return;
      }

      // Headings (# through ####, including novelWriter #! / ##! / ###! / ####!)
      const hMatch = trimmed.match(/^(#{1,4})(!?)\s+(.+)$/);
      if (hMatch) {
        closeLists();
        const level = hMatch[1].length;
        const inner = this.formatInline(this.escapeHTML(hMatch[3].trim()));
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
