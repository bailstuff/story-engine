# StoryEngine v1.1 — User Manual

StoryEngine is a zero-backend, browser-based relational story outliner and Markdown drafting environment. All application logic runs locally in your browser while your story data stays on your own disk in open, human-readable formats.

---

## 1. The Two-File Architecture

StoryEngine separates **structured story logic** from **manuscript prose** into two independent local files:

| File Type | Controlled By | What It Stores |
| :--- | :--- | :--- |
| **`story_state.json`** | Top-right **JSON** bar (`New`, `Open`, `Save`, `Save As`, `Export .md`) | All relational tables: Novel root (`NOV_`), Logic Blocks (`BLK_`), Timeline Slots (`TM_`), Rules (`RL_`), Characters (`CHAR_`), Acts (`ACT_`), Chapters (`CHP_`), Scenes (`SC_`), Scene Subs (`SUB_`), Beats (`BT_`), and Clues/Layers (`LYR_`). |
| **`draft.md` / `.nwd`** | **Manuscript (.md)** tab toolbar (`Open .md`, `Save .md`, `Save .md As`) | Plain-text Markdown prose, `novelWriter`-compatible metadata directives (`@tag:`, `@pov:`, `@char:`, `@location:`, `@plot:`, `@time:`), and `%` comments. |

> **Important:** Saving `story_state.json` does **not** save your `.md` manuscript, and saving `.md` does **not** save `story_state.json`. Always save both files before closing your browser tab if you edited both workspaces.

---

## 2. Recommended 5-Stage Story Workflow

### Stage 1: Set the Compass & Cast (`Tree & Editor`)
1. Select **`NOV_01`** at the top of the left hierarchy tree and enter your **Novel Summary / North Star** in **Description**.
2. Use **`+ Add Record...` → `Rule / Law (RL_)`** to define core story laws (cover constraints, tech rules, structural rules). Leave **Scope Target** set to `NOV_01` so those rules remain visible in the right-hand **Relational Context** inspector no matter which record you select later.
3. Use **`+ Add Record...` → `Character (CHAR_)`** to build out your cast profiles.

### Stage 2: Map Control Flow Before Hierarchy (`Blueprint / Flow`)
1. Open the **`Timeline Slots`** subtab (or click **`+ Timeline Slot`**) to create independent chronological anchors (`TM_01`, `TM_02`...) for backstory eras, dates, or timestamps without tying them to a single scene.
2. Switch to **`Logic Blocks`** and click **`+ Add Block`** (`BLK_01`, `BLK_02`...) to map cause-and-effect:
   * **Trigger (Input):** What event, anomaly, or action initiates the block.
   * **Friction / Constraint:** What rule, cover limitation, or adversary blocks the easy solution.
   * **State Change (Output):** What is permanently different once the block concludes.
3. Link each block to a `TM_` timeline slot and tag the participating `CHAR_` records.
4. Watch the right pane update live in **Visual Control Flow** mode, or switch to **Mermaid Markdown (.md)** to copy/download a portable `flowchart TD` diagram.

### Stage 3: Promote Blocks into the Story Tree (`Sync to Tree`)
1. Once a Logic Block's role in the story is clear, set its **Structural Identification** dropdown (`Act`, `Chapter`, `Scene`, `Scene Sub`, or `Beat`).
2. Leave **Parent Container** on `(Auto-resolve from flow)` to attach it automatically under the nearest preceding parent of the next tier up, or select a specific parent manually.
3. Click **`Promote to [Type]`**. StoryEngine mints the corresponding `ACT_`, `CHP_`, `SC_`, `SUB_`, or `BT_` primary key, copies your logic gate into its `Description`, and links the two records. Editing the block later changes the button to **`Update [PK]`** so you can push updates forward.

### Stage 4: Layer Clues, Beats & Audit Integrity (`Tree & Editor` + Reports)
1. In **`Tree & Editor`**, select any `SC_` scene and attach granular **`Beat (BT_)`** steps and **`Clue / Layer (LYR_)`** records (`Crumb`, `Clue`, `Red Herring`, `Foreshadowing`, `Payoff`), checking off which characters are aware of each clue.
2. Review your story across the three diagnostic tabs:
   * **Timeline:** View every `TM_` slot in chronological order alongside all blocks, scenes, beats, and clues linked to it.
   * **Clue & Layer Ledger:** Track every planted breadcrumb/clue and who knows about it.
   * **Rules & Audit:** Run automated integrity checks for broken foreign keys, missing character tags, or un-synced Blueprint blocks.

### Stage 5: Draft Prose with Live PK Resolution (`Manuscript (.md)`)
1. Open the **`Manuscript (.md)`** tab and load or start a `.md` / `.nwd` file.
2. Use the directive buttons (`@tag`, `@pov`, `@char`, `@loc`, `@plot`, `@time`, `%syn`) to tag sections with your JSON primary keys (for example, `@tag: SC_01` or `@time: TM_01`).
3. The right-hand preview pane resolves primary keys against your loaded `story_state.json` in real time while keeping your underlying text file 100% plain-text portable for `novelWriter` or any Markdown editor.

---

## 3. Field Conventions (`Description` vs. `Notes`)

* **Description (`description_detail`):** In-world canon, physical mechanics, plot summaries, and North Star premise. Included when clicking **`Export .md`** (Story Bible export).
* **Notes (`notes`):** Out-of-world authorial reminders, pacing goals, tone checks, and scaffolding ideas.

---

## 4. Saving, Backups & Portability

* **In-Place File Saving:** On Chromium browsers (Chrome, Edge, Brave) over `https://` or `http://localhost`, clicking **`Save`** or **`Save .md`** overwrites your bound local file directly after the initial permission prompt. Browsers without File System Access API support automatically fall back to standard file downloads.
* **Keep Story Data Out of Public Repos:** Host only the 5 application files (`index.html`, `styles.css`, `db.js`, `markdown.js`, `ui.js`) on GitHub Pages. Keep `story_state.json` and your `.md` drafts in a local folder backed up to your private cloud storage.
