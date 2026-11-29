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
          html += leafHTML("layers", lyPK, `[${ly.type}] ${ly.title || "Layer"}`);
        }
        html += `</details>`;
      }
      html += `</details>`;
    }
    html += `</details>`;
  }
  html += `</details>`;

  const sideGroups = [
    ["characters", "Characters", r => r.primary_alias_operational_name || r.legal_name],
    ["timeline", "Timeline Anchors", r => `${r.timeline_position} -> ${r.target}`],
    ["rules", "Rules & Constraints", r => `[${r.category}] ${r.title}`]
  ];

  for (const [tbl, heading, labelFn] of sideGroups) {
    const entries = Object.entries(s[tbl]);
    html += `<details open><summary><strong>${heading} (${entries.length})</strong></summary>`;
    for (const [pk, row] of entries) {
      const rule = SCHEMA_RULES[tbl];
      const badFK = rule.parentTables.length > 0 && !db.validateFK(row.target, rule.parentTables);
      html += leafHTML(tbl, pk, labelFn(row), badFK);
    }
    html += `</details>`;
  }

  els.tree.innerHTML = html;
  els.tree.querySelectorAll(".tree-leaf").forEach(node => {
    node.onclick = () => {
      selected = { table: node.dataset.table, pk: node.dataset.pk };
      renderAll();
    };
  });
}

function renderEditor() {
  if (!els.form || !els.editorHeading || !els.editorActions) return;
  const { table, pk } = selected;
  const row = db.state[table]?.[pk];
  if (!row) {
    els.editorHeading.textContent = "No Record Selected";
    els.editorActions.innerHTML = "";
    els.form.innerHTML = `<p class="muted">Select a node in the tree.</p>`;
    return;
  }

  els.editorHeading.textContent = `${SCHEMA_RULES[table].label}: ${pk}`;
  els.editorActions.innerHTML = pk !== "NOV_01"
    ? `<button id="btn-rename-pk">Rename PK</button> <button id="btn-delete-pk" class="danger">Delete</button>`
    : "";

  const parentOptions = db.getValidParents(table);
  let formHTML = `<form id="entity-form">`;

  if (parentOptions.length > 0) {
    formHTML += `<div class="field-group">
      <label for="f-target">Parent Foreign Key (target)</label>
      <select id="f-target" name="target">
        ${parentOptions.map(o => `<option value="${o.pk}" ${o.pk === row.target ? "selected" : ""}>${escapeHTML(o.label)}</option>`).join("")}
      </select>
    </div>`;
  }

  for (const [key, val] of Object.entries(row)) {
    if (key === "timestamp" || key === "target") continue;

    if (key === "type" && table === "layers") {
      formHTML += `<div class="field-group"><label>Layer Type</label><select name="type">
        ${["Crumb", "Clue", "Reveal"].map(t => `<option value="${t}" ${val === t ? "selected" : ""}>${t}</option>`).join("")}
      </select></div>`;
    } else if (key === "category" && table === "rules") {
      formHTML += `<div class="field-group"><label>Rule Category</label><select name="category">
        ${["Operational", "World/Tech", "Character/Cover", "Structural"].map(c => `<option value="${c}" ${val === c ? "selected" : ""}>${c}</option>`).join("")}
      </select></div>`;
    } else if (key === "beat_tag" && table === "layers") {
      const beats = Object.entries(db.state.beats);
      formHTML += `<div class="field-group"><label>Linked Beat (Optional FK)</label><select name="beat_tag">
        <option value="">-- Span Entire Scene / Sub --</option>
        ${beats.map(([bPK, b]) => `<option value="${bPK}" ${val === bPK ? "selected" : ""}>${bPK} — ${escapeHTML(b.title || "Beat")}</option>`).join("")}
      </select></div>`;
    } else if (Array.isArray(val)) {
      const chars = Object.entries(db.state.characters);
      formHTML += `<div class="field-group"><label>${key} (Hold Ctrl/Cmd to multi-select)</label>
        <select name="${key}" multiple size="4">
          ${chars.map(([cPK, c]) => `<option value="${cPK}" ${val.includes(cPK) ? "selected" : ""}>${cPK} — ${escapeHTML(c.primary_alias_operational_name || c.legal_name)}</option>`).join("")}
        </select></div>`;
    } else if (typeof val === "number") {
      formHTML += `<div class="field-group"><label>${key}</label><input type="number" name="${key}" value="${val}" /></div>`;
    } else if (key.includes("detail") || key.includes("notes") || key.includes("back_story") || key.includes("wardrobe")) {
      formHTML += `<div class="field-group"><label>${key}</label><textarea name="${key}">${escapeHTML(val)}</textarea></div>`;
    } else {
      formHTML += `<div class="field-group"><label>${key}</label><input type="text" name="${key}" value="${escapeHTML(val)}" /></div>`;
    }
  }

  formHTML += `<p class="muted">Last modified: ${row.timestamp}</p></form>`;
  els.form.innerHTML = formHTML;

  const form = document.getElementById("entity-form");
  form.addEventListener("input", () => syncFormToDB(form, table, pk));
  form.addEventListener("change", () => syncFormToDB(form, table, pk));

  document.getElementById("btn-rename-pk")?.addEventListener("click", () => {
    const next = prompt(`Rename Primary Key ${pk} to:`, pk);
    if (!next) return;
    try {
      const updatedPK = db.renamePK(table, pk, next);
      selected.pk = updatedPK;
      markDirty();
      renderAll();
    } catch (err) {
      alert(err.message);
    }
  });

  document.getElementById("btn-delete-pk")?.addEventListener("click", () => {
    if (!confirm(`Delete ${pk}?`)) return;
    try {
      db.deletePK(table, pk);
      selected = { table: "novel", pk: "NOV_01" };
      markDirty();
      renderAll();
    } catch (err) {
      alert(err.message);
    }
  });
}

function syncFormToDB(form, table, pk) {
  const current = db.state[table][pk];
  const patch = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.multiple) {
      patch[el.name] = Array.from(el.selectedOptions).map(o => o.value);
    } else if (typeof current[el.name] === "number") {
      patch[el.name] = Number(el.value) || 0;
    } else {
      patch[el.name] = el.value;
    }
  }
  db.update(table, pk, patch);
  markDirty();
  renderTree();
  renderInspector();
  refreshTagInserter();
}

function renderInspector() {
  if (!els.inspector) return;
  const { table, pk } = selected;
  const row = db.state[table]?.[pk];
  if (!row) {
    els.inspector.innerHTML = "";
    return;
  }

  const dependents = db.findDependents(pk);
  const globalRules = Object.entries(db.state.rules).filter(([, r]) => r.target === "NOV_01" || r.target === pk);

  let html = `<div class="card"><h4>Direct Children &amp; References (${dependents.length})</h4>`;
  if (dependents.length === 0) {
    html += `<p class="muted">No child rows reference ${pk}.</p>`;
  } else {
    html += dependents.map(d =>
      `<div><span class="pk-tag">${d.pk}</span>(${d.table}) ${escapeHTML(d.row.title || d.row.timeline_position || "")}</div>`
    ).join("");
  }
  html += `</div>`;

  html += `<div class="card"><h4>Applicable Rules (${globalRules.length})</h4>`;
  if (globalRules.length === 0) {
    html += `<p class="muted">No rules scoped to ${pk} or NOV_01.</p>`;
  } else {
    html += globalRules.map(([rPK, r]) =>
      `<div><span class="pk-tag">${rPK}</span><strong>[${r.category}]</strong> ${escapeHTML(r.title)}</div>`
    ).join("");
  }
  html += `</div>`;

  els.inspector.innerHTML = html;
}

function renderReports() {
  if (els.timelineReport) {
    const timelineRows = Object.entries(db.state.timeline)
      .sort((a, b) => (a[1].sort_index || 0) - (b[1].sort_index || 0));
    els.timelineReport.innerHTML = timelineRows.length
      ? `<table><thead><tr><th>Sort</th><th>TM PK</th><th>Story Time</th><th>Target FK</th><th>Title / Notes</th></tr></thead><tbody>
          ${timelineRows.map(([pk, t]) => `<tr>
            <td>${t.sort_index}</td><td class="pk-tag">${pk}</td><td>${escapeHTML(t.timeline_position)}</td>
            <td class="pk-tag">${t.target}</td><td><strong>${escapeHTML(t.title)}</strong><br><span class="muted">${escapeHTML(t.notes)}</span></td>
          </tr>`).join("")}
        </tbody></table>`
      : `<p class="muted">No timeline anchors created yet.</p>`;
  }

  if (els.layersReport && els.layerFilter) {
    const filter = els.layerFilter.value;
    const layerRows = Object.entries(db.state.layers)
      .filter(([, l]) => filter === "ALL" || l.type === filter)
      .sort((a, b) => (a[1].order || 0) - (b[1].order || 0));
    els.layersReport.innerHTML = layerRows.length
      ? `<table><thead><tr><th>Layer PK</th><th>Type</th><th>Target</th><th>Beat</th><th>Title</th><th>Aware Characters</th></tr></thead><tbody>
          ${layerRows.map(([pk, l]) => `<tr>
            <td class="pk-tag">${pk}</td><td><strong>${l.type}</strong></td><td class="pk-tag">${l.target}</td>
            <td class="pk-tag">${l.beat_tag || "—"}</td><td>${escapeHTML(l.title)}</td>
            <td>${(l.character_tags_aware || []).join(", ") || "Reader / Unassigned"}</td>
          </tr>`).join("")}
        </tbody></table>`
      : `<p class="muted">No layer items match the selected filter.</p>`;
  }

  if (els.rulesReport) {
    const issues = db.auditIntegrity();
    const rules = Object.entries(db.state.rules);
    let auditHTML = `<div class="card"><h4>Referential Integrity Check</h4>`;
    auditHTML += issues.length === 0
      ? `<p style="color:var(--ok)">All Primary Keys and Foreign Keys are valid (0 broken links).</p>`
      : issues.map(i => `<p style="color:var(--danger)">[${i.table}] ${i.pk}: ${escapeHTML(i.issue)}</p>`).join("");
    auditHTML += `</div>`;

    auditHTML += rules.length
      ? `<table><thead><tr><th>Rule PK</th><th>Category</th><th>Scope (Target)</th><th>Title</th><th>Specification</th></tr></thead><tbody>
          ${rules.map(([pk, r]) => `<tr>
            <td class="pk-tag">${pk}</td><td>${r.category}</td><td class="pk-tag">${r.target}</td>
            <td><strong>${escapeHTML(r.title)}</strong></td><td>${escapeHTML(r.description_detail || r.notes)}</td>
          </tr>`).join("")}
        </tbody></table>`
      : `<p class="muted">No story rules defined yet.</p>`;
    els.rulesReport.innerHTML = auditHTML;
  }
}

function refreshTagInserter() {
  if (!els.mdInsertTag) return;
  const groups = [
    ["characters", "Characters", r => r.primary_alias_operational_name || r.legal_name],
    ["scenes", "Scenes", r => r.title || `Scene ${r.scene_number}`],
    ["beats", "Beats", r => r.title],
    ["layers", "Layers", r => `[${r.type}] ${r.title}`],
    ["timeline", "Timeline", r => r.timeline_position],
    ["rules", "Rules", r => r.title]
  ];

  let optionsHTML = `<option value="">Insert Story Tag...</option>`;
  for (const [tbl, label, nameFn] of groups) {
    const entries = Object.entries(db.state[tbl] || {});
    if (entries.length === 0) continue;
    optionsHTML += `<optgroup label="${label}">`;
    for (const [pk, row] of entries) {
      const desc = escapeHTML(nameFn(row) || "");
      optionsHTML += `<option value="${pk}">${pk}${desc ? ` — ${desc}` : ""}</option>`;
    }
    optionsHTML += `</optgroup>`;
  }
  els.mdInsertTag.innerHTML = optionsHTML;
}

function renderManuscript() {
  if (els.mdPreview) {
    els.mdPreview.innerHTML = mdDoc.toHTML();
  }

  if (els.mdFileStatus) {
    els.mdFileStatus.textContent = mdDoc.isDirty ? `${mdDoc.fileName} *` : mdDoc.fileName;
    els.mdFileStatus.className = mdDoc.isDirty ? "status-dirty" : "status-clean";
  }

  if (els.mdWordCount) {
    const { words, lines } = mdDoc.getStats();
    els.mdWordCount.textContent = `${words.toLocaleString()} words • ${lines} lines`;
  }

  if (els.mdOutline) {
    const headings = mdDoc.getHeadings();
    els.mdOutline.innerHTML = headings.length
      ? headings
          .map(
            h =>
              `<div class="tree-leaf md-outline-item md-lvl-${h.level}" data-offset="${h.offset}" data-target-id="${h.id}">${escapeHTML(h.title)}</div>`
          )
          .join("")
      : `<p class="muted">Add <code>#</code> headings in your Markdown to navigate sections.</p>`;

    els.mdOutline.querySelectorAll(".md-outline-item").forEach(item => {
      item.addEventListener("click", () => {
        const offset = Number(item.dataset.offset) || 0;
        if (els.mdEditor) {
          els.mdEditor.focus();
          els.mdEditor.setSelectionRange(offset, offset);
        }
        const previewEl = document.getElementById(item.dataset.targetId);
        previewEl?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
  }
}

function renderAll() {
  renderTree();
  renderEditor();
  renderInspector();
  renderReports();
  refreshTagInserter();
  renderManuscript();
}

// Event Bindings — Relational Outliner
els.quickAdd?.addEventListener("change", () => {
  const table = els.quickAdd.value;
  els.quickAdd.value = "";
  if (!table) return;
  try {
    const pk = db.insert(table);
    selected = { table, pk };
    markDirty();
    renderAll();
  } catch (err) {
    alert(err.message);
  }
});

document.querySelectorAll(".tab-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    const targetView = btn.dataset.view;
    document.querySelectorAll(".workspace, .report-view").forEach(v => v.classList.remove("active"));
    document.getElementById(`view-${targetView}`)?.classList.add("active");
    if (targetView === "manuscript") {
      renderManuscript();
    } else {
      renderReports();
    }
  });
});

els.layerFilter?.addEventListener("change", renderReports);

document.getElementById("btn-new")?.addEventListener("click", () => {
  if (isDirty && !confirm("Discard unsaved changes and start a new story state?")) return;
  db.state = createEmptyState();
  db.fileHandle = null;
  selected = { table: "novel", pk: "NOV_01" };
  setStorageTarget("");
  markDirty(false);
  renderAll();
});

document.getElementById("btn-open")?.addEventListener("click", async () => {
  try {
    await db.openFromDisk();
    const firstNovelPK = Object.keys(db.state.novel || {})[0] || "NOV_01";
    selected = { table: "novel", pk: firstNovelPK };
    setStorageTarget(db.fileHandle?.name || "Loaded JSON");
    markDirty(false);
    renderAll();
  } catch (err) {
    if (err.name !== "AbortError") alert(`Open failed: ${err.message}`);
  }
});

document.getElementById("btn-save")?.addEventListener("click", async () => {
  try {
    const savedName = await db.saveToDisk(false);
    if (savedName) {
      setStorageTarget(savedName);
      markDirty(false);
    }
  } catch (err) {
    if (err.name !== "AbortError") alert(`Save failed: ${err.message}`);
  }
});

document.getElementById("btn-save-as")?.addEventListener("click", async () => {
  try {
    const savedName = await db.saveToDisk(true, "story_state_copy.json");
    if (savedName) {
      setStorageTarget(savedName);
      markDirty(false);
    }
  } catch (err) {
    if (err.name !== "AbortError") alert(`Save As failed: ${err.message}`);
  }
});

document.getElementById("btn-export-md")?.addEventListener("click", () => {
  const md = db.exportMarkdown();
  const blob = new Blob([md], { type: "text/markdown" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "Story_Bible_Export.md";
  a.click();
});

// Event Bindings — Manuscript (.md) Workspace
const SYNTAX_SNIPPETS = {
  bold:       { prefix: "**", suffix: "**", placeholder: "bold text" },
  italic:     { prefix: "*", suffix: "*", placeholder: "italic text" },
  bolditalic: { prefix: "***", suffix: "***", placeholder: "bold italic" },
  highlight:  { prefix: "==", suffix: "==", placeholder: "highlighted text" },
  strike:     { prefix: "~~", suffix: "~~", placeholder: "deleted text" },
  code:       { prefix: "`", suffix: "`", placeholder: "code" },
  h1:         { prefix: "# ", placeholder: "Act Title", block: true },
  h2:         { prefix: "## ", placeholder: "Chapter Title", block: true },
  h3:         { prefix: "### ", placeholder: "Scene Title", block: true },
  h4:         { prefix: "#### ", placeholder: "Section Title", block: true },
  nwd_h1:     { prefix: "#! ", placeholder: "Unnumbered Title", block: true },
  nwd_h2:     { prefix: "##! ", placeholder: "Unnumbered Chapter", block: true },
  nwd_h3:     { prefix: "###! ", placeholder: "Unnumbered Scene", block: true },
  quote:      { prefix: "> ", placeholder: "Quote or log entry", block: true },
  bullet:     { prefix: "- ", placeholder: "List item", block: true },
  hr:         { prefix: "---\n", block: true },
  scenebreak: { prefix: "###\n", block: true },
  tag:        { prefix: "@tag: ", placeholder: "SC_01", block: true },
  pov:        { prefix: "@pov: ", placeholder: "CHAR_01", block: true },
  char:       { prefix: "@char: ", placeholder: "CHAR_01, CHAR_02", block: true },
  location:   { prefix: "@location: ", placeholder: "Location", block: true },
  time:       { prefix: "@time: ", placeholder: "TM_01", block: true },
  plot:       { prefix: "@plot: ", placeholder: "LYR_01", block: true },
  synopsis:   { prefix: "%synopsis: ", placeholder: "Scene summary...", block: true },
  short:      { prefix: "%short: ", placeholder: "One-line beat...", block: true },
  comment:    { prefix: "% ", placeholder: "Editor note...", block: true },
  ignored:    { prefix: "%~ ", placeholder: "Ignored draft text...", block: true },
  scene_tpl:  {
    prefix: "### Scene Title\n@tag: \n@pov: \n@char: \n@location: \n%synopsis: \n\n",
    block: true
  }
};

function insertSyntaxSnippet({ prefix = "", suffix = "", placeholder = "", block = false }) {
  if (!els.mdEditor) return;
  const start = els.mdEditor.selectionStart ?? els.mdEditor.value.length;
  const end = els.mdEditor.selectionEnd ?? start;
  const selectedText = els.mdEditor.value.slice(start, end);

  const needsLeadingNewline = block && start > 0 && els.mdEditor.value[start - 1] !== "\n";
  const lead = needsLeadingNewline ? "\n" : "";
  const middle = selectedText || placeholder;
  const insertion = `${lead}${prefix}${middle}${suffix}`;

  els.mdEditor.value =
    els.mdEditor.value.slice(0, start) + insertion + els.mdEditor.value.slice(end);
  els.mdEditor.focus();

  if (!selectedText && placeholder) {
    const selStart = start + lead.length + prefix.length;
    els.mdEditor.setSelectionRange(selStart, selStart + placeholder.length);
  } else {
    const cursor = start + insertion.length;
    els.mdEditor.setSelectionRange(cursor, cursor);
  }

  mdDoc.text = els.mdEditor.value;
  mdDoc.isDirty = true;
  renderManuscript();
}

els.mdEditor?.addEventListener("input", () => {
  mdDoc.text = els.mdEditor.value;
  mdDoc.isDirty = true;
  renderManuscript();
});

els.mdEditor?.addEventListener("keydown", (e) => {
  if (e.key === "Tab") {
    e.preventDefault();
    const start = els.mdEditor.selectionStart;
    const end = els.mdEditor.selectionEnd;
    els.mdEditor.value =
      els.mdEditor.value.substring(0, start) + "  " + els.mdEditor.value.substring(end);
    els.mdEditor.selectionStart = els.mdEditor.selectionEnd = start + 2;
    mdDoc.text = els.mdEditor.value;
    mdDoc.isDirty = true;
    renderManuscript();
  }
});

els.mdInsertSyntax?.addEventListener("change", () => {
  const key = els.mdInsertSyntax.value;
  els.mdInsertSyntax.value = "";
  const snippet = SYNTAX_SNIPPETS[key];
  if (snippet) insertSyntaxSnippet(snippet);
});

els.mdInsertTag?.addEventListener("change", () => {
  const tag = els.mdInsertTag.value;
  els.mdInsertTag.value = "";
  if (!tag || !els.mdEditor) return;

  const start = els.mdEditor.selectionStart ?? els.mdEditor.value.length;
  const end = els.mdEditor.selectionEnd ?? start;
  const lineStart = els.mdEditor.value.lastIndexOf("\n", start - 1) + 1;
  const lineBeforeCursor = els.mdEditor.value.slice(lineStart, start).trimStart();
  const onDirectiveLine = /^@[a-zA-Z0-9_-]+:/.test(lineBeforeCursor);
  const insertion = onDirectiveLine ? tag : `[${tag}]`;

  els.mdEditor.value =
    els.mdEditor.value.slice(0, start) + insertion + els.mdEditor.value.slice(end);
  els.mdEditor.focus();
  els.mdEditor.selectionStart = els.mdEditor.selectionEnd = start + insertion.length;
  mdDoc.text = els.mdEditor.value;
  mdDoc.isDirty = true;
  renderManuscript();
});

document.getElementById("btn-md-ref")?.addEventListener("click", () => {
  if (!els.mdRefDrawer) return;
  els.mdRefDrawer.hidden = !els.mdRefDrawer.hidden;
});

els.mdToggleMeta?.addEventListener("change", () => {
  if (!els.mdToggleMeta) return;
  mdDoc.showMeta = els.mdToggleMeta.checked;
  renderManuscript();
});

document.querySelectorAll(".md-mode-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".md-mode-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    const mode = btn.dataset.mdMode;
    if (els.mdWorkspace) {
      els.mdWorkspace.className = `md-workspace mode-${mode}`;
    }
  });
});

document.getElementById("btn-md-new")?.addEventListener("click", () => {
  if (mdDoc.isDirty && !confirm("Discard unsaved Markdown changes and start a blank file?")) return;
  mdDoc.text = "";
  mdDoc.fileName = "manuscript.md";
  mdDoc.fileHandle = null;
  mdDoc.isDirty = false;
  if (els.mdEditor) els.mdEditor.value = "";
  renderManuscript();
});

document.getElementById("btn-md-open")?.addEventListener("click", async () => {
  try {
    await mdDoc.openFromDisk();
    if (els.mdEditor) els.mdEditor.value = mdDoc.text;
    renderManuscript();
  } catch (err) {
    if (err.name !== "AbortError") alert(`Markdown Open failed: ${err.message}`);
  }
});

document.getElementById("btn-md-save")?.addEventListener("click", async () => {
  try {
    await mdDoc.saveToDisk(false);
    renderManuscript();
  } catch (err) {
    if (err.name !== "AbortError") alert(`Markdown Save failed: ${err.message}`);
  }
});

document.getElementById("btn-md-save-as")?.addEventListener("click", async () => {
  try {
    await mdDoc.saveToDisk(true);
    renderManuscript();
  } catch (err) {
    if (err.name !== "AbortError") alert(`Markdown Save As failed: ${err.message}`);
  }
});

renderAll();
