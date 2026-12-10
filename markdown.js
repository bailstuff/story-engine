import { SIGNAL_TO_SOURCE_CONFIG } from './db.js';

function yamlStr(val) {
  return JSON.stringify(val ?? '');
}

function formatBulletList(items, fallback = '- (None)') {
  if (!Array.isArray(items) || !items.length) return fallback;
  return items.map((item) => `- ${item}`).join('\n');
}

function getCharacterDisplayName(charRec, stage) {
  if (!charRec) return '(Unknown Character)';
  const stageRule =
    SIGNAL_TO_SOURCE_CONFIG.stageRules[stage] ||
    SIGNAL_TO_SOURCE_CONFIG.stageRules['1-Shoreline'];
  const legal = (charRec.legal_name || '').trim();
  const alias = (charRec.primary_alias_operational_name || '').trim();
  const coverActive =
    !stageRule.allowUnmaskedProfiles &&
    Boolean(legal && alias && legal.toLowerCase() !== alias.toLowerCase());

  if (coverActive) {
    return `${alias} [Cover]`;
  }
  return legal || alias || '(Untitled Character)';
}

export function renderSceneCardMarkdown(db, scPK) {
  const sc = db.getRecord('scenes', scPK);
  if (!sc) {
    throw new Error(`Scene ${scPK} not found in StoryDB.`);
  }

  const stage = sc.stage || '1-Shoreline';
  const stageRule =
    SIGNAL_TO_SOURCE_CONFIG.stageRules[stage] ||
    SIGNAL_TO_SOURCE_CONFIG.stageRules['1-Shoreline'];
  const tmSlot = sc.timeline_tag ? db.getRecord('timeline', sc.timeline_tag) : null;

  const checkpoint =
    sc.climb_checkpoint || tmSlot?.climb_checkpoint || stageRule.defaultCheckpoint;
  const clock =
    sc.story_clock || tmSlot?.story_clock || tmSlot?.timeline_position || '';

  const entityPKs = Array.from(
    new Set([sc.pov_character_tag, ...(sc.character_tags || [])].filter(Boolean))
  );
  const entityLabels = entityPKs.map((pk) => {
    const rec = db.getRecord('characters', pk);
    return rec ? `${pk} (${getCharacterDisplayName(rec, stage)})` : pk;
  });

  const cluePKs = Object.entries(db.state.layers || {})
    .filter(([, lyr]) => lyr.target === scPK)
    .map(([pk]) => pk);

  const gates = sc.gates || {};
  const proseDevices = Array.isArray(sc.prose_devices) ? sc.prose_devices : [];

  return [
    '---',
    'level: 4',
    'phase: Scene Outlining',
    `scene_id: ${yamlStr(scPK)}`,
    `climb_checkpoint: ${yamlStr(checkpoint)}`,
    `stage: ${yamlStr(stage)}`,
    `story_clock: ${yamlStr(clock)}`,
    `pov: ${yamlStr(sc.pov_character_tag || '')}`,
    `location: ${yamlStr(sc.location || '')}`,
    `target_words: ${Number(sc.target_words) || 900}`,
    `syntactic_register: ${yamlStr(sc.syntactic_register || stageRule.syntacticRegister)}`,
    `altitude_vector: ${yamlStr(sc.altitude_vector || '')}`,
    'gates:',
    `  echo_test: ${Boolean(gates.echo_test)}`,
    `  action_only_test: ${Boolean(gates.action_only_test)}`,
    `  altitude_test: ${Boolean(gates.altitude_test)}`,
    `  speculation_boundary: ${Boolean(gates.speculation_boundary)}`,
    '---',
    '',
    `### [${scPK}] | ${stage} — ${checkpoint}`,
    '',
    '#### 1. Scene Metadata & Discovery Vector',
    `- **Active Entities:** ${entityLabels.length ? entityLabels.join(', ') : '(None assigned)'}`,
    `- **Clue IDs Surfaced:** ${cluePKs.length ? cluePKs.join(', ') : '(None linked)'}`,
    '- **Discovery Loop Vector:**',
    `  - *Question Entered With:* ${sc.discovery_q1 || ''}`,
    `  - *Physical Discovery:* ${sc.discovery_d || ''}`,
    `  - *Shift in Understanding:* ${sc.discovery_a || ''}`,
    `  - *Larger Question Opened:* ${sc.discovery_q2 || ''}`,
    '',
    '#### 2. Dual-Channel Architecture',
    '- **The Claim (Subjective Filter / Character Reality):**',
    `  - ${sc.claim_subjective || ''}`,
    '- **The Displacement (Objective Ground Truth / Reader Telemetry):**',
    `  - ${sc.displacement_objective || ''}`,
    '',
    '#### 3. Prose Execution Plan & Firewall',
    `- **Prose Devices Deployed:** ${proseDevices.length ? proseDevices.join(', ') : '(None specified)'}`,
    '- **Allowed POV Knowledge:**',
    formatBulletList(sc.allowed_pov_knowledge, '- (None specified)'),
    '- **Forbidden Leaks:**',
    formatBulletList(sc.forbidden_leaks, '- (Auto-enforced by stage/cover rules)'),
    '',
    '#### 4. Pre-Draft Gate Audit',
    `- [${gates.action_only_test ? 'x' : ' '}] **Action-Only Test:** Physical verbs and concrete nouns carry the scene turn without internal monologue.`,
    `- [${gates.speculation_boundary ? 'x' : ' '}] **Speculation Boundary:** Raw sensory telemetry is isolated from character inference.`,
    `- [${gates.altitude_test ? 'x' : ' '}] **Altitude Test:** Scene pushes higher toward *Orbit* or deeper toward *Subsurface*.`,
    `- [${gates.echo_test ? 'x' : ' '}] **Echo Test:** Corroborating clues originate from independent domains.`
  ].join('\n');
}

export function renderFirstDraftMarkdown(db, scPK, draftBody = '') {
  const sc = db.getRecord('scenes', scPK);
  if (!sc) {
    throw new Error(`Scene ${scPK} not found in StoryDB.`);
  }

  const stage = sc.stage || '1-Shoreline';
  const stageRule =
    SIGNAL_TO_SOURCE_CONFIG.stageRules[stage] ||
    SIGNAL_TO_SOURCE_CONFIG.stageRules['1-Shoreline'];
  const gates = sc.gates || {};
  const trimmedDraft = (draftBody || '').trim();
  const wordCount = trimmedDraft
    ? trimmedDraft.split(/\s+/).filter(Boolean).length
    : 0;

  return [
    '---',
    'level: 5',
    'phase: First Draft Execution',
    `scene_id: ${yamlStr(scPK)}`,
    `climb_checkpoint: ${yamlStr(sc.climb_checkpoint || stageRule.defaultCheckpoint)}`,
    `stage: ${yamlStr(stage)}`,
    `story_clock: ${yamlStr(sc.story_clock || '')}`,
    `pov: ${yamlStr(sc.pov_character_tag || '')}`,
    'draft_version: 1.0',
    `word_count: ${wordCount}`,
    'gates_passed:',
    `  action_only_test: ${Boolean(gates.action_only_test)}`,
    `  speculation_boundary: ${Boolean(gates.speculation_boundary)}`,
    `  syntactic_register: ${Boolean(gates.altitude_test)}`,
    `  dead_air_placement: ${Boolean(gates.echo_test)}`,
    '---',
    '',
    `### [${scPK}] — First Draft Manuscript`,
    '',
    trimmedDraft || '[Begin prose draft here.]',
    '',
    '---',
    '',
    '#### Post-Draft Diagnostic Audit (Level 5 Quality Control)',
    `- **Target Syntactic Register:** ${sc.syntactic_register || stageRule.syntacticRegister}`,
    '- **Action-Only Strip Test:** [ ] PASS | [ ] REVISE',
    '- **Syntactic Unmasking Calibration:** [ ] PASS | [ ] REVISE',
    '- **Speculation Boundary Audit:** [ ] PASS | [ ] REVISE'
  ].join('\n');
}

export function compileSceneAIPacket(db, scPK) {
  if (typeof db.compileSceneAIPacket === 'function') {
    return db.compileSceneAIPacket(scPK);
  }
  throw new Error('StoryDB instance is missing compileSceneAIPacket(scPK).');
}

export function renderTimelineSpineMarkdown(db) {
  const novelEntry = Object.entries(db.state.novel || {})[0];
  const title = novelEntry?.[1]?.title || 'Untitled Story';
  const span = novelEntry?.[1]?.total_active_span || '';
  const rows = db.getSortedTimeline();

  const lines = [
    '---',
    'level: 0',
    'phase: Foundation Spine — Overarching Timeline ("The Climb")',
    `project_title: ${yamlStr(title)}`,
    'framework: "The Signal-to-Source Architecture"',
    `version: ${yamlStr(db.state.schema_version || '2.1')}`,
    `total_active_span: ${yamlStr(span)}`,
    '---',
    '',
    `### Foundation Spine: Overarching Timeline — ${title}`,
    '',
    '| Slot ID | Climb Checkpoint | Story Clock | Elapsed Window | Protagonist Track | Antagonist Track | System Pulse |',
    '| ------ | ------ | ------ | ------ | ------ | ------ | ------ |'
  ];

  for (const slot of rows) {
    lines.push(
      `| **${slot.pk}** | ${slot.climb_checkpoint || ''} | ${slot.story_clock || slot.timeline_position || ''} | ${slot.elapsed_window || ''} | ${slot.protagonist_track || ''} | ${slot.antagonist_track || ''} | ${slot.system_pulse || ''} |`
    );
  }

  return lines.join('\n');
}

export function renderEvidenceMatrixMarkdown(db) {
  const novelEntry = Object.entries(db.state.novel || {})[0];
  const title = novelEntry?.[1]?.title || 'Untitled Story';
  const layerEntries = Object.entries(db.state.layers || {});

  const lines = [
    '---',
    'level: 3',
    'phase: Clue Engineering',
    `project_title: ${yamlStr(title)}`,
    'framework: "The Signal-to-Source Architecture"',
    `version: ${yamlStr(db.state.schema_version || '2.1')}`,
    '---',
    '',
    `### Level 3: Evidence & Clue Matrix — ${title}`,
    '',
    '| Clue ID | Target Scene | Loop ID | Domain | Visibility | Displacement (Objective) | Claim (Surface) |',
    '| ------ | ------ | ------ | ------ | ------ | ------ | ------ |'
  ];

  for (const [pk, lyr] of layerEntries) {
    lines.push(
      `| **${pk}** | ${lyr.target || ''} | ${lyr.loop_id || ''} | ${lyr.domain || ''} | ${lyr.visibility_scope || ''} | ${lyr.raw_displacement || lyr.description_detail || ''} | ${lyr.surface_claim || ''} |`
    );
  }

  return lines.join('\n');
}