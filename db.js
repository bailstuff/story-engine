export const TABLE_CONFIG = {
  novel: { label: 'Novel', prefix: 'NOV' },
  characters: { label: 'Character', prefix: 'CHAR' },
  acts: { label: 'Act', prefix: 'ACT' },
  chapters: { label: 'Chapter', prefix: 'CHP' },
  scenes: { label: 'Scene', prefix: 'SC' },
  scene_subs: { label: 'Scene Sub', prefix: 'SUB' },
  beats: { label: 'Beat', prefix: 'BT' },
  layers: { label: 'Clue / Layer', prefix: 'LYR' },
  timeline: { label: 'Timeline Slot', prefix: 'TM' },
  rules: { label: 'Rule / Law', prefix: 'RL' },
  blocks: { label: 'Logic Block', prefix: 'BLK' }
};

export const STRUCTURAL_TO_TABLE = {
  Act: 'acts',
  Chapter: 'chapters',
  Scene: 'scenes',
  'Scene Sub': 'scene_subs',
  Beat: 'beats'
};

export class StoryDB {
  constructor() {
    this.state = this.createEmptyState();
    this.dirty = false;
  }

  createEmptyState() {
    return {
      schema_version: '1.1',
      novel: {
        NOV_01: {
          timestamp: new Date().toISOString(),
          title: 'Untitled Story',
          notes: '',
          description_detail: ''
        }
      },
      characters: {},
      acts: {},
      chapters: {},
      scenes: {},
      scene_subs: {},
      beats: {},
      layers: {},
      timeline: {},
      rules: {},
      blocks: {}
    };
  }

  loadFromJSON(rawObj) {
    const base = this.createEmptyState();
    if (!rawObj || typeof rawObj !== 'object') {
      throw new Error('Invalid JSON structure.');
    }

    const next = {
      schema_version: rawObj.schema_version || '1.1',
      novel: rawObj.novel && Object.keys(rawObj.novel).length ? rawObj.novel : base.novel,
      characters: rawObj.characters || {},
      acts: rawObj.acts || {},
      chapters: rawObj.chapters || {},
      scenes: rawObj.scenes || {},
      scene_subs: rawObj.scene_subs || {},
      beats: rawObj.beats || {},
      layers: rawObj.layers || {},
      timeline: rawObj.timeline || {},
      rules: rawObj.rules || {},
      blocks: rawObj.blocks || {}
    };

    this.state = next;
    this.dirty = false;
    return this.state;
  }

  exportJSONString() {
    return JSON.stringify(this.state, null, 2);
  }

  markDirty() {
    this.dirty = true;
  }

  mintPK(table) {
    const cfg = TABLE_CONFIG[table];
    if (!cfg) throw new Error(`Unknown table: ${table}`);
    const prefix = `${cfg.prefix}_`;
    const existing = Object.keys(this.state[table] || {});
    let maxNum = 0;
    for (const key of existing) {
      if (key.startsWith(prefix)) {
        const num = parseInt(key.slice(prefix.length), 10);
        if (!Number.isNaN(num) && num > maxNum) maxNum = num;
      }
    }
    return `${prefix}${String(maxNum + 1).padStart(2, '0')}`;
  }

  getRecord(table, pk) {
    return this.state[table]?.[pk] || null;
  }

  findRecordByPK(pk) {
    if (!pk) return null;
    for (const table of Object.keys(TABLE_CONFIG)) {
      if (this.state[table] && this.state[table][pk]) {
        return { table, pk, record: this.state[table][pk] };
      }
    }
    return null;
  }

  getRecordLabel(pk) {
    const found = this.findRecordByPK(pk);
    if (!found) return pk || '(None)';
    const r = found.record;
    const title =
      r.title ||
      r.primary_alias_operational_name ||
      r.legal_name ||
      '(Untitled)';
    return `${pk}: ${title}`;
  }

  createRecord(table, initialData = {}) {
    const pk = this.mintPK(table);
    const now = new Date().toISOString();
    const defaults = this.getDefaultTemplate(table);
    this.state[table][pk] = {
      timestamp: now,
      ...defaults,
      ...initialData
    };
    this.markDirty();
    return pk;
  }

  updateRecord(table, pk, patch) {
    if (!this.state[table]?.[pk]) return false;
    this.state[table][pk] = {
      ...this.state[table][pk],
      ...patch,
      timestamp: new Date().toISOString()
    };
    this.markDirty();
    return true;
  }

  deleteRecord(table, pk) {
    if (!this.state[table]?.[pk]) return false;
    if (table === 'novel' && Object.keys(this.state.novel).length <= 1) {
      return false;
    }
    delete this.state[table][pk];

    // Clear linked_pk references on blocks if target tree node was deleted
    for (const blk of Object.values(this.state.blocks)) {
      if (blk.linked_pk === pk) {
        blk.linked_pk = '';
      }
    }
    this.markDirty();
    return true;
  }

  getDefaultTemplate(table) {
    const novelPK = Object.keys(this.state.novel)[0] || 'NOV_01';
    const firstAct = Object.keys(this.state.acts)[0] || '';
    const firstChp = Object.keys(this.state.chapters)[0] || '';
    const firstSc = Object.keys(this.state.scenes)[0] || '';

    switch (table) {
      case 'novel':
        return { title: 'New Novel', notes: '', description_detail: '' };
      case 'characters':
        return {
          legal_name: '',
          primary_alias_operational_name: 'New Character',
          callsigns_handles: '',
          role_archetype: '',
          public_occupation_cover_identity: '',
          true_affiliation_faction: '',
          age_dob: '',
          education_credentials: '',
          back_story: '',
          heritage_ethnicity: '',
          skin_tone: '',
          hair: '',
          eyes: '',
          build_height: '',
          default_facial_expression_demeanor: '',
          distinguishing_marks_scars_tells: '',
          wardrobe_public_cover: '',
          wardrobe_operational_tactical: '',
          notes: ''
        };
      case 'acts':
        return { title: 'New Act', target: novelPK, description_detail: '', notes: '' };
      case 'chapters':
        return { title: 'New Chapter', target: firstAct, description_detail: '', notes: '' };
      case 'scenes':
        return {
          title: 'New Scene',
          target: firstChp,
          scene_number: Object.keys(this.state.scenes).length + 1,
          character_tags: [],
          timeline_tag: '',
          description_detail: '',
          notes: ''
        };
      case 'scene_subs':
        return { title: 'New Sub-Scene', target: firstSc, timeline_tag: '', description_detail: '', notes: '' };
      case 'beats':
        return {
          title: 'New Beat',
          target: firstSc,
          sort_index: Object.keys(this.state.beats).length + 1,
          timeline_tag: '',
          description_detail: '',
          notes: ''
        };
      case 'layers':
        return {
          title: 'New Clue / Layer',
          target: firstSc,
          layer_type: 'Clue',
          beat_tag: '',
          sort_index: Object.keys(this.state.layers).length + 1,
          timeline_tag: '',
          character_tags_aware: [],
          description_detail: '',
          notes: ''
        };
      case 'timeline':
        return {
          title: 'New Timeline Anchor',
          sort_index: (Object.keys(this.state.timeline).length + 1) * 10,
          timeline_position: '',
          target: '',
          description_detail: '',
          notes: ''
        };
      case 'rules':
        return {
          title: 'New Story Rule',
          target: novelPK,
          category: 'Structural',
          description_detail: '',
          notes: ''
        };
      case 'blocks':
        return {
          title: 'New Logic Block',
          sort_index: (Object.keys(this.state.blocks).length + 1) * 10,
          timeline_tag: '',
          structural_type: 'Unassigned',
          parent_target: '',
          linked_pk: '',
          character_tags: [],
          trigger_input: '',
          friction_constraint: '',
          state_change: '',
          notes: ''
        };
      default:
        return { title: 'New Record', description_detail: '', notes: '' };
    }
  }

  getSortedBlocks() {
    return Object.entries(this.state.blocks || {})
      .map(([pk, rec]) => ({ pk, ...rec }))
      .sort((a, b) => (Number(a.sort_index) || 0) - (Number(b.sort_index) || 0) || a.pk.localeCompare(b.pk));
  }

  getSortedTimeline() {
    return Object.entries(this.state.timeline || {})
      .map(([pk, rec]) => ({ pk, ...rec }))
      .sort((a, b) => (Number(a.sort_index) || 0) - (Number(b.sort_index) || 0) || a.pk.localeCompare(b.pk));
  }

  moveBlock(pk, direction) {
    const sorted = this.getSortedBlocks();
    const idx = sorted.findIndex((b) => b.pk === pk);
    if (idx === -1) return false;
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= sorted.length) return false;

    const temp = sorted[idx];
    sorted[idx] = sorted[swapIdx];
    sorted[swapIdx] = temp;

    sorted.forEach((item, i) => {
      this.state.blocks[item.pk].sort_index = (i + 1) * 10;
    });
    this.markDirty();
    return true;
  }

  resolveDefaultParentForBlock(blockPK, targetTable) {
    const novelPK = Object.keys(this.state.novel)[0] || 'NOV_01';
    if (targetTable === 'acts') return novelPK;

    const sorted = this.getSortedBlocks();
    const idx = sorted.findIndex((b) => b.pk === blockPK);
    const parentTableMap = {
      chapters: 'acts',
      scenes: 'chapters',
      scene_subs: 'scenes',
      beats: 'scenes'
    };
    const neededTable = parentTableMap[targetTable];
    if (!neededTable) return novelPK;

    // Look backward in the Blueprint flow for the nearest promoted parent of the needed tier
    for (let i = idx - 1; i >= 0; i--) {
      const candidate = sorted[i];
      if (candidate.linked_pk) {
        const found = this.findRecordByPK(candidate.linked_pk);
        if (found && found.table === neededTable) {
          return candidate.linked_pk;
        }
      }
    }

    // Fallback to most recent record in that parent table
    const keys = Object.keys(this.state[neededTable] || {});
    return keys.length ? keys[keys.length - 1] : '';
  }

  promoteBlockToTree(blockPK) {
    const blk = this.state.blocks?.[blockPK];
    if (!blk) return { ok: false, message: 'Block not found.' };

    const targetTable = STRUCTURAL_TO_TABLE[blk.structural_type];
    if (!targetTable) {
      return {
        ok: false,
        message: 'Choose a Structural Type (Act, Chapter, Scene, Scene Sub, or Beat) before syncing to the Tree.'
      };
    }

    const parentTarget =
      blk.parent_target || this.resolveDefaultParentForBlock(blockPK, targetTable);

    const logicSummary = [
      blk.trigger_input ? `Trigger (Input): ${blk.trigger_input}` : '',
      blk.friction_constraint ? `Friction / Constraint: ${blk.friction_constraint}` : '',
      blk.state_change ? `State Change (Output): ${blk.state_change}` : ''
    ]
      .filter(Boolean)
      .join('\n');

    const payload = {
      title: blk.title || 'Untitled',
      target: parentTarget,
      description_detail: logicSummary,
      notes: blk.notes || ''
    };

    if (targetTable === 'scenes') {
      payload.character_tags = Array.isArray(blk.character_tags) ? [...blk.character_tags] : [];
      payload.timeline_tag = blk.timeline_tag || '';
    } else if (targetTable === 'scene_subs' || targetTable === 'beats') {
      payload.timeline_tag = blk.timeline_tag || '';
    }

    let linkedPK = blk.linked_pk;
    const existing = linkedPK ? this.findRecordByPK(linkedPK) : null;

    if (existing && existing.table === targetTable) {
      this.updateRecord(targetTable, linkedPK, payload);
    } else {
      linkedPK = this.createRecord(targetTable, payload);
    }

    this.updateRecord('blocks', blockPK, {
      parent_target: parentTarget,
      linked_pk: linkedPK
    });

    return {
      ok: true,
      pk: linkedPK,
      table: targetTable,
      message: `Synced ${blockPK} → ${linkedPK} (${blk.structural_type}).`
    };
  }

  getTimelineReferences(tmPK) {
    const refs = [];
    for (const [pk, blk] of Object.entries(this.state.blocks || {})) {
      if (blk.timeline_tag === tmPK) {
        refs.push({ pk, table: 'blocks', title: blk.title || '(Untitled Block)' });
      }
    }
    for (const table of ['scenes', 'scene_subs', 'beats', 'layers']) {
      for (const [pk, rec] of Object.entries(this.state[table] || {})) {
        if (rec.timeline_tag === tmPK) {
          refs.push({ pk, table, title: rec.title || '(Untitled)' });
        }
      }
    }
    return refs;
  }

  getRelationalContext(table, pk) {
    const rec = this.getRecord(table, pk);
    if (!rec) return null;

    const novelPK = Object.keys(this.state.novel)[0] || 'NOV_01';
    const activeRules = Object.entries(this.state.rules || {})
      .filter(([, r]) => r.target === novelPK || r.target === pk || r.target === rec.target)
      .map(([rpk, r]) => ({ pk: rpk, ...r }));

    const incomingChildren = [];
    for (const [tName, rows] of Object.entries(this.state)) {
      if (tName === 'schema_version' || !rows || typeof rows !== 'object') continue;
      for (const [childPK, childRec] of Object.entries(rows)) {
        if (childRec.target === pk || childRec.beat_tag === pk || childRec.linked_pk === pk) {
          incomingChildren.push({
            pk: childPK,
            table: tName,
            title: childRec.title || childRec.primary_alias_operational_name || '(Untitled)'
          });
        }
      }
    }

    const timelineSlot = rec.timeline_tag ? this.findRecordByPK(rec.timeline_tag) : null;
    const timelineRefs = table === 'timeline' ? this.getTimelineReferences(pk) : [];

    return {
      activeRules,
      incomingChildren,
      timelineSlot,
      timelineRefs
    };
  }

  auditIntegrity() {
    const issues = [];

    // 1. Check foreign keys across hierarchical tables
    const fkTables = ['acts', 'chapters', 'scenes', 'scene_subs', 'beats', 'layers', 'rules'];
    for (const table of fkTables) {
      for (const [pk, rec] of Object.entries(this.state[table] || {})) {
        if (rec.target && !this.findRecordByPK(rec.target)) {
          issues.push({
            severity: 'error',
            pk,
            message: `${pk} points to missing target "${rec.target}".`
          });
        }
        if (rec.beat_tag && !this.findRecordByPK(rec.beat_tag)) {
          issues.push({
            severity: 'error',
            pk,
            message: `${pk} points to missing beat_tag "${rec.beat_tag}".`
          });
        }
        if (rec.timeline_tag && !this.findRecordByPK(rec.timeline_tag)) {
          issues.push({
            severity: 'warning',
            pk,
            message: `${pk} references missing timeline_tag "${rec.timeline_tag}".`
          });
        }
      }
    }

    // 2. Check character tag references
    for (const [pk, sc] of Object.entries(this.state.scenes || {})) {
      for (const cTag of sc.character_tags || []) {
        if (!this.state.characters?.[cTag]) {
          issues.push({
            severity: 'error',
            pk,
            message: `${pk} references missing character "${cTag}".`
          });
        }
      }
    }
    for (const [pk, lyr] of Object.entries(this.state.layers || {})) {
      for (const cTag of lyr.character_tags_aware || []) {
        if (!this.state.characters?.[cTag]) {
          issues.push({
            severity: 'error',
            pk,
            message: `${pk} aware list references missing character "${cTag}".`
          });
        }
      }
    }

    // 3. Check Blueprint blocks status
    for (const [pk, blk] of Object.entries(this.state.blocks || {})) {
      if (blk.timeline_tag && !this.findRecordByPK(blk.timeline_tag)) {
        issues.push({
          severity: 'warning',
          pk,
          message: `Blueprint block ${pk} references missing timeline slot "${blk.timeline_tag}".`
        });
      }
      if (blk.linked_pk && !this.findRecordByPK(blk.linked_pk)) {
        issues.push({
          severity: 'warning',
          pk,
          message: `Blueprint block ${pk} links to missing tree record "${blk.linked_pk}" (re-sync needed).`
        });
      }
      if (blk.structural_type !== 'Unassigned' && !blk.linked_pk) {
        issues.push({
          severity: 'info',
          pk,
          message: `Blueprint block ${pk} is tagged as "${blk.structural_type}" but has not been synced to the Tree yet.`
        });
      }
    }

    return issues;
  }
}
