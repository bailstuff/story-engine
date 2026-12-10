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

export const SIGNAL_TO_SOURCE_CONFIG = {
  climbCheckpoints: [
    '1-Defining the Ascent',
    '2-Starting the Ascent',
    '3-Midway Base Camp',
    '4-Getting to the Top',
    '5-The Summit'
  ],
  clueDomains: [
    'Physical/Field',
    'System/Telemetry',
    'Behavioral/Institutional'
  ],
  visibilityScopes: [
    'objective_only',
    'pov_known',
    'reader_intercut'
  ],
  stageRules: {
    '1-Shoreline': {
      defaultCheckpoint: '2-Starting the Ascent',
      povConstraint: 'Close single-POV filter only. No head-hopping; external data arrives via Epistolary Telemetry Intercuts.',
      syntacticRegister: 'Long, unhurried cover cadence; bury subtle physical anomalies inside routine descriptions.',
      allowUnmaskedProfiles: false
    },
    '2-Refraction': {
      defaultCheckpoint: '2-Starting the Ascent',
      povConstraint: 'Single-POV filter under mounting institutional friction; compliance logs contradict physical sense-data.',
      syntacticRegister: 'Guarded dialogue; passive hedging strains as cover rationalizations fail.',
      allowUnmaskedProfiles: false
    },
    '3-Orbit': {
      defaultCheckpoint: '3-Midway Base Camp',
      povConstraint: 'Perspective Triangulation unlocked (braided analytical and field POVs converge on The Why).',
      syntacticRegister: 'Cover composure fractures; panoramic spatial sweeps and multi-node system geometry.',
      allowUnmaskedProfiles: false
    },
    '4-Subsurface': {
      defaultCheckpoint: '4-Getting to the Top',
      povConstraint: 'Stripped high-velocity tactical execution; cover tradecraft and emotional walls at maximum strain.',
      syntacticRegister: 'Zero-fat kinetic prose; short paragraphs, clipped subject-verb-object verbs.',
      allowUnmaskedProfiles: false
    },
    '5-Ignition': {
      defaultCheckpoint: '5-The Summit',
      povConstraint: 'Unrefracted alignment of Objective, Character, and Reader realities at Ground Zero (The Big Bang).',
      syntacticRegister: 'Unified, unrefracted clarity; internal thought and physical action align without irony or mask.',
      allowUnmaskedProfiles: true
    }
  }
};

export class StoryDB {
  constructor() {
    this.state = this.createEmptyState();
    this.dirty = false;
  }

  createEmptyState() {
    return {
      schema_version: '2.1',
      novel: {
        NOV_01: {
          timestamp: new Date().toISOString(),
          title: 'Untitled Story',
          framework: 'The Signal-to-Source Architecture',
          total_active_span: '',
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
      schema_version: '2.1',
      novel: {},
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

    for (const table of Object.keys(TABLE_CONFIG)) {
      const sourceTable = rawObj[table] && typeof rawObj[table] === 'object' ? rawObj[table] : {};
      const defaults = this.getDefaultTemplate(table);
      for (const [pk, rec] of Object.entries(sourceTable)) {
        next[table][pk] = {
          ...defaults,
          ...rec,
          gates: table === 'scenes'
            ? { ...defaults.gates, ...(rec.gates || {}) }
            : undefined
        };
        if (table !== 'scenes') {
          delete next[table][pk].gates;
        }
      }
    }

    if (!Object.keys(next.novel).length) {
      next.novel = base.novel;
    }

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

    for (const blk of Object.values(this.state.blocks)) {
      if (blk.linked_pk === pk) {
        blk.linked_pk = '';
      }
    }
    this.markDirty();
    return true;
  }

  getDefaultTemplate(table) {
    const novelPK = Object.keys(this.state?.novel || {})[0] || 'NOV_01';
    const firstAct = Object.keys(this.state?.acts || {})[0] || '';
    const firstChp = Object.keys(this.state?.chapters || {})[0] || '';
    const firstSc = Object.keys(this.state?.scenes || {})[0] || '';

    switch (table) {
      case 'novel':
        return {
          title: 'New Novel',
          framework: 'The Signal-to-Source Architecture',
          total_active_span: '',
          notes: '',
          description_detail: ''
        };
      case 'characters':
        return {
          // Tier 2 Public Cover vs. Firewalled Unmasked Identity
          legal_name: '',
          primary_alias_operational_name: 'New Character',
          callsigns_handles: '',
          role_archetype: '',
          public_occupation_cover_identity: '',
          true_affiliation_faction: '',
          unmask_checkpoint: '5-The Summit',
          emotional_stance: '',
          active_tells: [],
          // Dossier & Physical Forensics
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
          scene_number: Object.keys(this.state?.scenes || {}).length + 1,
          // Overarching Timeline & Stage Coordinates
          climb_checkpoint: '2-Starting the Ascent',
          stage: '1-Shoreline',
          story_clock: '',
          timeline_tag: '',
          location: '',
          target_words: 900,
          // POV & Entities
          pov_character_tag: '',
          character_tags: [],
          // Dual-Channel & Discovery Loop
          syntactic_register: 'Long, unhurried cover cadence; bury subtle physical anomalies inside routine descriptions.',
          altitude_vector: '',
          discovery_q1: '',
          discovery_d: '',
          discovery_a: '',
          discovery_q2: '',
          claim_subjective: '',
          displacement_objective: '',
          prose_devices: [],
          // Tier 3 AI Information Firewall
          allowed_pov_knowledge: [],
          forbidden_leaks: [],
          // Diagnostic Gates
          gates: {
            echo_test: false,
            action_only_test: false,
            altitude_test: false,
            speculation_boundary: false
          },
          description_detail: '',
          notes: ''
        };
      case 'scene_subs':
        return { title: 'New Sub-Scene', target: firstSc, timeline_tag: '', description_detail: '', notes: '' };
      case 'beats':
        return {
          title: 'New Beat',
          target: firstSc,
          sort_index: Object.keys(this.state?.beats || {}).length + 1,
          timeline_tag: '',
          description_detail: '',
          notes: ''
        };
      case 'layers':
        return {
          title: 'New Clue / Layer',
          target: firstSc,
          layer_type: 'Clue',
          loop_id: '',
          domain: 'Physical/Field',
          visibility_scope: 'objective_only',
          raw_displacement: '',
          surface_claim: '',
          beat_tag: '',
          sort_index: Object.keys(this.state?.layers || {}).length + 1,
          timeline_tag: '',
          character_tags_aware: [],
          description_detail: '',
          notes: ''
        };
      case 'timeline':
        return {
          title: 'New Timeline Anchor',
          sort_index: (Object.keys(this.state?.timeline || {}).length + 1) * 10,
          climb_checkpoint: '2-Starting the Ascent',
          timeline_position: '',
          story_clock: '',
          elapsed_window: '',
          protagonist_track: '',
          antagonist_track: '',
          system_pulse: '',
          target: '',
          description_detail: '',
          notes: ''
        };
      case 'rules':
        return {
          title: 'New Story Rule',
          target: novelPK,
          category: 'Signal-to-Source Law',
          description_detail: '',
          notes: ''
        };
      case 'blocks':
        return {
          title: 'New Logic Block',
          sort_index: (Object.keys(this.state?.blocks || {}).length + 1) * 10,
          climb_checkpoint: '2-Starting the Ascent',
          stage: '1-Shoreline',
          timeline_tag: '',
          structural_type: 'Unassigned',
          parent_target: '',
          linked_pk: '',
          pov_character_tag: '',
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

    for (let i = idx - 1; i >= 0; i--) {
      const candidate = sorted[i];
      if (candidate.linked_pk) {
        const found = this.findRecordByPK(candidate.linked_pk);
        if (found && found.table === neededTable) {
          return candidate.linked_pk;
        }
      }
    }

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
      const stage = blk.stage || '1-Shoreline';
      const stageRule = SIGNAL_TO_SOURCE_CONFIG.stageRules[stage];
      payload.climb_checkpoint = blk.climb_checkpoint || stageRule?.defaultCheckpoint || '2-Starting the Ascent';
      payload.stage = stage;
      payload.syntactic_register = stageRule?.syntacticRegister || '';
      payload.pov_character_tag = blk.pov_character_tag || '';
      payload.character_tags = Array.isArray(blk.character_tags) ? [...blk.character_tags] : [];
      payload.timeline_tag = blk.timeline_tag || '';
      if (blk.trigger_input) payload.discovery_q1 = blk.trigger_input;
      if (blk.friction_constraint) payload.displacement_objective = blk.friction_constraint;
      if (blk.state_change) payload.discovery_a = blk.state_change;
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

  isCharacterCoverActive(charRec, stage) {
    if (!charRec) return false;
    const stageRule = SIGNAL_TO_SOURCE_CONFIG.stageRules[stage];
    if (stageRule?.allowUnmaskedProfiles) return false;
    const legal = (charRec.legal_name || '').trim();
    const alias = (charRec.primary_alias_operational_name || '').trim();
    return Boolean(legal && alias && legal.toLowerCase() !== alias.toLowerCase());
  }

  compileSceneAIPacket(scPK) {
    const sc = this.getRecord('scenes', scPK);
    if (!sc) throw new Error(`Scene ${scPK} not found in StoryDB.`);

    const stage = sc.stage || '1-Shoreline';
    const stageRule =
      SIGNAL_TO_SOURCE_CONFIG.stageRules[stage] ||
      SIGNAL_TO_SOURCE_CONFIG.stageRules['1-Shoreline'];

    const tmSlot = sc.timeline_tag ? this.getRecord('timeline', sc.timeline_tag) : null;
    const effectiveCheckpoint = sc.climb_checkpoint || tmSlot?.climb_checkpoint || stageRule.defaultCheckpoint;
    const effectiveClock = sc.story_clock || tmSlot?.story_clock || tmSlot?.timeline_position || 'Unassigned';

    // Gather POV + active entities without duplicates
    const entityPKs = Array.from(
      new Set([sc.pov_character_tag, ...(sc.character_tags || [])].filter(Boolean))
    );
    const activeEntities = entityPKs
      .map((pk) => ({ pk, rec: this.getRecord('characters', pk) }))
      .filter((item) => Boolean(item.rec));

    // Gather clues/layers targeting this scene
    const activeLayers = Object.entries(this.state.layers || {})
      .filter(([, lyr]) => lyr.target === scPK)
      .map(([pk, rec]) => ({ pk, rec }));

    // Build automatic Information Firewall
    const autoForbidden = new Set(sc.forbidden_leaks || []);
    for (const { rec } of activeEntities) {
      if (this.isCharacterCoverActive(rec, stage)) {
        autoForbidden.add(
          `DO NOT reveal or hint that ${rec.primary_alias_operational_name} is ${rec.legal_name}.`
        );
        if (rec.true_affiliation_faction) {
          autoForbidden.add(
            `DO NOT expose ${rec.primary_alias_operational_name}'s true affiliation (${rec.true_affiliation_faction}).`
          );
        }
      }
    }

    const lines = [
      '# ==========================================',
      `# COMPILED AI CONSUMPTION PACKET — ${scPK}`,
      '# ==========================================',
      '',
      'tier_1_active_rules:',
      `  stage: ${JSON.stringify(stage)}`,
      `  climb_checkpoint: ${JSON.stringify(effectiveCheckpoint)}`,
      `  pov_constraint: ${JSON.stringify(stageRule.povConstraint)}`,
      `  syntactic_register: ${JSON.stringify(sc.syntactic_register || stageRule.syntacticRegister)}`,
      '  speculation_boundary: "STRICT — Separate raw sensor/physical facts into standalone declarative sentences apart from character excuses."',
      '  action_only_requirement: "Physical actions and telemetry must carry the scene turn if all dialogue and thought are stripped."',
      '',
      'tier_2_canon_slice:',
      `  scene_title: ${JSON.stringify(sc.title || '')}`,
      `  story_clock: ${JSON.stringify(effectiveClock)}`,
      `  location: ${JSON.stringify(sc.location || '')}`,
      `  pov_character: ${JSON.stringify(sc.pov_character_tag || 'Unassigned')}`,
      `  target_words: ${Number(sc.target_words) || 900}`
    ];

    if (sc.claim_subjective || sc.displacement_objective) {
      lines.push('  dual_channel_plan:');
      lines.push(`    the_claim_subjective: ${JSON.stringify(sc.claim_subjective || '')}`);
      lines.push(`    the_displacement_objective: ${JSON.stringify(sc.displacement_objective || '')}`);
    }

    lines.push('  active_entities:');
    if (!activeEntities.length) {
      lines.push('    []');
    } else {
      for (const { pk, rec } of activeEntities) {
        const underCover = this.isCharacterCoverActive(rec, stage);
        const maskName = underCover
          ? rec.primary_alias_operational_name
          : (rec.legal_name || rec.primary_alias_operational_name);
        const roleLabel = underCover
          ? (rec.public_occupation_cover_identity || rec.role_archetype)
          : `${rec.role_archetype} | ${rec.true_affiliation_faction}`;

        const tells = Array.isArray(rec.active_tells) && rec.active_tells.length
          ? rec.active_tells
          : (rec.distinguishing_marks_scars_tells ? [rec.distinguishing_marks_scars_tells] : []);

        lines.push(`    - id: ${JSON.stringify(pk)}`);
        lines.push(`      active_mask: ${JSON.stringify(`${maskName} (${roleLabel || 'Role Unset'})`)}`);
        lines.push(`      emotional_stance: ${JSON.stringify(rec.emotional_stance || rec.default_facial_expression_demeanor || '')}`);
        lines.push(`      active_tells: ${JSON.stringify(tells)}`);
      }
    }

    lines.push('  active_clues:');
    if (!activeLayers.length) {
      lines.push('    []');
    } else {
      for (const { pk, rec } of activeLayers) {
        lines.push(`    - id: ${JSON.stringify(pk)}`);
        lines.push(`      domain: ${JSON.stringify(rec.domain || 'Physical/Field')}`);
        lines.push(`      visibility_scope: ${JSON.stringify(rec.visibility_scope || 'objective_only')}`);
        lines.push(`      raw_displacement: ${JSON.stringify(rec.raw_displacement || rec.description_detail || '')}`);
        lines.push(`      surface_claim: ${JSON.stringify(rec.surface_claim || '')}`);
      }
    }

    lines.push('');
    lines.push('tier_3_information_firewall:');
    lines.push('  allowed_pov_knowledge:');
    if (Array.isArray(sc.allowed_pov_knowledge) && sc.allowed_pov_knowledge.length) {
      for (const item of sc.allowed_pov_knowledge) {
        lines.push(`    - ${JSON.stringify(item)}`);
      }
    } else {
      lines.push('    - "Only what is directly observed through physical sensory telemetry in this scene."');
    }

    lines.push('  forbidden_leaks:');
    if (autoForbidden.size) {
      for (const item of autoForbidden) {
        lines.push(`    - ${JSON.stringify(item)}`);
      }
    } else {
      lines.push('    []');
    }

    return lines.join('\n');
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

    // 2. Check character tag references & Signal-to-Source firewall leaks
    for (const [pk, sc] of Object.entries(this.state.scenes || {})) {
      if (sc.pov_character_tag && !this.state.characters?.[sc.pov_character_tag]) {
        issues.push({
          severity: 'error',
          pk,
          message: `${pk} references missing POV character "${sc.pov_character_tag}".`
        });
      }

      for (const cTag of sc.character_tags || []) {
        if (!this.state.characters?.[cTag]) {
          issues.push({
            severity: 'error',
            pk,
            message: `${pk} references missing character "${cTag}".`
          });
        }
      }

      // Leak Check: Flag if pre-Ignition scene leaks a firewalled legal_name in allowed_pov_knowledge
      const stage = sc.stage || '1-Shoreline';
      const povKnowledgeBlob = (sc.allowed_pov_knowledge || []).join(' ').toLowerCase();
      if (povKnowledgeBlob) {
        for (const [cPK, charRec] of Object.entries(this.state.characters || {})) {
          if (this.isCharacterCoverActive(charRec, stage)) {
            const legalName = (charRec.legal_name || '').trim().toLowerCase();
            if (legalName && povKnowledgeBlob.includes(legalName)) {
              issues.push({
                severity: 'error',
                pk,
                message: `FIREWALL LEAK in ${pk} (${stage}): allowed_pov_knowledge exposes firewalled identity "${charRec.legal_name}" (${cPK}) before 5-The Summit.`
              });
            }
          }
        }
      }

      if (!sc.story_clock && !sc.timeline_tag) {
        issues.push({
          severity: 'warning',
          pk,
          message: `${pk} has neither a story_clock nor a linked timeline_tag (TM_##).`
        });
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