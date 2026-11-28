import * as cloudStorage from './cloudStorage.js';
import { StoryDB, SCHEMA_RULES, createEmptyState } from "./db.js";

const db = new StoryDB();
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
  rulesReport: document.getElementById("rules-report")
};

function markDirty(dirty = true) {
  isDirty = dirty;
  els.dirty.textContent = dirty ? "Unsaved Changes" : "Saved";
  els.dirty.className = dirty ? "status-dirty" : "status-clean";
}

function escapeHTML(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function renderTree() {
  const s = db.state;
  const leafHTML = (table, pk, label, warn = false) => {
    const active = selected.table === table && selected.pk === pk ? "selected" : "";
    return `<div class="tree-leaf ${active}" data-table="${table}" data-pk="${pk}">
      <span><span class="pk-tag">${pk}</span>${escapeHTML(label || "(Untitled)")}</span>
      ${warn ? `<span class="fk-warn" title="Broken Foreign Key">!</span>` : ""}
    </div>`;
  };

  let html = "";
  // Novel Root
  for (const [pk, nov] of Object.entries(s.novel)) {
    html += leafHTML("novel", pk, nov.title);
  }

  // Manuscript Hierarchy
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

  // Independent & Polymorphic Tables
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
}

function renderInspector() {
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
  // 1. Timeline Report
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

  // 2. Clue & Layer Ledger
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

  // 3. Rules & Integrity Audit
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

function renderAll() {
  renderTree();
  renderEditor();
  renderInspector();
  renderReports();
}

// Event Bindings
els.quickAdd.addEventListener("change", () => {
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
    document.getElementById(`view-${targetView}`).classList.add("active");
    renderReports();
  });
});

els.layerFilter.addEventListener("change", renderReports);

document.getElementById("btn-new").addEventListener("click", () => {
  if (isDirty && !confirm("Discard unsaved changes and start a new story state?")) return;
  db.state = createEmptyState();
  db.fileHandle = null;
  selected = { table: "novel", pk: "NOV_01" };
  markDirty(false);
  renderAll();
});

document.getElementById("btn-open").addEventListener("click", async () => {
  try {
    await db.openFromDisk();
    selected = { table: "novel", pk: "NOV_01" };
    markDirty(false);
    renderAll();
  } catch (err) {
    if (err.name !== "AbortError") alert(`Open failed: ${err.message}`);
  }
});

document.getElementById("btn-save").addEventListener("click", async () => {
  try {
    await db.saveToDisk();
    markDirty(false);
  } catch (err) {
    if (err.name !== "AbortError") alert(`Save failed: ${err.message}`);
  }
});

document.getElementById("btn-export-md").addEventListener("click", () => {
  const md = db.exportMarkdown();
  const blob = new Blob([md], { type: "text/markdown" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "Story_Bible_Export.md";
  a.click();
});
document.getElementById("btn-drive-open").addEventListener("click", async () => {
  try {
    const { data, fileName } = await drive.loadState();
    db.state = db.normalizeState(data);
    db.fileHandle = null;
    selected = { table: "novel", pk: "NOV_01" };
    setStorageTarget(`Drive: ${fileName}`);
    markDirty(false);
    renderAll();
  } catch (err) {
    alert(`Drive Open: ${err.message}`);
  }
});

document.getElementById("btn-drive-save").addEventListener("click", async () => {
  try {
    const savedName = await drive.saveState(db.state);
    setStorageTarget(`Drive: ${savedName}`);
    markDirty(false);
  } catch (err) {
    alert(`Drive Save: ${err.message}`);
  }
});

document.getElementById("btn-drive-save-as").addEventListener("click", async () => {
  const suggested = drive.fileName.replace(/\.json$/i, "_copy.json");
  const nextName = prompt("Save new file on Google Drive as:", suggested);
  if (!nextName) return;
  try {
    const savedName = await drive.saveStateAs(db.state, nextName.trim());
    setStorageTarget(`Drive: ${savedName}`);
    markDirty(false);
  } catch (err) {
    alert(`Drive Save As: ${err.message}`);
  }
});

document.getElementById("btn-save").addEventListener("click", async () => {
  try {
    const savedName = await db.saveToDisk(false);
    if (savedName) {
      setStorageTarget(`Local: ${savedName}`);
      markDirty(false);
    }
  } catch (err) {
    if (err.name !== "AbortError") alert(`Local Save: ${err.message}`);
  }
});

document.getElementById("btn-save-as").addEventListener("click", async () => {
  try {
    const savedName = await db.saveToDisk(true, "story_state_copy.json");
    if (savedName) {
      setStorageTarget(`Local: ${savedName}`);
      markDirty(false);
    }
  } catch (err) {
    if (err.name !== "AbortError") alert(`Local Save As: ${err.message}`);
  }
});
renderAll();
