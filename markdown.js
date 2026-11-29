export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function sanitizeMermaidText(str) {
  return String(str ?? '')
    .replace(/"/g, "'")
    .replace(/\r?\n/g, ' ')
    .trim();
}

export function generateMermaidFlowchart(db) {
  const blocks = db.getSortedBlocks();
  const timelines = db.getSortedTimeline();

  if (!blocks.length && !timelines.length) {
    return 'flowchart TD\n  EMPTY["No Logic Blocks or Timeline Slots defined yet."]';
  }

  const lines = ['flowchart TD'];

  if (timelines.length) {
    lines.push('  subgraph TIMELINE["Independent Timeline Anchors"]');
    for (const tm of timelines) {
      const pos = tm.timeline_position ? ` (${sanitizeMermaidText(tm.timeline_position)})` : '';
      const title = sanitizeMermaidText(tm.title || 'Timeline Slot');
      lines.push(`    ${tm.pk}(["${tm.pk}${pos}: ${title}"])`);
    }
    lines.push('  end');
    lines.push('');
  }

  for (const blk of blocks) {
    const typeTag = blk.structural_type && blk.structural_type !== 'Unassigned'
      ? ` [${blk.structural_type}${blk.linked_pk ? ' -> ' + blk.linked_pk : ''}]`
      : '';
    const header = `${blk.pk}${typeTag}: ${sanitizeMermaidText(blk.title || 'Logic Block')}`;
    const trig = blk.trigger_input ? `<br/>IN: ${sanitizeMermaidText(blk.trigger_input)}` : '';
    const fric = blk.friction_constraint ? `<br/>FRICTION: ${sanitizeMermaidText(blk.friction_constraint)}` : '';
    const out = blk.state_change ? `<br/>OUT: ${sanitizeMermaidText(blk.state_change)}` : '';
    lines.push(`  ${blk.pk}["${header}${trig}${fric}${out}"]`);
  }

  lines.push('');

  // Link Timeline anchors to Blocks
  for (const blk of blocks) {
    if (blk.timeline_tag && db.state.timeline?.[blk.timeline_tag]) {
      lines.push(`  ${blk.timeline_tag} -.-> ${blk.pk}`);
    }
  }

  // Sequential control-flow edges
  for (let i = 0; i < blocks.length - 1; i++) {
    lines.push(`  ${blocks[i].pk} --> ${blocks[i + 1].pk}`);
  }

  return lines.join('\n');
}

export function generateBlueprintMarkdown(db) {
  const novel = Object.values(db.state.novel)[0] || { title: 'Untitled Story', description_detail: '' };
  const blocks = db.getSortedBlocks();
  const timelines = db.getSortedTimeline();

  const out = [
    `# ${novel.title || 'Untitled Story'} — Control-Flow Blueprint`,
    '',
    novel.description_detail ? `> **North Star:** ${novel.description_detail}` : '',
    '',
    '## Visual Flow Diagram',
    '```mermaid',
    generateMermaidFlowchart(db),
    '```',
    ''
  ];

  if (timelines.length) {
    out.push('## Independent Timeline Slots (`TM_`)');
    for (const tm of timelines) {
      out.push(`* **${tm.pk}** ${tm.timeline_position ? `[${tm.timeline_position}] ` : ''}— **${tm.title}**`);
      if (tm.description_detail) out.push(`  * ${tm.description_detail}`);
    }
    out.push('');
  }

  out.push('## Logic Blocks (`BLK_`)');
  for (const blk of blocks) {
    const syncInfo = blk.linked_pk ? ` -> Synced: \`${blk.linked_pk}\`` : '';
    out.push(`### ${blk.pk}: ${blk.title || 'Untitled Block'} (${blk.structural_type}${syncInfo})`);
    if (blk.timeline_tag) out.push(`* **Timeline:** \`${blk.timeline_tag}\` (${db.getRecordLabel(blk.timeline_tag)})`);
    if (blk.character_tags?.length) out.push(`* **Characters:** ${blk.character_tags.join(', ')}`);
    if (blk.trigger_input) out.push(`* **Trigger (Input):** ${blk.trigger_input}`);
    if (blk.friction_constraint) out.push(`* **Friction / Constraint:** ${blk.friction_constraint}`);
    if (blk.state_change) out.push(`* **State Change (Output):** ${blk.state_change}`);
    if (blk.notes) out.push(`* **Notes:** ${blk.notes}`);
    out.push('');
  }

  return out.join('\n');
}

export function generateStoryBibleMarkdown(db) {
  const novelEntry = Object.entries(db.state.novel)[0];
  const novel = novelEntry ? novelEntry[1] : { title: 'Untitled Story', description_detail: '', notes: '' };

  const out = [
    `# ${novel.title || 'Untitled Story'} — Story Bible Export`,
    '',
    novel.description_detail ? `## Novel Summary / North Star\n${novel.description_detail}\n` : '',
    novel.notes ? `*Author Notes:* ${novel.notes}\n` : ''
  ];

  // Rules
  const rules = Object.entries(db.state.rules || {});
  if (rules.length) {
    out.push('## Story Rules & Laws');
    for (const [pk, r] of rules) {
      out.push(`* **${pk} — ${r.title}** (${r.category || 'General'} | Target: \`${r.target || 'Global'}\`)`);
      if (r.description_detail) out.push(`  * ${r.description_detail}`);
    }
    out.push('');
  }

  // Characters
  const chars = Object.entries(db.state.characters || {});
  if (chars.length) {
    out.push('## Characters');
    for (const [pk, c] of chars) {
      out.push(`### ${pk}: ${c.primary_alias_operational_name || c.legal_name || 'Unnamed'}`);
      if (c.legal_name) out.push(`* **Legal Name:** ${c.legal_name}`);
      if (c.role_archetype) out.push(`* **Role / Archetype:** ${c.role_archetype}`);
      if (c.public_occupation_cover_identity) out.push(`* **Cover Identity:** ${c.public_occupation_cover_identity}`);
      if (c.true_affiliation_faction) out.push(`* **True Affiliation:** ${c.true_affiliation_faction}`);
      if (c.back_story) out.push(`\n${c.back_story}\n`);
    }
  }

  // Timeline
  const timelines = db.getSortedTimeline();
  if (timelines.length) {
    out.push('## Independent Timeline');
    for (const tm of timelines) {
      out.push(`* **${tm.pk}** ${tm.timeline_position ? `(${tm.timeline_position}) ` : ''}— **${tm.title}**: ${tm.description_detail || ''}`);
    }
    out.push('');
  }

  // Blueprint
  if (Object.keys(db.state.blocks || {}).length) {
    out.push(generateBlueprintMarkdown(db));
  }

  // Hierarchy
  out.push('## Story Structure');
  for (const [actPK, act] of Object.entries(db.state.acts || {})) {
    out.push(`### ${actPK}: ${act.title}`);
    if (act.description_detail) out.push(`${act.description_detail}\n`);

    const chapters = Object.entries(db.state.chapters || {}).filter(([, c]) => c.target === actPK);
    for (const [chpPK, chp] of chapters) {
      out.push(`#### ${chpPK}: ${chp.title}`);
      if (chp.description_detail) out.push(`${chp.description_detail}\n`);

      const scenes = Object.entries(db.state.scenes || {}).filter(([, s]) => s.target === chpPK);
      for (const [scPK, sc] of scenes) {
        out.push(`* **${scPK}: ${sc.title}**`);
        if (sc.description_detail) out.push(`  * ${sc.description_detail}`);
      }
      out.push('');
    }
  }

  return out.join('\n');
}

export function renderManuscriptPreview(rawText, db) {
  if (!rawText || !rawText.trim()) {
    return '<p style="color: var(--text-dim);">Start typing Markdown prose or novelWriter directives on the left to see a live preview...</p>';
  }

  const lines = rawText.split(/\r?\n/);
  const html = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      html.push('<div style="height: 8px;"></div>');
      continue;
    }

    if (trimmed.startsWith('### ')) {
      html.push(`<h3>${escapeHtml(trimmed.slice(4))}</h3>`);
    } else if (trimmed.startsWith('## ')) {
      html.push(`<h2>${escapeHtml(trimmed.slice(3))}</h2>`);
    } else if (trimmed.startsWith('# ')) {
      html.push(`<h1>${escapeHtml(trimmed.slice(2))}</h1>`);
    } else if (trimmed.startsWith('@')) {
      const colonIdx = trimmed.indexOf(':');
      if (colonIdx !== -1) {
        const key = trimmed.slice(0, colonIdx + 1);
        const valRaw = trimmed.slice(colonIdx + 1).trim();
        const tokens = valRaw.split(',').map((t) => t.trim()).filter(Boolean);
        const resolved = tokens.map((tok) => {
          const found = db.findRecordByPK(tok);
          return found ? `${tok} (${db.getRecordLabel(tok).split(': ').slice(1).join(': ')})` : tok;
        });
        html.push(
          `<span class="ms-directive-pill"><strong>${escapeHtml(key)}</strong> ${escapeHtml(resolved.join(', '))}</span>`
        );
      } else {
        html.push(`<span class="ms-directive-pill">${escapeHtml(trimmed)}</span>`);
      }
    } else if (trimmed.startsWith('%')) {
      html.push(`<div class="ms-comment-block">${escapeHtml(trimmed)}</div>`);
    } else {
      html.push(`<p>${escapeHtml(line)}</p>`);
    }
  }

  return html.join('\n');
}
