import { StoryDB, SIGNAL_TO_SOURCE_CONFIG, TABLE_CONFIG } from './db.js';
import {
  renderSceneCardMarkdown,
  renderFirstDraftMarkdown,
  compileSceneAIPacket,
  renderTimelineSpineMarkdown,
  renderEvidenceMatrixMarkdown
} from './markdown.js';

function esc(val) {
  return String(val ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function linesToArray(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function arrayToLines(arr) {
  return Array.isArray(arr) ? arr.join('\n') : '';
}

function downloadTextFile(filename, content, mimeType = 'text/markdown;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

class StoryEngineApp {
  constructor() {
    this.db = new StoryDB();
    this.activeTab = 'blueprint';
    this.activeBpSubtab = 'blocks';
    this.activeDiagramMode = 'visual';

    this.selectedBlockPK = '';
    this.selectedTmPK = '';
    this.selectedTreeTable = 'scenes';
    this.selectedTreePK = '';

    this.jsonFileHandle = null;
    this.mdFileHandle = null;
    this.mdFileName = 'unsaved_draft.md';
    this.aiPacketPreview = '';
    this.aiPacketScenePK = '';

    this._init();
  }

  _init() {
    this._bindGlobalEvents();
    this.renderAll();
  }

  setStatus(msg, handleLabel = null) {
    const statusEl = document.getElementById('status-message');
    if (statusEl) statusEl.textContent = msg;
    if (handleLabel !== null) {
      const lbl = document.getElementById('file-handle-label');
      if (lbl) lbl.textContent = handleLabel;
    }
  }

  _updateHeaderState() {
    const novel = Object.values(this.db.state.novel || {})[0];
    const titleEl = document.getElementById('project-title-display');
    if (titleEl) {
      titleEl.textContent = novel?.title || 'Untitled Story';
    }
    const dirtyEl = document.getElementById('dirty-indicator');
    if (dirtyEl) {
      dirtyEl.classList.toggle('hidden', !this.db.dirty);
    }
  }

  _switchTab(tabName) {
    this.activeTab = tabName;
    document.querySelectorAll('#main-tabs .tab-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
    document.querySelectorAll('#workspace .tab-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `tab-${tabName}`);
    });
    this.renderActiveTab();
  }

  _bindGlobalEvents() {
    // Main tabs
    document.querySelectorAll('#main-tabs .tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.tab) this._switchTab(btn.dataset.tab);
      });
    });

    // JSON & Bible export actions
    document.getElementById('btn-new-json')?.addEventListener('click', () => {
      this.db = new StoryDB();
      this.jsonFileHandle = null;
      this.selectedBlockPK = '';
      this.selectedTmPK = '';
      this.selectedTreePK = '';
      this.setStatus('Created fresh Signal-to-Source v2.1 database.', 'No JSON file bound');
      this.renderAll();
    });

    document.getElementById('btn-open-json')?.addEventListener('click', () => this._openJSON());
    document.getElementById('btn-save-json')?.addEventListener('click', () => this._saveJSON(false));
    document.getElementById('btn-save-as-json')?.addEventListener('click', () => this._saveJSON(true));
    document.getElementById('btn-export-bible')?.addEventListener('click', () => this._exportStoryBibleMarkdown());

    // Blueprint subtabs & actions
    document.querySelectorAll('[data-bp-subtab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeBpSubtab = btn.dataset.bpSubtab;
        document.querySelectorAll('[data-bp-subtab]').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        document.getElementById('bp-subpanel-blocks')?.classList.toggle('active', this.activeBpSubtab === 'blocks');
        document.getElementById('bp-subpanel-timeline-slots')?.classList.toggle('active', this.activeBpSubtab === 'timeline-slots');
      });
    });

    document.querySelectorAll('[data-diagram-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeDiagramMode = btn.dataset.diagramMode;
        document.querySelectorAll('[data-diagram-mode]').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        const isVisual = this.activeDiagramMode === 'visual';
        document.getElementById('bp-visual-canvas')?.classList.toggle('active', isVisual);
        document.getElementById('bp-mermaid-pane')?.classList.toggle('active', !isVisual);
      });
    });

    document.getElementById('btn-add-block')?.addEventListener('click', () => {
      const pk = this.db.createRecord('blocks');
      this.selectedBlockPK = pk;
      this.setStatus(`Added Logic Block ${pk}.`);
      this.renderBlueprint();
    });

    document.getElementById('btn-quick-add-tm')?.addEventListener('click', () => {
      const pk = this.db.createRecord('timeline');
      this.selectedTmPK = pk;
      this.setStatus(`Added Timeline Slot ${pk}.`);
      this.renderBlueprint();
    });

    document.getElementById('btn-copy-mermaid')?.addEventListener('click', async () => {
      const code = this._buildMermaidDiagram();
      await this._copyToClipboard(code, 'Copied Mermaid diagram to clipboard.');
    });

    document.getElementById('btn-export-blueprint-md')?.addEventListener('click', () => {
      const md = [
        renderTimelineSpineMarkdown(this.db),
        '',
        '```mermaid',
        this._buildMermaidDiagram(),
        '```'
      ].join('\n');
      downloadTextFile('00-overarching-timeline.md', md);
      this.setStatus('Downloaded 00-overarching-timeline.md.');
    });

    // Tree add record dropdown
    document.getElementById('add-record-select')?.addEventListener('change', (e) => {
      const table = e.target.value;
      e.target.value = '';
      if (!table) return;
      const pk = this.db.createRecord(table);
      this.selectedTreeTable = table;
      this.selectedTreePK = pk;
      this.setStatus(`Created ${pk} (${TABLE_CONFIG[table]?.label || table}).`);
      this.renderTreeAndEditor();
    });

    // Quick-add buttons on Timeline, Ledger, Rules tabs
    document.getElementById('btn-timeline-add')?.addEventListener('click', () => {
      const pk = this.db.createRecord('timeline');
      this.selectedTmPK = pk;
      this.setStatus(`Added Timeline Slot ${pk}.`);
      this.renderTimelineTab();
    });

    document.getElementById('btn-ledger-add')?.addEventListener('click', () => {
      const pk = this.db.createRecord('layers');
      this.selectedTreeTable = 'layers';
      this.selectedTreePK = pk;
      this.setStatus(`Added Clue / Layer ${pk}.`);
      this.renderLedgerTab();
    });

    document.getElementById('btn-rule-add')?.addEventListener('click', () => {
      const pk = this.db.createRecord('rules');
      this.selectedTreeTable = 'rules';
      this.selectedTreePK = pk;
      this.setStatus(`Added Rule ${pk}.`);
      this.renderAuditTab();
    });

    // Manuscript tab controls
    document.getElementById('btn-open-md')?.addEventListener('click', () => this._openMarkdownFile());
    document.getElementById('btn-save-md')?.addEventListener('click', () => this._saveMarkdownFile(false));
    document.getElementById('btn-save-as-md')?.addEventListener('click', () => this._saveMarkdownFile(true));

    document.getElementById('manuscript-textarea')?.addEventListener('input', () => {
      this.renderManuscriptPreview();
    });

    document.querySelectorAll('.directive-bar .dir-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const snippet = btn.dataset.snippet;
        if (snippet) this._insertAtCursor(document.getElementById('manuscript-textarea'), snippet);
      });
    });
  }

  async _copyToClipboard(text, successMsg) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        this.setStatus(successMsg);
        return;
      }
    } catch {
      // Fallback below
    }
    this.setStatus('Clipboard write not available in this browser context.');
  }

  async _openJSON() {
    try {
      if (window.showOpenFilePicker) {
        const [handle] = await window.showOpenFilePicker({
          types: [{ description: 'Story Engine JSON', accept: { 'application/json': ['.json'] } }]
        });
        const file = await handle.getFile();
        const text = await file.text();
        this.db.loadFromJSON(JSON.parse(text));
        this.jsonFileHandle = handle;
        this.setStatus(`Loaded ${file.name} (schema v${this.db.state.schema_version}).`, file.name);
        this.renderAll();
        return;
      }

      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json,application/json';
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file) return;
        const text = await file.text();
        this.db.loadFromJSON(JSON.parse(text));
        this.jsonFileHandle = null;
        this.setStatus(`Loaded ${file.name} (schema v${this.db.state.schema_version}).`, file.name);
        this.renderAll();
      };
      input.click();
    } catch (err) {
      if (err?.name !== 'AbortError') {
        this.setStatus(`JSON load error: ${err.message}`);
      }
    }
  }

  async _saveJSON(forcePicker = false) {
    const jsonStr = this.db.exportJSONString();
    try {
      if (window.showSaveFilePicker) {
        let handle = forcePicker ? null : this.jsonFileHandle;
        if (!handle) {
          handle = await window.showSaveFilePicker({
            suggestedName: 'Signal_story_state.json',
            types: [{ description: 'Story Engine JSON', accept: { 'application/json': ['.json'] } }]
          });
          this.jsonFileHandle = handle;
        }
        const writable = await handle.createWritable();
        await writable.write(jsonStr);
        await writable.close();
        this.db.dirty = false;
        this._updateHeaderState();
        this.setStatus(`Saved ${handle.name}.`, handle.name);
        return;
      }

      downloadTextFile('Signal_story_state.json', jsonStr, 'application/json;charset=utf-8');
      this.db.dirty = false;
      this._updateHeaderState();
      this.setStatus('Downloaded Signal_story_state.json.');
    } catch (err) {
      if (err?.name !== 'AbortError') {
        this.setStatus(`JSON save error: ${err.message}`);
      }
    }
  }

  _exportStoryBibleMarkdown() {
    const sections = [renderTimelineSpineMarkdown(this.db), '', renderEvidenceMatrixMarkdown(this.db)];
    for (const scPK of Object.keys(this.db.state.scenes || {})) {
      sections.push('', renderSceneCardMarkdown(this.db, scPK));
    }
    downloadTextFile('story-bible-signal-to-source.md', sections.join('\n'));
    this.setStatus('Exported Story Bible Markdown (.md).');
  }

  async _openMarkdownFile() {
    try {
      if (window.showOpenFilePicker) {
        const [handle] = await window.showOpenFilePicker({
          types: [{ description: 'Markdown', accept: { 'text/markdown': ['.md'] } }]
        });
        const file = await handle.getFile();
        const text = await file.text();
        this.mdFileHandle = handle;
        this.mdFileName = file.name;
        const ta = document.getElementById('manuscript-textarea');
        if (ta) ta.value = text;
        const lbl = document.getElementById('md-file-label');
        if (lbl) lbl.textContent = file.name;
        this.renderManuscriptPreview();
        this.setStatus(`Opened ${file.name}.`);
        return;
      }

      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.md,text/markdown,text/plain';
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file) return;
        const text = await file.text();
        this.mdFileHandle = null;
        this.mdFileName = file.name;
        const ta = document.getElementById('manuscript-textarea');
        if (ta) ta.value = text;
        const lbl = document.getElementById('md-file-label');
        if (lbl) lbl.textContent = file.name;
        this.renderManuscriptPreview();
        this.setStatus(`Opened ${file.name}.`);
      };
      input.click();
    } catch (err) {
      if (err?.name !== 'AbortError') {
        this.setStatus(`Markdown open error: ${err.message}`);
      }
    }
  }

  async _saveMarkdownFile(forcePicker = false) {
    const ta = document.getElementById('manuscript-textarea');
    const content = ta?.value || '';
    try {
      if (window.showSaveFilePicker) {
        let handle = forcePicker ? null : this.mdFileHandle;
        if (!handle) {
          handle = await window.showSaveFilePicker({
            suggestedName: this.mdFileName || 'manuscript_draft.md',
            types: [{ description: 'Markdown', accept: { 'text/markdown': ['.md'] } }]
          });
          this.mdFileHandle = handle;
          this.mdFileName = handle.name;
        }
        const writable = await handle.createWritable();
        await writable.write(content);
        await writable.close();
        const lbl = document.getElementById('md-file-label');
        if (lbl) lbl.textContent = handle.name;
        this.setStatus(`Saved ${handle.name}.`);
        return;
      }

      downloadTextFile(this.mdFileName || 'manuscript_draft.md', content);
      this.setStatus(`Downloaded ${this.mdFileName || 'manuscript_draft.md'}.`);
    } catch (err) {
      if (err?.name !== 'AbortError') {
        this.setStatus(`Markdown save error: ${err.message}`);
      }
    }
  }

  _insertAtCursor(textarea, text) {
    if (!textarea) return;
    const start = textarea.selectionStart ?? textarea.value.length;
    const end = textarea.selectionEnd ?? textarea.value.length;
    textarea.value = textarea.value.slice(0, start) + text + textarea.value.slice(end);
    textarea.focus();
    const nextPos = start + text.length;
    textarea.setSelectionRange(nextPos, nextPos);
    this.renderManuscriptPreview();
  }

  renderAll() {
    this._updateHeaderState();
    this.renderBlueprint();
    this.renderTreeAndEditor();
    this.renderTimelineTab();
    this.renderLedgerTab();
    this.renderAuditTab();
    this.renderManuscriptPreview();
  }

  renderActiveTab() {
    this._updateHeaderState();
    switch (this.activeTab) {
      case 'blueprint':
        this.renderBlueprint();
        break;
      case 'tree':
        this.renderTreeAndEditor();
        break;
      case 'timeline':
        this.renderTimelineTab();
        break;
      case 'ledger':
        this.renderLedgerTab();
        break;
      case 'audit':
        this.renderAuditTab();
        break;
      case 'manuscript':
        this.renderManuscriptPreview();
        break;
    }
  }

  _buildMermaidDiagram() {
    const blocks = this.db.getSortedBlocks();
    if (!blocks.length) {
      return 'flowchart TD\n  Start["No Logic Blocks yet — click + Add Block"]';
    }
    const lines = ['flowchart TD'];
    blocks.forEach((b, idx) => {
      const safeTitle = String(b.title || b.pk).replaceAll('"', "'");
      const meta = [b.stage, b.structural_type !== 'Unassigned' ? b.structural_type : '']
        .filter(Boolean)
        .join(' · ');
      const label = meta ? `${b.pk}: ${safeTitle}<br/><small>${meta}</small>` : `${b.pk}: ${safeTitle}`;
      lines.push(`  ${b.pk}["${label}"]`);
      if (idx > 0) {
        lines.push(`  ${blocks[idx - 1].pk} --> ${b.pk}`);
      }
    });
    return lines.join('\n');
  }

  renderBlueprint() {
    const blocks = this.db.getSortedBlocks();
    const tmSlots = this.db.getSortedTimeline();

    const blkCountEl = document.getElementById('bp-block-count');
    if (blkCountEl) blkCountEl.textContent = String(blocks.length);
    const tmCountEl = document.getElementById('bp-tm-count');
    if (tmCountEl) tmCountEl.textContent = String(tmSlots.length);

    if (!this.selectedBlockPK || !this.db.getRecord('blocks', this.selectedBlockPK)) {
      this.selectedBlockPK = blocks[0]?.pk || '';
    }
    if (!this.selectedTmPK || !this.db.getRecord('timeline', this.selectedTmPK)) {
      this.selectedTmPK = tmSlots[0]?.pk || '';
    }

    const listEl = document.getElementById('bp-block-list');
    if (listEl) {
      listEl.innerHTML = blocks.length
        ? blocks
            .map(
              (b) => `
              <div class="bp-item ${b.pk === this.selectedBlockPK ? 'active' : ''}" data-bp-pk="${esc(b.pk)}">
                <strong>${esc(b.pk)}: ${esc(b.title || '(Untitled)')}</strong>
                <div><small>${esc(b.stage || '')} · ${esc(b.structural_type || 'Unassigned')}${b.linked_pk ? ` → ${esc(b.linked_pk)}` : ''}</small></div>
              </div>`
            )
            .join('')
        : '<p class="muted">No Logic Blocks yet.</p>';

      listEl.querySelectorAll('[data-bp-pk]').forEach((el) => {
        el.addEventListener('click', () => {
          this.selectedBlockPK = el.dataset.bpPk;
          this.renderBlueprint();
        });
      });
    }

    const editorEl = document.getElementById('bp-block-editor');
    if (editorEl) {
      const blk = this.selectedBlockPK ? this.db.getRecord('blocks', this.selectedBlockPK) : null;
      if (!blk) {
        editorEl.innerHTML = '<p class="muted">Select or add a Logic Block to edit.</p>';
      } else {
        const stages = Object.keys(SIGNAL_TO_SOURCE_CONFIG.stageRules);
        const checkpoints = SIGNAL_TO_SOURCE_CONFIG.climbCheckpoints;
        const structTypes = ['Unassigned', 'Act', 'Chapter', 'Scene', 'Scene Sub', 'Beat'];
        editorEl.innerHTML = `
          <h4>Block Editor (${esc(this.selectedBlockPK)})</h4>
          <label>Title <input type="text" data-b-field="title" value="${esc(blk.title)}" /></label>
          <label>Stage
            <select data-b-field="stage">
              ${stages.map((s) => `<option value="${esc(s)}" ${blk.stage === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}
            </select>
          </label>
          <label>Climb Checkpoint
            <select data-b-field="climb_checkpoint">
              ${checkpoints.map((c) => `<option value="${esc(c)}" ${blk.climb_checkpoint === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
            </select>
          </label>
          <label>Structural Type
            <select data-b-field="structural_type">
              ${structTypes.map((t) => `<option value="${esc(t)}" ${blk.structural_type === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}
            </select>
          </label>
          <label>Trigger (Input) <input type="text" data-b-field="trigger_input" value="${esc(blk.trigger_input)}" /></label>
          <label>Friction / Constraint <input type="text" data-b-field="friction_constraint" value="${esc(blk.friction_constraint)}" /></label>
          <label>State Change (Output) <input type="text" data-b-field="state_change" value="${esc(blk.state_change)}" /></label>
          <div class="btn-row">
            <button type="button" class="btn btn-primary btn-sm" id="btn-save-block">Save Block</button>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-promote-block">Sync to Tree</button>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-move-block-up">↑</button>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-move-block-down">↓</button>
          </div>
        `;

        document.getElementById('btn-save-block')?.addEventListener('click', () => {
          const patch = {};
          editorEl.querySelectorAll('[data-b-field]').forEach((inp) => {
            patch[inp.dataset.bField] = inp.value;
          });
          this.db.updateRecord('blocks', this.selectedBlockPK, patch);
          this.setStatus(`Saved ${this.selectedBlockPK}.`);
          this.renderBlueprint();
        });

        document.getElementById('btn-promote-block')?.addEventListener('click', () => {
          const res = this.db.promoteBlockToTree(this.selectedBlockPK);
          this.setStatus(res.message);
          this.renderAll();
        });

        document.getElementById('btn-move-block-up')?.addEventListener('click', () => {
          this.db.moveBlock(this.selectedBlockPK, 'up');
          this.renderBlueprint();
        });

        document.getElementById('btn-move-block-down')?.addEventListener('click', () => {
          this.db.moveBlock(this.selectedBlockPK, 'down');
          this.renderBlueprint();
        });
      }
    }

    // Timeline slots subpanel
    const tmListEl = document.getElementById('bp-tm-list');
    if (tmListEl) {
      tmListEl.innerHTML = tmSlots.length
        ? tmSlots
            .map(
              (tm) => `
              <div class="bp-item ${tm.pk === this.selectedTmPK ? 'active' : ''}" data-tm-pk="${esc(tm.pk)}">
                <strong>${esc(tm.pk)}: ${esc(tm.title || '(Untitled)')}</strong>
                <div><small>${esc(tm.climb_checkpoint || '')} · ${esc(tm.story_clock || tm.timeline_position || '')}</small></div>
              </div>`
            )
            .join('')
        : '<p class="muted">No Timeline Slots yet.</p>';

      tmListEl.querySelectorAll('[data-tm-pk]').forEach((el) => {
        el.addEventListener('click', () => {
          this.selectedTmPK = el.dataset.tmPk;
          this.renderBlueprint();
        });
      });
    }

    const tmEditorEl = document.getElementById('bp-tm-editor');
    if (tmEditorEl) {
      const tm = this.selectedTmPK ? this.db.getRecord('timeline', this.selectedTmPK) : null;
      if (!tm) {
        tmEditorEl.innerHTML = '<p class="muted">Select or add a Timeline Slot.</p>';
      } else {
        tmEditorEl.innerHTML = `
          <h4>Timeline Slot (${esc(this.selectedTmPK)})</h4>
          <label>Title <input type="text" data-tm-field="title" value="${esc(tm.title)}" /></label>
          <label>Climb Checkpoint <input type="text" data-tm-field="climb_checkpoint" value="${esc(tm.climb_checkpoint)}" /></label>
          <label>Story Clock <input type="text" data-tm-field="story_clock" value="${esc(tm.story_clock)}" /></label>
          <label>Elapsed Window <input type="text" data-tm-field="elapsed_window" value="${esc(tm.elapsed_window)}" /></label>
          <label>Protagonist Track <input type="text" data-tm-field="protagonist_track" value="${esc(tm.protagonist_track)}" /></label>
          <label>Antagonist Track <input type="text" data-tm-field="antagonist_track" value="${esc(tm.antagonist_track)}" /></label>
          <button type="button" class="btn btn-primary btn-sm" id="btn-save-tm">Save Slot</button>
        `;
        document.getElementById('btn-save-tm')?.addEventListener('click', () => {
          const patch = {};
          tmEditorEl.querySelectorAll('[data-tm-field]').forEach((inp) => {
            patch[inp.dataset.tmField] = inp.value;
          });
          this.db.updateRecord('timeline', this.selectedTmPK, patch);
          this.setStatus(`Saved ${this.selectedTmPK}.`);
          this.renderBlueprint();
          this.renderTimelineTab();
        });
      }
    }

    const mermaidCodeEl = document.getElementById('bp-mermaid-code');
    const visualCanvasEl = document.getElementById('bp-visual-canvas');
    const mermaidText = this._buildMermaidDiagram();
    if (mermaidCodeEl) mermaidCodeEl.textContent = mermaidText;
    if (visualCanvasEl) {
      visualCanvasEl.innerHTML = blocks.length
        ? `<div class="flow-chain">${blocks
            .map(
              (b, i) => `
              <div class="flow-node">
                <div class="flow-pk">${esc(b.pk)} · ${esc(b.stage || '')}</div>
                <div class="flow-title">${esc(b.title || '(Untitled)')}</div>
                <div class="flow-meta">${esc(b.structural_type || 'Unassigned')}${b.linked_pk ? ` → ${esc(b.linked_pk)}` : ''}</div>
              </div>${i < blocks.length - 1 ? '<div class="flow-arrow">↓</div>' : ''}`
            )
            .join('')}</div>`
        : '<p class="muted">Add Logic Blocks on the left to build the control flow.</p>';
    }
  }

  renderTreeAndEditor() {
    const treeContainer = document.getElementById('tree-container');
    const editorContainer = document.getElementById('record-editor-container');
    const contextInspector = document.getElementById('context-inspector');

    const tablesToShow = [
      'novel',
      'characters',
      'acts',
      'chapters',
      'scenes',
      'scene_subs',
      'beats',
      'layers',
      'timeline',
      'rules',
      'blocks'
    ];

    if (!this.selectedTreePK || !this.db.getRecord(this.selectedTreeTable, this.selectedTreePK)) {
      const scKeys = Object.keys(this.db.state.scenes || {});
      if (scKeys.length) {
        this.selectedTreeTable = 'scenes';
        this.selectedTreePK = scKeys[0];
      } else {
        this.selectedTreeTable = 'novel';
        this.selectedTreePK = Object.keys(this.db.state.novel || {})[0] || 'NOV_01';
      }
    }

    if (treeContainer) {
      treeContainer.innerHTML = tablesToShow
        .map((t) => {
          const rows = Object.keys(this.db.state[t] || {});
          const label = TABLE_CONFIG[t]?.label || t;
          return `
            <div class="tree-group">
              <div class="tree-group-header">${esc(label)} (${rows.length})</div>
              <div class="tree-group-items">
                ${rows
                  .map((pk) => {
                    const active = t === this.selectedTreeTable && pk === this.selectedTreePK;
                    return `<button type="button" class="tree-item ${active ? 'active' : ''}" data-tree-table="${esc(t)}" data-tree-pk="${esc(pk)}">${esc(this.db.getRecordLabel(pk))}</button>`;
                  })
                  .join('')}
              </div>
            </div>`;
        })
        .join('');

      treeContainer.querySelectorAll('[data-tree-pk]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.selectedTreeTable = btn.dataset.treeTable;
          this.selectedTreePK = btn.dataset.treePk;
          this.renderTreeAndEditor();
        });
      });
    }

    const rec = this.selectedTreePK
      ? this.db.getRecord(this.selectedTreeTable, this.selectedTreePK)
      : null;

    if (editorContainer) {
      if (!rec) {
        editorContainer.innerHTML = '<p class="muted">Select a record from the hierarchy tree.</p>';
      } else if (this.selectedTreeTable === 'scenes') {
        const stages = Object.keys(SIGNAL_TO_SOURCE_CONFIG.stageRules);
        const checkpoints = SIGNAL_TO_SOURCE_CONFIG.climbCheckpoints;
        const charEntries = Object.entries(this.db.state.characters || {});
        const gates = rec.gates || {};

        editorContainer.innerHTML = `
          <div class="editor-header">
            <h3>${esc(this.selectedTreePK)} — Scene Card (Level 4)</h3>
            <div class="btn-row">
              <button type="button" class="btn btn-primary btn-sm" id="btn-save-tree-rec">Save Scene</button>
              <button type="button" class="btn btn-accent btn-sm" id="btn-compile-sc-packet">Compile AI Packet</button>
              <button type="button" class="btn btn-secondary btn-sm" id="btn-export-sc-card">Download Card .md</button>
              <button type="button" class="btn btn-secondary btn-sm" id="btn-delete-tree-rec">Delete</button>
            </div>
          </div>
          <div class="form-grid" id="tree-editor-form">
            <label>Title <input type="text" data-f="title" value="${esc(rec.title)}" /></label>
            <label>Stage
              <select data-f="stage">
                ${stages.map((s) => `<option value="${esc(s)}" ${rec.stage === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}
              </select>
            </label>
            <label>Climb Checkpoint
              <select data-f="climb_checkpoint">
                ${checkpoints.map((c) => `<option value="${esc(c)}" ${rec.climb_checkpoint === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
              </select>
            </label>
            <label>Story Clock <input type="text" data-f="story_clock" value="${esc(rec.story_clock)}" placeholder="Day 1 | 07:42 AM" /></label>
            <label>Location <input type="text" data-f="location" value="${esc(rec.location)}" /></label>
            <label>POV Character
              <select data-f="pov_character_tag">
                <option value="">(None)</option>
                ${charEntries.map(([pk, c]) => `<option value="${esc(pk)}" ${rec.pov_character_tag === pk ? 'selected' : ''}>${esc(pk)}: ${esc(c.primary_alias_operational_name || c.legal_name || '')}</option>`).join('')}
              </select>
            </label>
            <label>Active Character Tags (CSV) <input type="text" data-f="character_tags" data-k="csv" value="${esc((rec.character_tags || []).join(', '))}" /></label>
            <label>Syntactic Register <input type="text" data-f="syntactic_register" value="${esc(rec.syntactic_register)}" /></label>
            <label>The Claim (Subjective / Cover) <textarea data-f="claim_subjective">${esc(rec.claim_subjective)}</textarea></label>
            <label>The Displacement (Objective / Telemetry) <textarea data-f="displacement_objective">${esc(rec.displacement_objective)}</textarea></label>
            <label>Allowed POV Knowledge (one per line) <textarea data-f="allowed_pov_knowledge" data-k="lines">${esc(arrayToLines(rec.allowed_pov_knowledge))}</textarea></label>
            <label>Forbidden Leaks (one per line) <textarea data-f="forbidden_leaks" data-k="lines">${esc(arrayToLines(rec.forbidden_leaks))}</textarea></label>
          </div>
          <div class="gate-row">
            <label><input type="checkbox" data-gate="echo_test" ${gates.echo_test ? 'checked' : ''} /> Echo Test</label>
            <label><input type="checkbox" data-gate="action_only_test" ${gates.action_only_test ? 'checked' : ''} /> Action-Only Test</label>
            <label><input type="checkbox" data-gate="altitude_test" ${gates.altitude_test ? 'checked' : ''} /> Altitude Test</label>
            <label><input type="checkbox" data-gate="speculation_boundary" ${gates.speculation_boundary ? 'checked' : ''} /> Speculation Boundary</label>
          </div>
        `;
      } else if (this.selectedTreeTable === 'characters') {
        editorContainer.innerHTML = `
          <div class="editor-header">
            <h3>${esc(this.selectedTreePK)} — Character Dossier</h3>
            <div class="btn-row">
              <button type="button" class="btn btn-primary btn-sm" id="btn-save-tree-rec">Save Character</button>
              <button type="button" class="btn btn-secondary btn-sm" id="btn-delete-tree-rec">Delete</button>
            </div>
          </div>
          <div class="form-grid" id="tree-editor-form">
            <label>Primary Alias / Operational Name <input type="text" data-f="primary_alias_operational_name" value="${esc(rec.primary_alias_operational_name)}" /></label>
            <label>Legal Name (Auto-firewalled pre-Summit) <input type="text" data-f="legal_name" value="${esc(rec.legal_name)}" /></label>
            <label>Role / Archetype <input type="text" data-f="role_archetype" value="${esc(rec.role_archetype)}" /></label>
            <label>Public Occupation / Cover <input type="text" data-f="public_occupation_cover_identity" value="${esc(rec.public_occupation_cover_identity)}" /></label>
            <label>True Affiliation / Faction <input type="text" data-f="true_affiliation_faction" value="${esc(rec.true_affiliation_faction)}" /></label>
            <label>Emotional Stance <input type="text" data-f="emotional_stance" value="${esc(rec.emotional_stance)}" /></label>
            <label>Active Tells (one per line) <textarea data-f="active_tells" data-k="lines">${esc(arrayToLines(rec.active_tells))}</textarea></label>
            <label>Distinguishing Marks / Scars / Tells <textarea data-f="distinguishing_marks_scars_tells">${esc(rec.distinguishing_marks_scars_tells)}</textarea></label>
            <label>Back Story <textarea data-f="back_story">${esc(rec.back_story)}</textarea></label>
            <label>Notes <textarea data-f="notes">${esc(rec.notes)}</textarea></label>
          </div>
        `;
      } else {
        const fields = Object.keys(rec).filter((k) => k !== 'timestamp' && k !== 'gates');
        editorContainer.innerHTML = `
          <div class="editor-header">
            <h3>${esc(this.selectedTreePK)} — ${esc(TABLE_CONFIG[this.selectedTreeTable]?.label || this.selectedTreeTable)}</h3>
            <div class="btn-row">
              <button type="button" class="btn btn-primary btn-sm" id="btn-save-tree-rec">Save Record</button>
              ${this.selectedTreeTable !== 'novel' ? '<button type="button" class="btn btn-secondary btn-sm" id="btn-delete-tree-rec">Delete</button>' : ''}
            </div>
          </div>
          <div class="form-grid" id="tree-editor-form">
            ${fields
              .map((key) => {
                const val = rec[key];
                if (Array.isArray(val)) {
                  return `<label>${esc(key)} (one per line)<textarea data-f="${esc(key)}" data-k="lines">${esc(arrayToLines(val))}</textarea></label>`;
                }
                const str = String(val ?? '');
                if (str.length > 75 || key.includes('detail') || key.includes('notes')) {
                  return `<label>${esc(key)}<textarea data-f="${esc(key)}">${esc(str)}</textarea></label>`;
                }
                return `<label>${esc(key)}<input type="text" data-f="${esc(key)}" value="${esc(str)}" /></label>`;
              })
              .join('')}
          </div>
        `;
      }

      document.getElementById('btn-save-tree-rec')?.addEventListener('click', () => {
        const formEl = document.getElementById('tree-editor-form');
        const patch = {};
        formEl?.querySelectorAll('[data-f]').forEach((el) => {
          const f = el.dataset.f;
          const k = el.dataset.k;
          if (k === 'lines') patch[f] = linesToArray(el.value);
          else if (k === 'csv') {
            patch[f] = String(el.value || '')
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean);
          } else patch[f] = el.value;
        });

        const gateEls = editorContainer.querySelectorAll('[data-gate]');
        if (gateEls.length) {
          patch.gates = { ...(rec.gates || {}) };
          gateEls.forEach((g) => {
            patch.gates[g.dataset.gate] = Boolean(g.checked);
          });
        }

        this.db.updateRecord(this.selectedTreeTable, this.selectedTreePK, patch);
        this.setStatus(`Saved ${this.selectedTreePK}.`);
        this.renderAll();
      });

      document.getElementById('btn-compile-sc-packet')?.addEventListener('click', () => {
        this.aiPacketScenePK = this.selectedTreePK;
        this.aiPacketPreview = compileSceneAIPacket(this.db, this.selectedTreePK);
        this._copyToClipboard(this.aiPacketPreview, `Compiled & copied AI packet for ${this.selectedTreePK}.`);
        this.renderTreeAndEditor();
      });

      document.getElementById('btn-export-sc-card')?.addEventListener('click', () => {
        const md = renderSceneCardMarkdown(this.db, this.selectedTreePK);
        downloadTextFile(`${this.selectedTreePK}-scene-card.md`, md);
        this.setStatus(`Downloaded ${this.selectedTreePK}-scene-card.md.`);
      });

      document.getElementById('btn-delete-tree-rec')?.addEventListener('click', () => {
        const deleted = this.selectedTreePK;
        if (this.db.deleteRecord(this.selectedTreeTable, deleted)) {
          this.selectedTreePK = '';
          this.setStatus(`Deleted ${deleted}.`);
          this.renderAll();
        }
      });
    }

    if (contextInspector) {
      const rel = this.selectedTreePK
        ? this.db.getRelationalContext(this.selectedTreeTable, this.selectedTreePK)
        : null;
      const packetText =
        this.selectedTreeTable === 'scenes' && this.selectedTreePK
          ? compileSceneAIPacket(this.db, this.selectedTreePK)
          : this.aiPacketPreview;

      contextInspector.innerHTML = `
        <div class="ctx-block">
          <strong>Rules (${rel?.activeRules?.length || 0})</strong>
          <ul>${(rel?.activeRules || []).map((r) => `<li>${esc(r.pk)}: ${esc(r.title)}</li>`).join('') || '<li>None</li>'}</ul>
        </div>
        <div class="ctx-block">
          <strong>Incoming Links (${rel?.incomingChildren?.length || 0})</strong>
          <ul>${(rel?.incomingChildren || []).map((c) => `<li>${esc(c.pk)} (${esc(c.table)}): ${esc(c.title)}</li>`).join('') || '<li>None</li>'}</ul>
        </div>
        ${
          packetText
            ? `<div class="ctx-block">
                 <strong>Tier 3 AI Packet Preview</strong>
                 <pre class="code-preview">${esc(packetText)}</pre>
               </div>`
            : ''
        }
      `;
    }
  }

  renderTimelineTab() {
    const container = document.getElementById('timeline-report-container');
    if (!container) return;
    const rows = this.db.getSortedTimeline();
    container.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>ID</th>
            <th>Title</th>
            <th>Climb Checkpoint</th>
            <th>Story Clock</th>
            <th>Elapsed</th>
            <th>Protagonist Track</th>
            <th>Antagonist Track</th>
          </tr>
        </thead>
        <tbody>
          ${
            rows.length
              ? rows
                  .map(
                    (r) => `
                    <tr>
                      <td><strong>${esc(r.pk)}</strong></td>
                      <td>${esc(r.title || '')}</td>
                      <td>${esc(r.climb_checkpoint || '')}</td>
                      <td>${esc(r.story_clock || r.timeline_position || '')}</td>
                      <td>${esc(r.elapsed_window || '')}</td>
                      <td>${esc(r.protagonist_track || '')}</td>
                      <td>${esc(r.antagonist_track || '')}</td>
                    </tr>`
                  )
                  .join('')
              : '<tr><td colspan="7">No Timeline Slots defined yet.</td></tr>'
          }
        </tbody>
      </table>
    `;
  }

  renderLedgerTab() {
    const container = document.getElementById('ledger-report-container');
    if (!container) return;
    const entries = Object.entries(this.db.state.layers || {});
    container.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>ID</th>
            <th>Title</th>
            <th>Target</th>
            <th>Loop</th>
            <th>Domain</th>
            <th>Scope</th>
            <th>Displacement (Objective)</th>
            <th>Claim (Surface)</th>
          </tr>
        </thead>
        <tbody>
          ${
            entries.length
              ? entries
                  .map(
                    ([pk, l]) => `
                    <tr>
                      <td><strong>${esc(pk)}</strong></td>
                      <td>${esc(l.title || '')}</td>
                      <td>${esc(l.target || '')}</td>
                      <td>${esc(l.loop_id || '')}</td>
                      <td>${esc(l.domain || '')}</td>
                      <td>${esc(l.visibility_scope || '')}</td>
                      <td>${esc(l.raw_displacement || l.description_detail || '')}</td>
                      <td>${esc(l.surface_claim || '')}</td>
                    </tr>`
                  )
                  .join('')
              : '<tr><td colspan="8">No Clues / Layers recorded yet.</td></tr>'
          }
        </tbody>
      </table>
    `;
  }

  renderAuditTab() {
    const container = document.getElementById('audit-report-container');
    if (!container) return;
    const issues = this.db.auditIntegrity();
    const rules = Object.entries(this.db.state.rules || {});

    container.innerHTML = `
      <div class="audit-section">
        <h3>Integrity &amp; Firewall Audit (${issues.length})</h3>
        ${
          issues.length
            ? issues
                .map(
                  (iss) =>
                    `<div class="audit-issue audit-${esc(iss.severity)}"><strong>[${esc(iss.severity.toUpperCase())}] ${esc(iss.pk)}:</strong> ${esc(iss.message)}</div>`
                )
                .join('')
            : '<p class="muted">No relational or firewall issues found.</p>'
        }
      </div>
      <div class="audit-section">
        <h3>Story Rules &amp; Laws (${rules.length})</h3>
        <ul>
          ${
            rules.length
              ? rules.map(([pk, r]) => `<li><strong>${esc(pk)}</strong> (${esc(r.category || '')}): ${esc(r.title || '')} — ${esc(r.description_detail || '')}</li>`).join('')
              : '<li>No rules defined yet.</li>'
          }
        </ul>
      </div>
    `;
  }

  renderManuscriptPreview() {
    const ta = document.getElementById('manuscript-textarea');
    const preview = document.getElementById('manuscript-preview');
    if (!ta || !preview) return;

    const raw = ta.value || '';
    const lines = raw.split(/\r?\n/);
    const directives = [];
    const proseLines = [];

    for (const line of lines) {
      if (/^(@\w+:|%synopsis:)/i.test(line.trim())) {
        directives.push(line.trim());
      } else {
        proseLines.push(line);
      }
    }

    const words = proseLines.join(' ').trim() ? proseLines.join(' ').trim().split(/\s+/).length : 0;
    preview.innerHTML = `
      <div class="ms-meta"><strong>Word Count:</strong> ${words} | <strong>Directives:</strong> ${directives.length}</div>
      ${
        directives.length
          ? `<div class="ms-directives">${directives.map((d) => `<div class="dir-pill">${esc(d)}</div>`).join('')}</div>`
          : ''
      }
      <div class="ms-prose">${proseLines
        .map((p) => (p.trim() ? `<p>${esc(p)}</p>` : '<br/>'))
        .join('')}</div>
    `;
  }
}

new StoryEngineApp();