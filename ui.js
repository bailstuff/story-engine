import { StoryDB, SCHEMA_RULES, createEmptyState } from "./db.js";
import { MarkdownManager } from "./markdown.js";

const db = new StoryDB();
const mdDoc = new MarkdownManager();

let selected = { table: "novel", pk: "NOV_01" };
let isDirty = false;

const els = {
  tree: document.getElementById("tree-container"),
  form: document.getElementById("form-container"),
  editorHeading: document.getElementById("editor-heading"),
  editorActions: document.getElementById("editor-actions"),
  inspector: document.getElementById("inspector-container"),
  dirty: document.getElementById("dirty-indicator"),
  quickAdd: document.getElementById("quick-add-select"),
  timelineReport: document.getElementById("timeline-report"),
  layersReport: document.getElementById("layers-report"),
  layerFilter: document.getElementById("layer-filter"),
  rulesReport: document.getElementById("rules-report"),
  storageTarget: document.getElementById("storage-target"),
  mdWorkspace: document.getElementById("md-workspace"),
  mdEditor: document.getElementById("md-editor"),
  mdPreview: document.getElementById("md-preview"),
  mdOutline: document.getElementById("md-outline-list"),
  mdFileStatus: document.getElementById("md-file-status"),
  mdWordCount: document.getElementById("md-word-count"),
  mdInsertSyntax: document.getElementById("md-insert-syntax"),
  mdInsertTag: document.getElementById("md-insert-tag"),
  mdRefDrawer: document.getElementById("md-ref-drawer"),
  mdToggleMeta: document.getElementById("md-toggle-meta")
};

function markDirty(dirty = true) {
  isDirty = dirty;
  if (!els.dirty) return;
  els.dirty.textContent = dirty ? "Unsaved Changes" : "Saved";
  els.dirty.className = dirty ? "status-dirty" : "status-clean";
}

function setStorageTarget(label) {
  if (els.storageTarget) {
    els.storageTarget.textContent = label;
  }
}

function escapeHTML(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function renderTree() {
  if (!els.tree) return;
  const s = db.state;
  const leafHTML = (table, pk, label, warn = false) => {
    const active = selected.table === table && selected.pk === pk ? "selected" : "";
    return `<div class="tree-leaf ${active}" data-table="${table}" data-pk="${pk}">
      <span><span class="pk-tag">${pk}</span>${escapeHTML(label || "(Untitled)")}</span>
      ${warn ? `<span class="fk-warn" title="Broken Foreign Key">!</span>` : ""}
    </div>`;
  };

  let html = "";
  for (const [pk, nov] of Object.entries(s.novel)) {
    html += leafHTML("novel", pk, nov.title);
  }

  html += `<details open><summary><strong>Manuscript Hierarchy</strong></summary>`;
  for (const [actPK, act] of Object.entries(s.acts)) {
    html += `<details open><summary><span class="pk-tag">${actPK}</span>${escapeHTML(act.title || "Act")}</summary>`;
    html += leafHTML("acts", actPK, `Edit ${act.title || actPK}`);
    const chapters = Object.entries(s.chapters).filter(([, c]) => c.target === actPK);
    for (const [chPK, ch] of chapters) {
      html += `<details open><summary><span class="pk-tag">${chPK}</span>${escapeHTML(ch.title || "Chapter")}</summary>`;
      html += leafHTML("chapters", chPK, `Edit ${ch.title || chPK}`);
      const scenes = Object.entries(s.scenes)
        .filter(([, sc]) => sc.target === chPK)
        .sort((a, b) => (a[1].scene_number || 0) - (b[1].scene_number || 0));
      for (const [scPK, sc] of scenes) {
        html += `<details open><summary><span class="pk-tag">${scPK}</span>#${sc.scene_number} ${escapeHTML(sc.title || "Scene")}</summary>`;
        html += leafHTML("scenes", scPK, `Edit Scene #${sc.scene_number}`);

        const subs = Object.entries(s.scene_subs).filter(([, sub]) => sub.target === scPK);
        for (const [subPK, sub] of subs) {
          html += leafHTML("scene_subs", subPK, sub.title || "Scene Sub");
        }

        const validTargets = new Set([scPK, ...subs.map(([id]) => id)]);
        const beats = Object.entries(s.beats)
          .filter(([, b]) => validTargets.has(b.target))
          .sort((a, b) => (a[1].order || 0) - (b[1].order || 0));
        for (const [btPK, bt] of beats) {
          html += leafHTML("beats", btPK, `[${bt.order}] ${bt.title || "Beat"}`);
        }

        const layers = Object.entries(s.layers)
          .filter(([, l]) => validTargets.has(l.target))
          .sort((a, b) => (a[1].order || 0) - (b[1].order || 0));
        for (const [lyPK, ly] of layers) {
          html += leafHTML("layers", lyPK,
