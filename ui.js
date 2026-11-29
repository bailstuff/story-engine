import { StoryDB, TABLE_CONFIG, STRUCTURAL_TO_TABLE } from './db.js';
import {
  escapeHtml,
  generateMermaidFlowchart,
  generateBlueprintMarkdown,
  generateStoryBibleMarkdown,
  renderManuscriptPreview
} from './markdown.js';

class StoryUI {
  constructor() {
    this.db = new StoryDB();
    this.activeTab = 'blueprint';
    this.bpSubtab = 'blocks';
    this.diagramMode = 'visual';

    this.selectedBlockPK = null;
    this.selectedTmPK = null;
    this.selectedTree = { table: 'novel', pk: 'NOV_01' };

    this.jsonFileHandle = null;
    this.mdFileHandle = null;
    this.mdFileName = 'unsaved_draft.md';

    this.bindEvents();
    this.renderAll();
  }

  setStatus(msg) {
    const el = document.getElementById('status-message');
    if (el) el.textContent = msg;
  }

  refreshHeaderBadges() {
    const novel = Object.values(this.db.state.novel)[0];
    document.getElementById('project-title-display').textContent = novel?.title || 'Untitled Story';
    const dirtyEl = document.getElementById('dirty-indicator');
    dirtyEl.classList.toggle('hidden', !this.db.dirty);
  }

  bindEvents() {
    // Main Workspace Tabs
    document.querySelectorAll('#main-tabs .tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => this.switchTab(btn.dataset.tab));
    });

    // Blueprint Subtabs
    document.querySelectorAll('[data-bp-subtab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.bpSubtab = btn.dataset.bpSubtab;
        document.querySelectorAll('[data-bp-subtab]').forEach((b) =>
          b.classList.toggle('active', b.dataset.bpSubtab === this.bpSubtab)
        );
        document.getElementById('bp-subpanel-blocks').classList.toggle('active', this.bpSubtab === 'blocks');
        document.getElementById('bp-subpanel-timeline-slots').classList.toggle('active', this.bpSubtab === 'timeline-slots');
        this.renderBlueprint();
      });
    });

    // Diagram Mode Subtabs
    document.querySelectorAll('[data-diagram-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.diagramMode = btn.dataset.diagramMode;
        document.querySelectorAll('[data-diagram-mode]').forEach((b) =>
          b.classList.toggle('active', b.dataset.diagramMode === this.diagramMode)
        );
        document.getElementById('bp-visual-canvas').classList.toggle('active', this.diagramMode === 'visual');
        document.getElementById('bp-mermaid-pane').classList.toggle('active', this.diagramMode === 'mermaid');
      });
    });

    // Blueprint Action Buttons
    document.getElementById('btn-add-block').addEventListener('click', () => {
      const pk = this.db.createRecord('blocks');
      this.selectedBlockPK = pk;
      this.bpSubtab = 'blocks';
      this.syncBpSubtabUI();
      this.renderAll();
      this.setStatus(`Created logic block ${pk}.`);
    });

    document.getElementById('btn-quick-add-tm').addEventListener('click', () => {
      const pk = this.db.createRecord('timeline');
      this.selectedTmPK = pk;
      this.bpSubtab = 'timeline-slots';
      this.syncBpSubtabUI();
      this.renderAll();
      this.setStatus(`Created independent timeline slot ${pk}.`);
    });

    document.getElementById('btn-copy-mermaid').addEventListener('click', async () => {
      const code = generateMermaidFlowchart(this.db);
      try {
        await navigator.clipboard.writeText(code);
        this.setStatus('Mermaid flowchart copied to clipboard.');
      } catch {
        this.setStatus('Clipboard access blocked — switch to Mermaid Markdown view to copy manually.');
      }
    });

    document.getElementById('btn-export-blueprint-md').addEventListener('click', () => {
      const md = generateBlueprintMarkdown(this.db);
      this.downloadTextFile('Story_Blueprint.md', md, 'text/markdown');
      this.setStatus('Downloaded Story_Blueprint.md.');
    });

    // JSON File Toolbar
    document.getElementById('btn-new-json').addEventListener('click', () => {
      if (this.db.dirty && !confirm('Discard unsaved JSON changes and start a new project?')) return;
      this.db = new StoryDB();
      this.jsonFileHandle = null;
      this.selectedBlockPK = null;
      this.selectedTmPK = null;
      this.selectedTree = { table: 'novel', pk: 'NOV_01' };
      document.getElementById('file-handle-label').textContent = 'No JSON file bound';
      this.renderAll();
      this.setStatus('Initialized new story database.');
    });

    document.getElementById('btn-open-json').addEventListener('click', () => this.openJSONFile());
    document.getElementById('btn-save-json').addEventListener('click', () => this.saveJSONFile(false));
    document.getElementById('btn-save-as-json').addEventListener('click', () => this.saveJSONFile(true));
    document.getElementById('btn-export-bible').addEventListener('click', () => {
      const md = generateStoryBibleMarkdown(this.db);
      this.downloadTextFile('Story_Bible_Export.md', md, 'text/markdown');
      this.setStatus('Exported Story_Bible_Export.md.');
    });

    // Tree Add Record Dropdown
    document.getElementById('add-record-select').addEventListener('change', (e) => {
      const table = e.target.value;
      if (!table) return;
      const pk = this.db.createRecord(table);
      this.selectedTree = { table, pk };
      e.target.value = '';
      this.renderAll();
      this.setStatus(`Added ${pk} (${TABLE_CONFIG[table].label}).`);
    });

    // Report Quick-Add Buttons
    document.getElementById('btn-timeline-add').addEventListener('click', () => {
      const pk = this.db.createRecord('timeline');
      this.selectedTree = { table: 'timeline', pk };
      this.switchTab('tree');
      this.setStatus(`Created timeline slot ${pk}.`);
    });

    document.getElementById('btn-ledger-add').addEventListener('click', () => {
      const pk = this.db.createRecord('layers');
      this.selectedTree = { table: 'layers', pk };
      this.switchTab('tree');
      this.setStatus(`Created clue/layer ${pk}.`);
    });

    document.getElementById('btn-rule-add').addEventListener('click', () => {
      const pk = this.db.createRecord('rules');
      this.selectedTree = { table: 'rules', pk };
      this.switchTab('tree');
      this.setStatus(`Created rule ${pk}.`);
    });

    // Manuscript (.md) Controls
    document.getElementById('btn-open-md').addEventListener('click', () => this.openMarkdownFile());
    document.getElementById('btn-save-md').addEventListener('click', () => this.saveMarkdownFile(false));
    document.getElementById('btn-save-as-md').addEventListener('click', () => this.saveMarkdownFile(true));

    const msArea = document.getElementById('manuscript-textarea');
    msArea.addEventListener('input', () => {
      document.getElementById('manuscript-preview').innerHTML = renderManuscriptPreview(msArea.value, this.db);
    });

    document.querySelectorAll('.dir-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const snippet = btn.dataset.snippet || '';
        const start = msArea.selectionStart;
        const end = msArea.selectionEnd;
        msArea.value = msArea.value.slice(0, start) + snippet + msArea.value.slice(end);
        msArea.focus();
        msArea.selectionStart = msArea.selectionEnd = start + snippet.length;
        document.getElementById('manuscript-preview').innerHTML = renderManuscriptPreview(msArea.value, this.db);
      });
    });
  }

  syncBpSubtabUI() {
    document.querySelectorAll('[data-bp-subtab]').forEach((b) =>
      b.classList.toggle('active', b.dataset.bpSubtab === this.bpSubtab)
    );
    document.getElementById('bp-subpanel-blocks').classList.toggle('active', this.bpSubtab === 'blocks');
    document.getElementById('bp-subpanel-timeline-slots').classList.toggle('active', this.bpSubtab === 'timeline-slots');
  }

  switchTab(tabId) {
    this.activeTab = tabId;
    document.querySelectorAll('#main-tabs .tab-btn').forEach((btn) =>
      btn.classList.toggle('active', btn.dataset.tab === tabId)
    );
    document.querySelectorAll('.tab-panel').forEach((panel) =>
      panel.classList.toggle('active', panel.id === `tab-${tabId}`)
    );
    this.renderAll();
  }

  renderAll() {
    this.refreshHeaderBadges();
    this.renderBlueprint();
    this.renderTreeAndEditor();
    this.renderTimelineReport();
    this.renderLedgerReport();
    this.renderAuditReport();
    const msArea = document.getElementById('manuscript-textarea');
    document.getElementById('manuscript-preview').innerHTML = renderManuscriptPreview(msArea.value, this.db);
  }

  /* =========================================================
     FILE SYSTEM ACCESS API + FALLBACK DOWNLOADS
     ========================================================= */
  async openJSONFile() {
    try {
      if (window.showOpenFilePicker) {
        const [handle] = await window.showOpenFilePicker({
          types: [{ description: 'JSON Story State', accept: { 'application/json': ['.json'] } }]
        });
        const file = await handle.getFile();
        const text = await file.text();
        this.db.loadFromJSON(JSON.parse(text));
        this.jsonFileHandle = handle;
        document.getElementById('file-handle-label').textContent = file.name;
      } else {
        const text = await this.fallbackPickFile('.json');
        if (!text) return;
        this.db.loadFromJSON(JSON.parse(text.content));
        document.getElementById('file-handle-label').textContent = text.name;
      }

      const blocks = this.db.getSortedBlocks();
      this.selectedBlockPK = blocks[0]?.pk || null;
      const tms = this.db.getSortedTimeline();
      this.selectedTmPK = tms[0]?.pk || null;
      const novelPK = Object.keys(this.db.state.novel)[0] || 'NOV_01';
      this.selectedTree = { table: 'novel', pk: novelPK };

      this.renderAll();
      this.setStatus('Loaded JSON database successfully.');
    } catch (err) {
      if (err.name !== 'AbortError') {
        alert(`Failed to load JSON: ${err.message}`);
      }
    }
  }

  async saveJSONFile(forceSaveAs) {
    const content = this.db.exportJSONString();
    try {
      if (window.showSaveFilePicker) {
        if (!this.jsonFileHandle || forceSaveAs) {
          this.jsonFileHandle = await window.showSaveFilePicker({
            suggestedName: 'Signal_story_state.json',
            types: [{ description: 'JSON Story State', accept: { 'application/json': ['.json'] } }]
          });
        }
        const writable = await this.jsonFileHandle.createWritable();
        await writable.write(content);
        await writable.close();
        document.getElementById('file-handle-label').textContent = this.jsonFileHandle.name;
      } else {
        this.downloadTextFile('Signal_story_state.json', content, 'application/json');
      }
      this.db.dirty = false;
      this.refreshHeaderBadges();
      this.setStatus('Saved story_state.json.');
    } catch (err) {
      if (err.name !== 'AbortError') {
        alert(`Failed to save JSON: ${err.message}`);
      }
    }
  }

  async openMarkdownFile() {
    try {
      if (window.showOpenFilePicker) {
        const [handle] = await window.showOpenFilePicker({
          types: [{ description: 'Markdown / novelWriter', accept: { 'text/markdown': ['.md', '.nwd', '.txt'] } }]
        });
        const file = await handle.getFile();
        document.getElementById('manuscript-textarea').value = await file.text();
        this.mdFileHandle = handle;
        this.mdFileName = file.name;
      } else {
        const picked = await this.fallbackPickFile('.md,.nwd,.txt');
        if (!picked) return;
        document.getElementById('manuscript-textarea').value = picked.content;
        this.mdFileName = picked.name;
      }
      document.getElementById('md-file-label').textContent = this.mdFileName;
      document.getElementById('manuscript-preview').innerHTML = renderManuscriptPreview(
        document.getElementById('manuscript-textarea').value,
        this.db
      );
      this.setStatus(`Opened ${this.mdFileName}.`);
    } catch (err) {
      if (err.name !== 'AbortError') {
        alert(`Failed to open Markdown file: ${err.message}`);
      }
    }
  }

  async saveMarkdownFile(forceSaveAs) {
    const content = document.getElementById('manuscript-textarea').value;
    try {
      if (window.showSaveFilePicker) {
        if (!this.mdFileHandle || forceSaveAs) {
          this.mdFileHandle = await window.showSaveFilePicker({
            suggestedName: this.mdFileName || 'draft.md',
            types: [{ description: 'Markdown / novelWriter', accept: { 'text/markdown': ['.md', '.nwd'] } }]
          });
        }
        const writable = await this.mdFileHandle.createWritable();
        await writable.write(content);
        await writable.close();
        this.mdFileName = this.mdFileHandle.name;
        document.getElementById('md-file-label').textContent = this.mdFileName;
      } else {
        this.downloadTextFile(this.mdFileName || 'draft.md', content, 'text/markdown');
      }
      this.setStatus(`Saved ${this.mdFileName}.`);
    } catch (err) {
      if (err.name !== 'AbortError') {
        alert(`Failed to save Markdown file: ${err.message}`);
      }
    }
  }

  downloadTextFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  fallbackPickFile(accept) {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = accept;
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file) return resolve(null);
        resolve({ name: file.name, content: await file.text() });
      };
      input.click();
    });
  }

  /* =========================================================
     TAB 1: BLUEPRINT / FLOW RENDERING
     ========================================================= */
  renderBlueprint() {
    const blocks = this.db.getSortedBlocks();
    const timelines = this.db.getSortedTimeline();

    document.getElementById('bp-block-count').textContent = blocks.length;
    document.getElementById('bp-tm-count').textContent = timelines.length;

    if (!this.selectedBlockPK && blocks.length) this.selectedBlockPK = blocks[0].pk;
    if (!this.selectedTmPK && timelines.length) this.selectedTmPK = timelines[0].pk;

    // 1. Left Pane: Logic Block List
    const listEl = document.getElementById('bp-block-list');
    if (!blocks.length) {
      listEl.innerHTML = `<div class="helper-banner">No logic blocks yet. Click <strong>+ Add Block</strong> to diagram your first causal state block (Trigger → Friction → State Change).</div>`;
    } else {
      listEl.innerHTML = blocks
        .map((b) => {
          const sel = b.pk === this.selectedBlockPK ? 'selected' : '';
          const syncBadge = b.linked_pk
            ? `<span class="pk-badge green" title="Synced to Tree">${escapeHtml(b.linked_pk)}</span>`
            : `<span class="pk-badge amber">${escapeHtml(b.structural_type || 'Unassigned')}</span>`;
          const tmBadge = b.timeline_tag
            ? `<span class="pk-badge cyan">${escapeHtml(b.timeline_tag)}</span>`
            : '';
          return `
            <div class="bp-list-item ${sel}" data-select-block="${b.pk}">
              <div class="bp-item-top">
                <div>
                  <span class="pk-badge">${b.pk}</span>
                  <span class="bp-item-title">${escapeHtml(b.title || 'Untitled Block')}</span>
                </div>
                <div style="display:flex; gap:4px; align-items:center;">
                  ${tmBadge}
                  ${syncBadge}
                </div>
              </div>
              <div class="bp-item-sub">${escapeHtml(b.trigger_input || b.state_change || 'Click to define Trigger, Friction, and State Change...')}</div>
            </div>
          `;
        })
        .join('');

      listEl.querySelectorAll('[data-select-block]').forEach((el) => {
        el.addEventListener('click', () => {
          this.selectedBlockPK = el.dataset.selectBlock;
          this.renderBlueprint();
        });
      });
    }

    // 2. Left Pane: Active Block Editor
    this.renderBlueprintBlockEditor();

    // 3. Left Pane: Independent Timeline Slots List & Editor
    this.renderBlueprintTimelineManager(timelines);

    // 4. Right Pane: Visual Flowchart & Mermaid Code
    this.renderVisualFlowchart(blocks, timelines);
    document.getElementById('bp-mermaid-code').textContent = generateMermaidFlowchart(this.db);
  }

  renderBlueprintBlockEditor() {
    const container = document.getElementById('bp-block-editor');
    const blk = this.selectedBlockPK ? this.db.getRecord('blocks', this.selectedBlockPK) : null;

    if (!blk) {
      container.innerHTML = `<p style="color: var(--text-muted); margin: 0;">Select or create a Logic Block above to edit its control flow.</p>`;
      return;
    }

    const timelines = this.db.getSortedTimeline();
    const chars = Object.entries(this.db.state.characters || {});
    const targetTable = STRUCTURAL_TO_TABLE[blk.structural_type];

    // Build parent options based on structural_type
    const parentTableMap = {
      Act: 'novel',
      Chapter: 'acts',
      Scene: 'chapters',
      'Scene Sub': 'scenes',
      Beat: 'scenes'
    };
    const parentTable = parentTableMap[blk.structural_type] || '';
    const parentOptions = parentTable
      ? Object.keys(this.db.state[parentTable] || {})
          .map(
            (pPK) =>
              `<option value="${pPK}" ${blk.parent_target === pPK ? 'selected' : ''}>${escapeHtml(
                this.db.getRecordLabel(pPK)
              )}</option>`
          )
          .join('')
      : '';

    container.innerHTML = `
      <h3>
        <span>Editing <span class="pk-badge">${this.selectedBlockPK}</span></span>
        <div style="display:flex; gap:5px;">
          <button id="btn-blk-up" class="btn btn-sm" title="Move Block Earlier">↑</button>
          <button id="btn-blk-down" class="btn btn-sm" title="Move Block Later">↓</button>
          <button id="btn-blk-delete" class="btn btn-danger btn-sm">Delete</button>
        </div>
      </h3>
      <div class="form-grid">
        <div class="form-group full-width">
          <label>Block Title</label>
          <input type="text" id="blk-title" value="${escapeHtml(blk.title)}" />
        </div>

        <div class="form-group">
          <label>Timeline Anchor (Independent TM_)</label>
          <select id="blk-tm">
            <option value="">(None / Unanchored)</option>
            ${timelines
              .map(
                (tm) =>
                  `<option value="${tm.pk}" ${blk.timeline_tag === tm.pk ? 'selected' : ''}>${escapeHtml(
                    `${tm.pk}${tm.timeline_position ? ' [' + tm.timeline_position + ']' : ''}: ${tm.title}`
                  )}</option>`
              )
              .join('')}
          </select>
        </div>

        <div class="form-group">
          <label>Structural Identification</label>
          <select id="blk-type">
            ${['Unassigned', 'Act', 'Chapter', 'Scene', 'Scene Sub', 'Beat']
              .map(
                (opt) =>
                  `<option value="${opt}" ${blk.structural_type === opt ? 'selected' : ''}>${opt}</option>`
              )
              .join('')}
          </select>
        </div>

        ${
          targetTable
            ? `
          <div class="form-group">
            <label>Parent Container (${TABLE_CONFIG[parentTable]?.label || 'Parent'})</label>
            <select id="blk-parent">
              <option value="">(Auto-resolve from flow)</option>
              ${parentOptions}
            </select>
          </div>
          <div class="form-group" style="justify-content: flex-end;">
            <label>Tree Synchronization</label>
            <div style="display:flex; gap:6px;">
              <button id="btn-sync-block" class="btn btn-accent" style="flex:1;">
                ${blk.linked_pk ? `Update ${blk.linked_pk}` : `Promote to ${blk.structural_type}`}
              </button>
              ${
                blk.linked_pk
                  ? `<button id="btn-jump-tree" class="btn btn-secondary" title="Open in Tree & Editor">Open →</button>`
                  : ''
              }
            </div>
          </div>
        `
            : ''
        }

        <div class="form-group full-width">
          <label>1. Trigger (Input — What enters or sparks this block?)</label>
          <textarea id="blk-trigger">${escapeHtml(blk.trigger_input)}</textarea>
        </div>

        <div class="form-group full-width">
          <label>2. Friction / Constraint (Rule, cover limit, or adversary resistance)</label>
          <textarea id="blk-friction">${escapeHtml(blk.friction_constraint)}</textarea>
        </div>

        <div class="form-group full-width">
          <label>3. State Change (Output — What is permanently different afterward?)</label>
          <textarea id="blk-output">${escapeHtml(blk.state_change)}</textarea>
        </div>

        <div class="form-group full-width">
          <label>Characters Involved</label>
          <div class="checkbox-pill-grid">
            ${
              chars.length
                ? chars
                    .map(([cPK, cRec]) => {
                      const checked = (blk.character_tags || []).includes(cPK) ? 'checked' : '';
                      const label = cRec.primary_alias_operational_name || cRec.legal_name || cPK;
                      return `<label class="checkbox-pill"><input type="checkbox" data-blk-char="${cPK}" ${checked} /> ${escapeHtml(
                        `${cPK} (${label.split('(')[0].trim()})`
                      )}</label>`;
                    })
                    .join('')
                : '<span style="color:var(--text-dim); font-size:12px;">No characters added yet.</span>'
            }
          </div>
        </div>

        <div class="form-group full-width">
          <label>Author Notes (Meta)</label>
          <textarea id="blk-notes">${escapeHtml(blk.notes)}</textarea>
        </div>
      </div>
    `;

    const bindInput = (id, field) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('input', () => {
        this.db.updateRecord('blocks', this.selectedBlockPK, { [field]: el.value });
        this.refreshHeaderBadges();
        this.renderBlueprintVisualOnly();
      });
      el.addEventListener('change', () => {
        this.db.updateRecord('blocks', this.selectedBlockPK, { [field]: el.value });
        this.renderAll();
      });
    };

    bindInput('blk-title', 'title');
    bindInput('blk-tm', 'timeline_tag');
    bindInput('blk-type', 'structural_type');
    bindInput('blk-parent', 'parent_target');
    bindInput('blk-trigger', 'trigger_input');
    bindInput('blk-friction', 'friction_constraint');
    bindInput('blk-output', 'state_change');
    bindInput('blk-notes', 'notes');

    container.querySelectorAll('[data-blk-char]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const selected = Array.from(container.querySelectorAll('[data-blk-char]:checked')).map(
          (x) => x.dataset.blkChar
        );
        this.db.updateRecord('blocks', this.selectedBlockPK, { character_tags: selected });
        this.renderAll();
      });
    });

    document.getElementById('btn-blk-up')?.addEventListener('click', () => {
      if (this.db.moveBlock(this.selectedBlockPK, 'up')) this.renderAll();
    });
    document.getElementById('btn-blk-down')?.addEventListener('click', () => {
      if (this.db.moveBlock(this.selectedBlockPK, 'down')) this.renderAll();
    });
    document.getElementById('btn-blk-delete')?.addEventListener('click', () => {
      if (confirm(`Delete logic block ${this.selectedBlockPK}?`)) {
        this.db.deleteRecord('blocks', this.selectedBlockPK);
        this.selectedBlockPK = this.db.getSortedBlocks()[0]?.pk || null;
        this.renderAll();
      }
    });
    document.getElementById('btn-sync-block')?.addEventListener('click', () => {
      const res = this.db.promoteBlockToTree(this.selectedBlockPK);
      this.renderAll();
      this.setStatus(res.message);
    });
    document.getElementById('btn-jump-tree')?.addEventListener('click', () => {
      const found = this.db.findRecordByPK(blk.linked_pk);
      if (found) {
        this.selectedTree = { table: found.table, pk: found.pk };
        this.switchTab('tree');
      }
    });
  }

  renderBlueprintTimelineManager(timelines) {
    const listEl = document.getElementById('bp-tm-list');
    const editorEl = document.getElementById('bp-tm-editor');

    if (!timelines.length) {
      listEl.innerHTML = `<div style="color:var(--text-muted); font-size:12.5px;">No independent timeline slots yet. Click <strong>+ Timeline Slot</strong> above to add era or timestamp anchors.</div>`;
    } else {
      listEl.innerHTML = timelines
        .map((tm) => {
          const sel = tm.pk === this.selectedTmPK ? 'selected' : '';
          const refs = this.db.getTimelineReferences(tm.pk);
          return `
            <div class="bp-list-item ${sel}" data-select-tm="${tm.pk}">
              <div class="bp-item-top">
                <div>
                  <span class="pk-badge cyan">${tm.pk}</span>
                  <span class="bp-item-title">${escapeHtml(tm.title || 'Untitled Slot')}</span>
                </div>
                <span class="pk-badge">${escapeHtml(tm.timeline_position || `Order ${tm.sort_index}`)}</span>
              </div>
              <div class="bp-item-sub">${escapeHtml(tm.description_detail || 'No summary yet.')}</div>
              <div style="margin-top:4px; font-size:11px; color:var(--text-dim);">
                Linked References: ${refs.length ? refs.map((r) => r.pk).join(', ') : 'None yet'}
              </div>
            </div>
          `;
        })
        .join('');

      listEl.querySelectorAll('[data-select-tm]').forEach((el) => {
        el.addEventListener('click', () => {
          this.selectedTmPK = el.dataset.selectTm;
          this.renderBlueprint();
        });
      });
    }

    const activeTm = this.selectedTmPK ? this.db.getRecord('timeline', this.selectedTmPK) : null;
    if (!activeTm) {
      editorEl.innerHTML = `<p style="color:var(--text-muted); margin:0;">Select or add a Timeline Slot to edit.</p>`;
      return;
    }

    const refs = this.db.getTimelineReferences(this.selectedTmPK);

    editorEl.innerHTML = `
      <h3>
        <span>Editing <span class="pk-badge cyan">${this.selectedTmPK}</span></span>
        <button id="btn-tm-del" class="btn btn-danger btn-sm">Delete</button>
      </h3>
      <div class="form-grid">
        <div class="form-group">
          <label>Sort Order</label>
          <input type="number" id="bp-tm-sort" value="${Number(activeTm.sort_index) || 10}" />
        </div>
        <div class="form-group">
          <label>Date / Era / Timestamp Position</label>
          <input type="text" id="bp-tm-pos" placeholder="e.g., T-3 Years or Day 1 — 08:30" value="${escapeHtml(
            activeTm.timeline_position
          )}" />
        </div>
        <div class="form-group full-width">
          <label>Timeline Anchor Title</label>
          <input type="text" id="bp-tm-title" value="${escapeHtml(activeTm.title)}" />
        </div>
        <div class="form-group full-width">
          <label>In-World Event Summary (Description)</label>
          <textarea id="bp-tm-desc">${escapeHtml(activeTm.description_detail)}</textarea>
        </div>
        <div class="form-group full-width">
          <label>Author Notes</label>
          <textarea id="bp-tm-notes">${escapeHtml(activeTm.notes)}</textarea>
        </div>
        <div class="form-group full-width">
          <label>Referenced By (Auto-tracked across Blueprint &amp; Tree)</label>
          <div style="font-size:12px; color:var(--text-muted);">
            ${
              refs.length
                ? refs.map((r) => `<span class="pk-badge" style="margin-right:4px;">${r.pk}: ${escapeHtml(r.title)}</span>`).join('')
                : 'No blocks or scenes linked to this slot yet.'
            }
          </div>
        </div>
      </div>
    `;

    const bindTm = (id, field, isNum = false) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('change', () => {
        this.db.updateRecord('timeline', this.selectedTmPK, {
          [field]: isNum ? Number(el.value) : el.value
        });
        this.renderAll();
      });
    };
    bindTm('bp-tm-sort', 'sort_index', true);
    bindTm('bp-tm-pos', 'timeline_position');
    bindTm('bp-tm-title', 'title');
    bindTm('bp-tm-desc', 'description_detail');
    bindTm('bp-tm-notes', 'notes');

    document.getElementById('btn-tm-del')?.addEventListener('click', () => {
      if (confirm(`Delete timeline slot ${this.selectedTmPK}?`)) {
        this.db.deleteRecord('timeline', this.selectedTmPK);
        this.selectedTmPK = this.db.getSortedTimeline()[0]?.pk || null;
        this.renderAll();
      }
    });
  }

  renderBlueprintVisualOnly() {
    const blocks = this.db.getSortedBlocks();
    const timelines = this.db.getSortedTimeline();
    this.renderVisualFlowchart(blocks, timelines);
    document.getElementById('bp-mermaid-code').textContent = generateMermaidFlowchart(this.db);
  }

  renderVisualFlowchart(blocks, timelines) {
    const canvas = document.getElementById('bp-visual-canvas');
    const parts = [];

    if (timelines.length) {
      parts.push(`
        <div class="flow-tm-strip">
          <div class="flow-tm-strip-title">Independent Timeline Spine (${timelines.length} Slots)</div>
          <div class="flow-tm-chips">
            ${timelines
              .map(
                (tm) =>
                  `<span class="flow-tm-chip"><strong>${tm.pk}</strong>${
                    tm.timeline_position ? ' · ' + escapeHtml(tm.timeline_position) : ''
                  }: ${escapeHtml(tm.title)}</span>`
              )
              .join('')}
          </div>
        </div>
      `);
    }

    if (!blocks.length) {
      parts.push(`
        <div class="helper-banner" style="max-width:520px; text-align:center;">
          Your visual control-flow diagram will appear here as you add <strong>Logic Blocks</strong> on the left.
        </div>
      `);
      canvas.innerHTML = parts.join('');
      return;
    }

    blocks.forEach((b, index) => {
      const typeClass = `type-${(b.structural_type || 'Unassigned').replace(/\s+/g, '')}`;
      const selClass = b.pk === this.selectedBlockPK ? 'selected' : '';
      const tmBadge = b.timeline_tag
        ? `<span class="pk-badge cyan">${escapeHtml(this.db.getRecordLabel(b.timeline_tag))}</span>`
        : '';
      const syncBadge = b.linked_pk
        ? `<span class="pk-badge green">Synced → ${escapeHtml(b.linked_pk)}</span>`
        : `<span class="pk-badge amber">${escapeHtml(b.structural_type || 'Unassigned')}</span>`;

      parts.push(`
        <div class="flow-node ${typeClass} ${selClass}" data-flow-node="${b.pk}">
          <div class="flow-node-header">
            <div>
              <span class="pk-badge">${b.pk}</span>
              <span class="flow-node-title">${escapeHtml(b.title || 'Untitled Block')}</span>
            </div>
            <div style="display:flex; gap:5px; flex-wrap:wrap;">
              ${tmBadge}
              ${syncBadge}
            </div>
          </div>
          <div class="flow-grid">
            ${
              b.trigger_input
                ? `<div class="flow-cell"><span class="flow-cell-label lbl-input">Trigger / Input</span>${escapeHtml(
                    b.trigger_input
                  )}</div>`
                : ''
            }
            ${
              b.friction_constraint
                ? `<div class="flow-cell"><span class="flow-cell-label lbl-friction">Friction / Rule Constraint</span>${escapeHtml(
                    b.friction_constraint
                  )}</div>`
                : ''
            }
            ${
              b.state_change
                ? `<div class="flow-cell"><span class="flow-cell-label lbl-output">State Change / Output</span>${escapeHtml(
                    b.state_change
                  )}</div>`
                : ''
            }
          </div>
          <div class="flow-node-footer">
            <span>Cast: ${(b.character_tags || []).length ? b.character_tags.join(', ') : 'Unassigned'}</span>
            <span>Step ${index + 1} of ${blocks.length}</span>
          </div>
        </div>
      `);

      if (index < blocks.length - 1) {
        parts.push(`
          <div class="flow-connector">
            <div class="flow-connector-line"></div>
            <div class="flow-connector-arrow">▼</div>
          </div>
        `);
      }
    });

    canvas.innerHTML = parts.join('');
    canvas.querySelectorAll('[data-flow-node]').forEach((el) => {
      el.addEventListener('click', () => {
        this.selectedBlockPK = el.dataset.flowNode;
        this.bpSubtab = 'blocks';
        this.syncBpSubtabUI();
        this.renderBlueprint();
      });
    });
  }

  /* =========================================================
     TAB 2: TREE & EDITOR
     ========================================================= */
  renderTreeAndEditor() {
    const treeEl = document.getElementById('tree-container');
    const sections = [
      { table: 'novel', title: 'Novel Root' },
      { table: 'blocks', title: 'Blueprint Logic Blocks' },
      { table: 'rules', title: 'Story Rules & Laws' },
      { table: 'characters', title: 'Characters' },
      { table: 'timeline', title: 'Independent Timeline' },
      { table: 'acts', title: 'Acts' },
      { table: 'chapters', title: 'Chapters' },
      { table: 'scenes', title: 'Scenes' },
      { table: 'scene_subs', title: 'Scene Subs' },
      { table: 'beats', title: 'Beats' },
      { table: 'layers', title: 'Clues & Layers' }
    ];

    const html = [];
    for (const sec of sections) {
      const entries = Object.entries(this.db.state[sec.table] || {});
      html.push(`<div class="tree-group-header">${sec.title} (${entries.length})</div>`);
      for (const [pk, rec] of entries) {
        const isSelected = this.selectedTree.table === sec.table && this.selectedTree.pk === pk;
        const label =
          rec.title || rec.primary_alias_operational_name || rec.legal_name || '(Untitled)';
        html.push(`
          <div class="tree-node ${isSelected ? 'selected' : ''}" data-tree-table="${sec.table}" data-tree-pk="${pk}">
            <span class="pk-badge">${pk}</span>
            <span class="tree-node-label">${escapeHtml(label)}</span>
          </div>
        `);
      }
    }

    treeEl.innerHTML = html.join('');
    treeEl.querySelectorAll('[data-tree-pk]').forEach((el) => {
      el.addEventListener('click', () => {
        this.selectedTree = { table: el.dataset.treeTable, pk: el.dataset.treePk };
        this.renderTreeAndEditor();
      });
    });

    this.renderRecordForm();
    this.renderContextInspector();
  }

  renderRecordForm() {
    const container = document.getElementById('record-editor-container');
    const { table, pk } = this.selectedTree;
    const rec = this.db.getRecord(table, pk);

    if (!rec) {
      container.innerHTML = `<p style="color:var(--text-muted);">Select a record from the hierarchy tree on the left.</p>`;
      return;
    }

    const fields = this.getFieldsForTable(table);
    const formFieldsHtml = fields
      .map((f) => {
        const val = rec[f.key] ?? '';
        const spanClass = f.full ? 'full-width' : '';

        if (f.type === 'textarea') {
          return `
            <div class="form-group ${spanClass}">
              <label>${escapeHtml(f.label)}</label>
              <textarea class="${f.tall ? 'tall' : ''}" data-field="${f.key}">${escapeHtml(val)}</textarea>
            </div>
          `;
        }

        if (f.type === 'select') {
          const opts = f.options
            .map(
              (o) =>
                `<option value="${escapeHtml(o.value)}" ${val === o.value ? 'selected' : ''}>${escapeHtml(
                  o.label
                )}</option>`
            )
            .join('');
          return `
            <div class="form-group ${spanClass}">
              <label>${escapeHtml(f.label)}</label>
              <select data-field="${f.key}">${opts}</select>
            </div>
          `;
        }

        if (f.type === 'char_multi') {
          const chars = Object.entries(this.db.state.characters || {});
          const arr = Array.isArray(val) ? val : [];
          return `
            <div class="form-group ${spanClass}">
              <label>${escapeHtml(f.label)}</label>
              <div class="checkbox-pill-grid">
                ${
                  chars.length
                    ? chars
                        .map(([cPK, cRec]) => {
                          const checked = arr.includes(cPK) ? 'checked' : '';
                          const cName = cRec.primary_alias_operational_name || cRec.legal_name || cPK;
                          return `<label class="checkbox-pill"><input type="checkbox" data-multi-field="${f.key}" value="${cPK}" ${checked} /> ${escapeHtml(
                            `${cPK} (${cName.split('(')[0].trim()})`
                          )}</label>`;
                        })
                        .join('')
                    : '<span style="color:var(--text-dim); font-size:12px;">No characters available.</span>'
                }
              </div>
            </div>
          `;
        }

        return `
          <div class="form-group ${spanClass}">
            <label>${escapeHtml(f.label)}</label>
            <input type="${f.type || 'text'}" data-field="${f.key}" value="${escapeHtml(val)}" />
          </div>
        `;
      })
      .join('');

    container.innerHTML = `
      <div class="form-header">
        <div>
          <span class="pk-badge">${pk}</span>
          <strong style="margin-left:6px; font-size:16px;">${TABLE_CONFIG[table].label}</strong>
        </div>
        ${
          table !== 'novel'
            ? `<button id="btn-delete-record" class="btn btn-danger btn-sm">Delete ${pk}</button>`
            : ''
        }
      </div>
      <div class="form-grid">
        ${formFieldsHtml}
      </div>
    `;

    container.querySelectorAll('[data-field]').forEach((el) => {
      const eventName = el.tagName === 'SELECT' ? 'change' : 'input';
      el.addEventListener(eventName, () => {
        const key = el.dataset.field;
        const nextVal = el.type === 'number' ? Number(el.value) : el.value;
        this.db.updateRecord(table, pk, { [key]: nextVal });
        this.refreshHeaderBadges();
        if (key === 'title' || key === 'primary_alias_operational_name') {
          this.renderTreeAndEditor();
        }
      });
    });

    container.querySelectorAll('[data-multi-field]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const key = cb.dataset.multiField;
        const selected = Array.from(
          container.querySelectorAll(`[data-multi-field="${key}"]:checked`)
        ).map((x) => x.value);
        this.db.updateRecord(table, pk, { [key]: selected });
        this.refreshHeaderBadges();
      });
    });

    document.getElementById('btn-delete-record')?.addEventListener('click', () => {
      if (confirm(`Delete ${pk}?`)) {
        this.db.deleteRecord(table, pk);
        const novelPK = Object.keys(this.db.state.novel)[0] || 'NOV_01';
        this.selectedTree = { table: 'novel', pk: novelPK };
        this.renderAll();
      }
    });
  }

  getTargetOptions(tables) {
    const opts = [{ value: '', label: '(None / Independent)' }];
    for (const t of tables) {
      for (const pk of Object.keys(this.db.state[t] || {})) {
        opts.push({ value: pk, label: this.db.getRecordLabel(pk) });
      }
    }
    return opts;
  }

  getFieldsForTable(table) {
    switch (table) {
      case 'novel':
        return [
          { key: 'title', label: 'Novel Title', full: true },
          { key: 'description_detail', label: 'Novel Summary / North Star (In-World Premise)', type: 'textarea', tall: true, full: true },
          { key: 'notes', label: 'Author Notes (Meta)', type: 'textarea', full: true }
        ];
      case 'characters':
        return [
          { key: 'primary_alias_operational_name', label: 'Primary Alias / Operational Name', full: true },
          { key: 'legal_name', label: 'Legal Name', full: true },
          { key: 'callsigns_handles', label: 'Callsigns / Handles', full: true },
          { key: 'role_archetype', label: 'Role / Archetype', type: 'textarea', full: true },
          { key: 'public_occupation_cover_identity', label: 'Public Occupation / Cover Identity', type: 'textarea', full: true },
          { key: 'true_affiliation_faction', label: 'True Affiliation / Faction', type: 'textarea', full: true },
          { key: 'age_dob', label: 'Age / DOB' },
          { key: 'heritage_ethnicity', label: 'Heritage / Ethnicity' },
          { key: 'skin_tone', label: 'Skin Tone' },
          { key: 'hair', label: 'Hair' },
          { key: 'eyes', label: 'Eyes' },
          { key: 'build_height', label: 'Build & Height' },
          { key: 'education_credentials', label: 'Education & Credentials', type: 'textarea', full: true },
          { key: 'back_story', label: 'Back Story', type: 'textarea', tall: true, full: true },
          { key: 'default_facial_expression_demeanor', label: 'Default Facial Expression / Demeanor', type: 'textarea', full: true },
          { key: 'distinguishing_marks_scars_tells', label: 'Distinguishing Marks / Scars / Tells', type: 'textarea', full: true },
          { key: 'wardrobe_public_cover', label: 'Wardrobe — Public Cover', type: 'textarea', full: true },
          { key: 'wardrobe_operational_tactical', label: 'Wardrobe — Operational / Tactical', type: 'textarea', full: true },
          { key: 'notes', label: 'Author Notes (Meta)', type: 'textarea', full: true }
        ];
      case 'acts':
        return [
          { key: 'title', label: 'Act Title' },
          { key: 'target', label: 'Parent Novel', type: 'select', options: this.getTargetOptions(['novel']) },
          { key: 'description_detail', label: 'In-World Act Arc (Description)', type: 'textarea', tall: true, full: true },
          { key: 'notes', label: 'Author Notes', type: 'textarea', full: true }
        ];
      case 'chapters':
        return [
          { key: 'title', label: 'Chapter Title' },
          { key: 'target', label: 'Parent Act', type: 'select', options: this.getTargetOptions(['acts']) },
          { key: 'description_detail', label: 'In-World Chapter Summary', type: 'textarea', tall: true, full: true },
          { key: 'notes', label: 'Author Notes', type: 'textarea', full: true }
        ];
      case 'scenes':
        return [
          { key: 'title', label: 'Scene Title' },
          { key: 'target', label: 'Parent Chapter', type: 'select', options: this.getTargetOptions(['chapters']) },
          { key: 'scene_number', label: 'Scene Number', type: 'number' },
          { key: 'timeline_tag', label: 'Timeline Slot (TM_)', type: 'select', options: this.getTargetOptions(['timeline']) },
          { key: 'character_tags', label: 'Characters Present', type: 'char_multi', full: true },
          { key: 'description_detail', label: 'In-World Scene Action (Description)', type: 'textarea', tall: true, full: true },
          { key: 'notes', label: 'Author Notes', type: 'textarea', full: true }
        ];
      case 'scene_subs':
        return [
          { key: 'title', label: 'Scene Sub Title' },
          { key: 'target', label: 'Parent Scene', type: 'select', options: this.getTargetOptions(['scenes']) },
          { key: 'timeline_tag', label: 'Timeline Slot (TM_)', type: 'select', options: this.getTargetOptions(['timeline']), full: true },
          { key: 'description_detail', label: 'Description', type: 'textarea', full: true },
          { key: 'notes', label: 'Author Notes', type: 'textarea', full: true }
        ];
      case 'beats':
        return [
          { key: 'title', label: 'Beat Title' },
          { key: 'target', label: 'Parent Scene', type: 'select', options: this.getTargetOptions(['scenes', 'scene_subs']) },
          { key: 'sort_index', label: 'Beat Order', type: 'number' },
          { key: 'timeline_tag', label: 'Timeline Slot (TM_)', type: 'select', options: this.getTargetOptions(['timeline']) },
          { key: 'description_detail', label: 'Beat Action (Description)', type: 'textarea', full: true },
          { key: 'notes', label: 'Author Notes', type: 'textarea', full: true }
        ];
      case 'layers':
        return [
          { key: 'title', label: 'Clue / Layer Title' },
          { key: 'target', label: 'Parent Scene', type: 'select', options: this.getTargetOptions(['scenes']) },
          {
            key: 'layer_type',
            label: 'Layer Type',
            type: 'select',
            options: ['Crumb', 'Clue', 'Red Herring', 'Foreshadowing', 'Payoff'].map((v) => ({ value: v, label: v }))
          },
          { key: 'beat_tag', label: 'Linked Beat (Optional)', type: 'select', options: this.getTargetOptions(['beats']) },
          { key: 'sort_index', label: 'Sequence Order', type: 'number' },
          { key: 'timeline_tag', label: 'Timeline Slot (TM_)', type: 'select', options: this.getTargetOptions(['timeline']) },
          { key: 'character_tags_aware', label: 'Characters Aware of This Clue', type: 'char_multi', full: true },
          { key: 'description_detail', label: 'In-World Mechanic (Description)', type: 'textarea', full: true },
          { key: 'notes', label: 'Author Notes', type: 'textarea', full: true }
        ];
      case 'timeline':
        return [
          { key: 'title', label: 'Timeline Anchor Title' },
          { key: 'sort_index', label: 'Chronological Sort Index', type: 'number' },
          { key: 'timeline_position', label: 'Date / Era / Timestamp' },
          { key: 'target', label: 'Optional Scope Target (Leave Independent for Global)', type: 'select', options: this.getTargetOptions(['novel', 'acts', 'chapters', 'scenes']) },
          { key: 'description_detail', label: 'In-World Event Summary', type: 'textarea', tall: true, full: true },
          { key: 'notes', label: 'Author Notes', type: 'textarea', full: true }
        ];
      case 'rules':
        return [
          { key: 'title', label: 'Rule / Law Title' },
          { key: 'target', label: 'Scope Target', type: 'select', options: this.getTargetOptions(['novel', 'acts', 'chapters', 'scenes', 'characters']) },
          {
            key: 'category',
            label: 'Category',
            type: 'select',
            options: ['Structural', 'Character/Cover', 'Operational', 'World/Tech', 'Continuity'].map((v) => ({
              value: v,
              label: v
            }))
          },
          { key: 'description_detail', label: 'Rule Specification (In-World Law)', type: 'textarea', tall: true, full: true },
          { key: 'notes', label: 'Author Notes', type: 'textarea', full: true }
        ];
      case 'blocks':
        return [
          { key: 'title', label: 'Logic Block Title' },
          { key: 'sort_index', label: 'Flow Order', type: 'number' },
          { key: 'timeline_tag', label: 'Timeline Slot (TM_)', type: 'select', options: this.getTargetOptions(['timeline']) },
          {
            key: 'structural_type',
            label: 'Structural Type',
            type: 'select',
            options: ['Unassigned', 'Act', 'Chapter', 'Scene', 'Scene Sub', 'Beat'].map((v) => ({ value: v, label: v }))
          },
          { key: 'linked_pk', label: 'Linked Tree PK' },
          { key: 'character_tags', label: 'Characters Involved', type: 'char_multi', full: true },
          { key: 'trigger_input', label: 'Trigger (Input)', type: 'textarea', full: true },
          { key: 'friction_constraint', label: 'Friction / Constraint', type: 'textarea', full: true },
          { key: 'state_change', label: 'State Change (Output)', type: 'textarea', full: true },
          { key: 'notes', label: 'Author Notes', type: 'textarea', full: true }
        ];
      default:
        return [];
    }
  }

  renderContextInspector() {
    const el = document.getElementById('context-inspector');
    const { table, pk } = this.selectedTree;
    const ctx = this.db.getRelationalContext(table, pk);
    if (!ctx) {
      el.innerHTML = '';
      return;
    }

    const cards = [];

    if (ctx.timelineSlot) {
      cards.push(`
        <div class="ctx-card">
          <h4>Linked Timeline Anchor</h4>
          <div class="ctx-item">
            <span class="pk-badge cyan">${ctx.timelineSlot.pk}</span>
            <strong>${escapeHtml(ctx.timelineSlot.record.title)}</strong>
            <div style="color:var(--text-muted); margin-top:3px;">${escapeHtml(
              ctx.timelineSlot.record.timeline_position || ''
            )}</div>
          </div>
        </div>
      `);
    }

    if (table === 'timeline') {
      cards.push(`
        <div class="ctx-card">
          <h4>Events in This Time Slot (${ctx.timelineRefs.length})</h4>
          ${
            ctx.timelineRefs.length
              ? ctx.timelineRefs
                  .map(
                    (r) =>
                      `<div class="ctx-item"><span class="pk-badge">${r.pk}</span> ${escapeHtml(r.title)}</div>`
                  )
                  .join('')
              : '<div class="ctx-item" style="color:var(--text-dim);">No blocks or scenes linked yet.</div>'
          }
        </div>
      `);
    }

    cards.push(`
      <div class="ctx-card">
        <h4>Active Rules &amp; Laws (${ctx.activeRules.length})</h4>
        ${
          ctx.activeRules.length
            ? ctx.activeRules
                .map(
                  (r) => `
                  <div class="ctx-item">
                    <span class="pk-badge purple">${r.pk}</span> <strong>${escapeHtml(r.title)}</strong>
                    <div style="color:var(--text-muted); margin-top:3px;">${escapeHtml(r.description_detail)}</div>
                  </div>`
                )
                .join('')
            : '<div class="ctx-item" style="color:var(--text-dim);">No scoped rules defined.</div>'
        }
      </div>
    `);

    cards.push(`
      <div class="ctx-card">
        <h4>Child &amp; Incoming Links (${ctx.incomingChildren.length})</h4>
        ${
          ctx.incomingChildren.length
            ? ctx.incomingChildren
                .map(
                  (c) =>
                    `<div class="ctx-item"><span class="pk-badge green">${c.pk}</span> ${escapeHtml(c.title)}</div>`
                )
                .join('')
            : '<div class="ctx-item" style="color:var(--text-dim);">No child records attached.</div>'
        }
      </div>
    `);

    el.innerHTML = cards.join('');
  }

  /* =========================================================
     TAB 3, 4, 5: REPORTS
     ========================================================= */
  renderTimelineReport() {
    const container = document.getElementById('timeline-report-container');
    const timelines = this.db.getSortedTimeline();

    if (!timelines.length) {
      container.innerHTML = `<div class="helper-banner">No Timeline Slots (<code>TM_</code>) created yet. Add independent timeline anchors here or inside the <strong>Blueprint / Flow</strong> tab.</div>`;
      return;
    }

    const rows = timelines
      .map((tm) => {
        const refs = this.db.getTimelineReferences(tm.pk);
        return `
          <tr>
            <td><span class="pk-badge cyan">${tm.pk}</span></td>
            <td>${escapeHtml(tm.timeline_position || `Sort #${tm.sort_index}`)}</td>
            <td><strong>${escapeHtml(tm.title)}</strong><div style="color:var(--text-muted); margin-top:4px;">${escapeHtml(
          tm.description_detail || ''
        )}</div></td>
            <td>${
              refs.length
                ? refs.map((r) => `<span class="pk-badge" style="margin:2px;">${r.pk}: ${escapeHtml(r.title)}</span>`).join('')
                : '<span style="color:var(--text-dim);">Unlinked</span>'
            }</td>
            <td style="color:var(--text-muted);">${escapeHtml(tm.notes || '')}</td>
          </tr>
        `;
      })
      .join('');

    container.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>PK</th>
            <th>Position / Era</th>
            <th>Event &amp; Canon Summary</th>
            <th>Referenced Instances (Blocks / Scenes / Beats)</th>
            <th>Author Notes</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    `;
  }

  renderLedgerReport() {
    const container = document.getElementById('ledger-report-container');
    const layers = Object.entries(this.db.state.layers || {});

    if (!layers.length) {
      container.innerHTML = `<div class="helper-banner">No Clues or Layers (<code>LYR_</code>) recorded yet.</div>`;
      return;
    }

    const rows = layers
      .map(([pk, lyr]) => {
        const aware = (lyr.character_tags_aware || [])
          .map((c) => `<span class="pk-badge green">${escapeHtml(c)}</span>`)
          .join(' ');
        return `
          <tr>
            <td><span class="pk-badge">${pk}</span></td>
            <td><span class="pk-badge amber">${escapeHtml(lyr.layer_type || 'Clue')}</span></td>
            <td><strong>${escapeHtml(lyr.title)}</strong><div style="color:var(--text-muted); margin-top:4px;">${escapeHtml(
          lyr.description_detail || ''
        )}</div></td>
            <td>${escapeHtml(lyr.target || '')} ${lyr.beat_tag ? `(${escapeHtml(lyr.beat_tag)})` : ''}</td>
            <td>${aware || '<span style="color:var(--text-dim);">None</span>'}</td>
          </tr>
        `;
      })
      .join('');

    container.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>PK</th>
            <th>Type</th>
            <th>Clue / Layer &amp; Mechanic</th>
            <th>Scene / Beat</th>
            <th>Aware Characters</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    `;
  }

  renderAuditReport() {
    const container = document.getElementById('audit-report-container');
    const issues = this.db.auditIntegrity();
    const rules = Object.entries(this.db.state.rules || {});

    const banner = issues.length
      ? issues
          .map(
            (i) =>
              `<div class="audit-warn"><strong>[${i.severity.toUpperCase()}] ${escapeHtml(i.pk)}:</strong> ${escapeHtml(
                i.message
              )}</div>`
          )
          .join('')
      : `<div class="audit-ok"><strong>Relational Integrity Passed:</strong> Zero broken foreign keys or orphaned references detected.</div>`;

    const rulesTable = rules.length
      ? `
        <table class="data-table">
          <thead>
            <tr>
              <th>PK</th>
              <th>Category</th>
              <th>Rule / Law Specification</th>
              <th>Scope Target</th>
              <th>Notes</th>
            </tr>
          </thead>
          <tbody>
            ${rules
              .map(
                ([pk, r]) => `
                <tr>
                  <td><span class="pk-badge purple">${pk}</span></td>
                  <td>${escapeHtml(r.category || 'General')}</td>
                  <td><strong>${escapeHtml(r.title)}</strong><div style="color:var(--text-muted); margin-top:4px;">${escapeHtml(
                  r.description_detail || ''
                )}</div></td>
                  <td><span class="pk-badge">${escapeHtml(r.target || 'Global')}</span></td>
                  <td style="color:var(--text-muted);">${escapeHtml(r.notes || '')}</td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>
      `
      : `<div class="helper-banner">No Story Rules (<code>RL_</code>) defined yet.</div>`;

    container.innerHTML = `${banner}<h3 style="margin:18px 0 10px 0;">Active Rules &amp; Constraints</h3>${rulesTable}`;
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.storyUI = new StoryUI();
});
