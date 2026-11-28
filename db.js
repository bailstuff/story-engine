export const SCHEMA_RULES = {
  novel:      { prefix: "NOV",  label: "Novel",      parentTables: [] },
  characters: { prefix: "CHAR", label: "Character",  parentTables: [] },
  acts:       { prefix: "ACT",  label: "Act",        parentTables: ["novel"] },
  chapters:   { prefix: "CHP",  label: "Chapter",    parentTables: ["acts"] },
  scenes:     { prefix: "SC",   label: "Scene",      parentTables: ["chapters"] },
  scene_subs: { prefix: "SUB",  label: "Scene Sub",  parentTables: ["scenes"] },
  beats:      { prefix: "BT",   label: "Beat",       parentTables: ["scenes", "scene_subs"] },
  layers:     { prefix: "LYR",  label: "Layer",      parentTables: ["scenes", "scene_subs"] },
  timeline:   { prefix: "TM",   label: "Timeline",   parentTables: ["acts", "chapters", "scenes", "beats", "layers"] },
  rules:      { prefix: "RL",   label: "Rule",       parentTables: ["novel", "characters", "acts", "chapters", "scenes", "scene_subs", "beats", "layers"] }
};

export function createEmptyState() {
  const now = new Date().toISOString();
  return {
    schema_version: "1.1",
    novel: {
      NOV_01: {
        timestamp: now,
        title: "Untitled Novel",
        notes: "",
        description_detail: ""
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
    rules: {}
  };
}

export class StoryDB {
  constructor(state = createEmptyState()) {
    this.state = this.normalizeState(state);
    this.fileHandle = null;
  }

  normalizeState(raw) {
    const base = createEmptyState();
    for (const table of Object.keys(SCHEMA_RULES)) {
      base[table] = raw[table] && typeof raw[table] === "object" ? raw[table] : {};
    }
    if (raw.schema_version) base.schema_version = raw.schema_version;
    return base;
  }

  pkExistsGlobally(pk) {
    return Object.keys(SCHEMA_RULES).some(tbl => Object.hasOwn(this.state[tbl], pk));
  }

  findTableForPK(pk) {
    return Object.keys(SCHEMA_RULES).find(tbl => Object.hasOwn(this.state[tbl], pk)) || null;
  }

  mintPK(prefix) {
    let i = 1;
    let candidate = `${prefix}_${String(i).padStart(2, "0")}`;
    while (this.pkExistsGlobally(candidate)) {
      i++;
      candidate = `${prefix}_${String(i).padStart(2, "0")}`;
    }
    return candidate;
  }

  validateFK(fkValue, allowedTables) {
    if (!fkValue) return false;
    return allowedTables.some(tbl => Object.hasOwn(this.state[tbl], fkValue));
  }

  getValidParents(table) {
    const allowed = SCHEMA_RULES[table]?.parentTables || [];
    const options = [];
    for (const tbl of allowed) {
      for (const [pk, row] of Object.entries(this.state[tbl])) {
        const label = row.title || row.primary_alias_operational_name || row.legal_name || pk;
        options.push({ pk, table: tbl, label: `${pk} — ${label}` });
      }
    }
    return options;
  }

  defaultPayload(table) {
    const parents = this.getValidParents(table);
    const defaultTarget = parents[0]?.pk || "";
    const base = { timestamp: new Date().toISOString(), title: "", notes: "", description_detail: "" };

    switch (table) {
      case "characters":
        return {
          timestamp: base.timestamp,
          legal_name: "",
          primary_alias_operational_name: "",
          callsigns_handles: "",
          role_archetype: "",
          public_occupation_cover_identity: "",
          true_affiliation_faction: "",
          age_dob: "",
          education_credentials: "",
          back_story: "",
          heritage_ethnicity: "",
          skin_tone: "",
          hair: "",
          eyes: "",
          build_height: "",
          default_facial_expression_demeanor: "",
          distinguishing_marks_scars_tells: "",
          wardrobe_public_cover: "",
          wardrobe_operational_tactical: "",
          notes: ""
        };
      case "scenes":
        return { ...base, target: defaultTarget, scene_number: Object.keys(this.state.scenes).length + 1, character_tags: [] };
      case "beats":
        return { ...base, target: defaultTarget, order: Object.keys(this.state.beats).length + 1, character_tags: [] };
      case "layers":
        return { ...base, target: defaultTarget, beat_tag: "", type: "Crumb", order: Object.keys(this.state.layers).length + 1, character_tags_aware: [] };
      case "timeline":
        return { ...base, target: defaultTarget, timeline_position: "Day 01 - 08:00", sort_index: (Object.keys(this.state.timeline).length + 1) * 100 };
      case "rules":
        return { ...base, target: defaultTarget || "NOV_01", category: "Operational" };
      default:
        return { ...base, target: defaultTarget };
    }
  }

  insert(table, customRow = null) {
    const rule = SCHEMA_RULES[table];
    if (!rule) throw new Error(`Unknown table: ${table}`);
    const row = customRow || this.defaultPayload(table);

    if (rule.parentTables.length > 0 && !this.validateFK(row.target, rule.parentTables)) {
      throw new Error(`Cannot create ${rule.label}: create a valid parent (${rule.parentTables.join(" or ")}) first.`);
    }

    const pk = this.mintPK(rule.prefix);
    this.state[table][pk] = row;
    return pk;
  }

  update(table, pk, updatedFields) {
    const rule = SCHEMA_RULES[table];
    if (!Object.hasOwn(this.state[table], pk)) throw new Error(`PK ${pk} not found in ${table}`);
    if (rule.parentTables.length > 0 && updatedFields.target && !this.validateFK(updatedFields.target, rule.parentTables)) {
      throw new Error(`Invalid Foreign Key target: ${updatedFields.target}`);
    }
    this.state[table][pk] = {
      ...this.state[table][pk],
      ...updatedFields,
      timestamp: new Date().toISOString()
    };
  }

  renamePK(table, oldPK, newPKRaw) {
    const newPK = newPKRaw.trim().toUpperCase();
    if (!newPK || newPK === oldPK) return oldPK;
    if (this.pkExistsGlobally(newPK)) throw new Error(`Primary Key "${newPK}" already exists.`);

    this.state[table][newPK] = this.state[table][oldPK];
    delete this.state[table][oldPK];

    for (const tbl of Object.keys(SCHEMA_RULES)) {
      for (const row of Object.values(this.state[tbl])) {
        if (row.target === oldPK) row.target = newPK;
        if (row.beat_tag === oldPK) row.beat_tag = newPK;
        if (Array.isArray(row.character_tags)) {
          row.character_tags = row.character_tags.map(id => (id === oldPK ? newPK : id));
        }
        if (Array.isArray(row.character_tags_aware)) {
          row.character_tags_aware = row.character_tags_aware.map(id => (id === oldPK ? newPK : id));
        }
      }
    }
    return newPK;
  }

  deletePK(table, pk) {
    if (table === "novel" && pk === "NOV_01") throw new Error("Cannot delete root NOV_01.");
    const dependents = this.findDependents(pk);
    if (dependents.length > 0) {
      throw new Error(`ON DELETE RESTRICT: ${pk} is referenced by ${dependents.map(d => d.pk).join(", ")}.`);
    }
    delete this.state[table][pk];
  }

  findDependents(pk) {
    const hits = [];
    for (const [tbl, rows] of Object.entries(this.state)) {
      if (tbl === "schema_version") continue;
      for (const [childPK, row] of Object.entries(rows)) {
        if (row.target === pk || row.beat_tag === pk) {
          hits.push({ table: tbl, pk: childPK, row });
        }
      }
    }
    return hits;
  }

  auditIntegrity() {
    const issues = [];
    for (const [tbl, rule] of Object.entries(SCHEMA_RULES)) {
      for (const [pk, row] of Object.entries(this.state[tbl])) {
        if (rule.parentTables.length > 0 && !this.validateFK(row.target, rule.parentTables)) {
          issues.push({ table: tbl, pk, issue: `Broken target FK "${row.target}"` });
        }
        if (row.beat_tag && !this.validateFK(row.beat_tag, ["beats"])) {
          issues.push({ table: tbl, pk, issue: `Broken beat_tag FK "${row.beat_tag}"` });
        }
      }
    }
    return issues;
  }

  exportMarkdown() {
    const lines = [];
    const novel = this.state.novel.NOV_01 || { title: "Untitled Novel" };
    lines.push(`# ${novel.title} (NOV_01)`, "");
    if (novel.notes) lines.push(`> ${novel.notes}`, "");
    if (novel.description_detail) lines.push(novel.description_detail, "");

    lines.push("## Characters", "");
    for (const [pk, c] of Object.entries(this.state.characters)) {
      lines.push(`### ${pk}: ${c.primary_alias_operational_name || c.legal_name || "Unnamed"}`);
      lines.push(`- **Legal Name:** ${c.legal_name} | **Alias:** ${c.primary_alias_operational_name}`);
      lines.push(`- **Cover:** ${c.public_occupation_cover_identity} | **Affiliation:** ${c.true_affiliation_faction}`);
      if (c.back_story) lines.push(`- **Backstory:** ${c.back_story}`);
      lines.push("");
    }

    lines.push("## Active Rules", "");
    for (const [pk, r] of Object.entries(this.state.rules)) {
      lines.push(`- **[${pk}] (${r.category} -> ${r.target}) ${r.title}:** ${r.description_detail || r.notes}`);
    }
    lines.push("", "## Structural Outline", "");

    for (const [actPK, act] of Object.entries(this.state.acts)) {
      lines.push(`### ${actPK}: ${act.title}`);
      const chapters = Object.entries(this.state.chapters).filter(([, ch]) => ch.target === actPK);
      for (const [chPK, ch] of chapters) {
        lines.push(`#### ${chPK}: ${ch.title}`);
        const scenes = Object.entries(this.state.scenes)
          .filter(([, sc]) => sc.target === chPK)
          .sort((a, b) => (a[1].scene_number || 0) - (b[1].scene_number || 0));
        for (const [scPK, sc] of scenes) {
          lines.push(`##### ${scPK} (Scene ${sc.scene_number}): ${sc.title}`);
          if (sc.description_detail) lines.push(sc.description_detail, "");
          const beats = Object.entries(this.state.beats)
            .filter(([, b]) => b.target === scPK)
            .sort((a, b) => (a[1].order || 0) - (b[1].order || 0));
          for (const [btPK, bt] of beats) {
            lines.push(`- **Beat ${bt.order} (${btPK}):** ${bt.title} — ${bt.description_detail || bt.notes}`);
          }
          const layers = Object.entries(this.state.layers)
            .filter(([, l]) => l.target === scPK)
            .sort((a, b) => (a[1].order || 0) - (b[1].order || 0));
          for (const [lyPK, ly] of layers) {
            lines.push(`- *Layer [${ly.type}] (${lyPK}):* ${ly.title} — ${ly.description_detail || ly.notes}`);
          }
          lines.push("");
        }
      }
    }
    return lines.join("\n");
  }

  async openFromDisk() {
    if ("showOpenFilePicker" in window) {
      [this.fileHandle] = await window.showOpenFilePicker({
        types: [{ description: "Story State JSON", accept: { "application/json": [".json"] } }]
      });
      const file = await this.fileHandle.getFile();
      this.state = this.normalizeState(JSON.parse(await file.text()));
      return;
    }
    return new Promise((resolve, reject) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".json";
      input.onchange = async (e) => {
        try {
          const text = await e.target.files[0].text();
          this.state = this.normalizeState(JSON.parse(text));
          resolve();
        } catch (err) {
          reject(err);
        }
      };
      input.click();
    });
  }

async saveToDisk(forceSaveAs = false, customFilename = "story_state.json") {
    const json = JSON.stringify(this.state, null, 2);

    // 1. Desktop Chromium (Windows, Linux, ChromeOS): bind or re-bind file handle
    if ("showSaveFilePicker" in window) {
      if (!this.fileHandle || forceSaveAs) {
        this.fileHandle = await window.showSaveFilePicker({
          suggestedName: customFilename,
          types: [{ description: "Story State JSON", accept: { "application/json": [".json"] } }]
        });
      }
      const writable = await this.fileHandle.createWritable();
      await writable.write(json);
      await writable.close();
      return this.fileHandle.name;
    }

    // 2. Android / Firefox fallback: prompt for filename on Save As
    let filename = customFilename;
    if (forceSaveAs) {
      const entered = prompt("Save local JSON as:", customFilename);
      if (!entered) return null;
      filename = entered.endsWith(".json") ? entered : `${entered}.json`;
    }

    const blob = new Blob([json], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    return filename;
  }
}
