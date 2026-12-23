
# RealmWeaver User Guide

<p align="center">
  <img src="../public/favicon.svg" alt="RealmWeaver Logo" width="96">
</p>

<h3 align="center">Your AI-powered companion for crafting unforgettable campaigns.</h3>

---

## Table of Contents

1. [Getting Started](#getting-started)
2. [Campaign Management](#campaign-management)
3. [Building Your World](#building-your-world)
4. [Session Prep](#session-prep)
5. [Running a Session](#running-a-session)
6. [After the Session](#after-the-session)
7. [Advanced Features](#advanced-features)
8. [Keyboard Shortcuts](#keyboard-shortcuts)
9. [DM Style Settings](#dm-style-settings)
10. [Mock Mode](#mock-mode)
11. [Import and Export](#import-and-export)

---

## Getting Started

### First Launch and the First Campaign Wizard

When you open RealmWeaver for the first time, you land on the **title page**. Click **"Build and run a campaign"** to begin. **"More ways to build"** holds the rest: start from a template, import a campaign you exported earlier, or **"Quick prep and play"**, which takes you straight to Tonight's Table. When you come back later, the title page offers the campaign you had open. After you name your world and write a brief setting description, the **First Campaign Wizard** launches automatically. This five-step guided setup walks you through:

1. **World Description** — refine your campaign's setting (at least a sentence or two works; more detail produces better AI output)
2. **Starting NPCs** — the AI generates a set of characters based on your setting; edit names, traits, and secrets before saving
3. **Starting Locations** — the AI proposes key places that fit your world; expand cards to add hidden details
4. **Starter Adventure** — a first adventure with scenes is generated and ready to customize
5. **Go** — all approved content is added to your campaign in one click

You can skip the wizard and build manually at any time by clicking **"Skip"**.

### Using a Demo Template

When creating a campaign, you can load one of four pre-built templates — **The Sunken Vault** (classic dungeon crawl), **The Crown Conspiracy** (political intrigue), **The Untamed Wilds** (sandbox exploration), or **The Festival of Shadows** (one-shot) — to see a fully populated campaign and explore how everything fits together before building your own.

Separately, the First Campaign Wizard's **"Try a Demo World"** button quick-fills the world-description field with the *Winter's Daughter* sample setting. That is a starting prompt, not a populated campaign — the AI then generates NPCs, locations and an adventure from it as usual.

### Interface Overview

RealmWeaver has three persistent areas:

- **Sidebar (left)** — your campaign's table of contents, organized by entity type. All entity sections start expanded so your content is immediately visible. Hover any category and click the **+** icon to create a new entity. After completing the First Campaign Wizard, all sections automatically expand to reveal the content that was just created.
- **Main workspace (center)** — shows dashboards, editors, generators, and tools depending on what is selected.
- **Header (top)** — the campaign menu (switch campaigns, create, import, export), global search, the save indicator, and quick access to the Continuity Checker, Evocation Wizard, World Simulation, Session Weaver (session prep), DM Coach, the keyboard shortcuts list, Display settings, and the Mock Mode toggle. On a phone the tools fold into two menus: the campaign's name, and **⋯**.

**Phones and tablets look different.** On a small or touch screen the app turns into an illustrated book on warm paper. A person or a place reads as a page: tap a line and press **Change** (or double-click it) to edit it where it stands. What you type is kept when you leave the line, and **Put it back** undoes it. Secrets stay covered until you open them, so you can hold the tablet at the table.

**Display settings** (the sliders icon) changes the page's light or dark, and the text size on this device.

**Every screen has its own address**, so Back, Forward, reload and bookmarks work.

### Button Visual Hierarchy

Buttons throughout RealmWeaver follow a consistent design system so you always know what a click will do:

- **Gold (primary)** — the main action on any panel or dialog (e.g., Generate, Add to Campaign, Save)
- **Gray (secondary)** — alternative or neutral actions alongside a primary button (e.g., Skip, Cancel, Back)
- **Ghost (subtle)** — low-emphasis actions that should not compete visually (e.g., inline edit toggles, expand/collapse controls)
- **Red (destructive)** — actions that delete or permanently remove data; these always require confirmation

---

## Campaign Management

### Creating and Switching Campaigns

Click the campaign title in the header. The menu switches straight to a recent campaign, creates or imports one, or opens **All Campaigns**, a view of everything you have.

### All Campaigns

All Campaigns shows your campaigns, the last one you opened first, each displaying entity counts, active plot count, last session date, and DM Style badge. Use the **search bar** at the top to filter campaigns by title or setting name — useful when you have many campaigns and want to jump to one quickly. **More actions** on a campaign holds duplicate, a second table and delete. From this view you can:

- Switch to any campaign with one click
- Duplicate a campaign (useful for branching what-if scenarios)
- **Start another table**: run the same campaign for a second group. It copies your world, adventures, plots, leads and planned sessions, and leaves behind what the first group did: played sessions, player characters, deaths, discoveries and plot countdowns. After that the two tables never affect each other
- Delete a campaign you no longer need

### Campaign Setting Editor

Found under **Setting** in the sidebar, this is where you configure your campaign's core properties:

- **Title** — your campaign's name
- **Setting Type** — choose **Custom** to write your own world description, or **Official** to pick a published setting (Forgotten Realms, Ravenloft, Eberron, DragonLance, etc.). Official settings make generators search for lore-accurate content.
- **World Setting Synopsis** — a free-form description of your world, its history, and current state. This text is the single most important input for AI consistency. Write two to five paragraphs for best results.
- **Writing Style Profile** — see [Style Matching](#style-matching) below.
- **Google Cloud API Key** — optional; enables real-time voice transcription in session logs.

### Saving, Backups, and Multiple Tabs

RealmWeaver saves continuously in the background. The **save indicator** sits in the header (hidden on very narrow screens) and shows one of four states:

| Indicator | Meaning |
|-----------|---------|
| **Saving...** (spinner) | A write is in flight |
| **Saved** | Everything is on disk. Hover the indicator to see the exact time of the last save |
| **Save Failed (Retry)** | The write failed. Click the indicator to retry immediately |
| **Saved (fallback storage)** | Your browser's localStorage is full, so the save was written to a fallback IndexedDB store instead. Your data is safe, but free up storage space to restore normal saving |

Saves are debounced — a burst of typing settles into one write — but a save is never delayed more than ten seconds, and any pending write is flushed when you close, reload, or switch away from the tab. Press **Ctrl+S** (**Cmd+S**) at any time to force a save.

Every save also rotates three recent backup snapshots. If RealmWeaver ever finds your saved data unreadable at startup, it loads the most recent intact backup and shows a **recovery notice** across the top of the app:

> Your saved campaign data couldn't be read and was recovered from a recent backup — a small amount of very recent work may be missing.

Click **Dismiss** once you have checked your campaign over.

**Working in two tabs at once.** If another browser tab writes campaign data while this tab has its own unsaved changes, RealmWeaver pauses autosave here and shows a conflict banner:

> This campaign was changed in another browser tab. Autosave is paused here until you choose which copy to keep.

You get two choices, and autosave resumes as soon as you pick one:

- **Reload other tab's version** — discard this tab's in-memory copy and adopt the saved snapshot the other tab wrote
- **Keep mine** — force this tab's copy over the other tab's, overwriting it

Neither choice merges the two copies. If you are unsure which is newer, export a JSON backup from one tab before deciding.

---

## Building Your World

### How a Campaign Fits Together

You don't need to know anything about data modeling to use RealmWeaver — the app thinks about your campaign the same way you already talk about it. Everything you create lives in one of three layers:

- **The world** — the setting you build: characters, places, organizations, objects, and lore.
- **The story** — what you plan to happen: adventures broken into scenes, ongoing plot threads, and the secrets you're waiting to reveal.
- **The table** — what actually happens: session plans and logs, your players' characters, live combat, and quick notes.

Every connection in RealmWeaver reads as a plain sentence — *a scene takes place at a location; a faction is led by an NPC*. Here is each layer in those terms. Every one of these connections is optional: a lone NPC with no faction is perfectly valid, and nothing breaks if you skip a link. One more thing worth knowing before you read: every type keeps one accent color everywhere in the app — dashboards, search results, the relationship graph — so once you know that NPCs are amber and locations are emerald, you can read any screen at a glance.

**The world — the setting you build**

- **NPCs** *(amber)* — everyone your players might meet. Find them under **NPCs** in the sidebar.
  - An NPC *belongs to* a faction.
  - An NPC *has named relationships* with other NPCs and player characters — "rival", "mentor", "family".
  - An NPC *keeps a history* of what has happened to them, session by session.
- **Locations** *(emerald)* — the places. Find them under **Locations**.
  - A location *sits inside* a bigger location — "The Crypt" inside "The Ruined Monastery" inside "The Ashen Vale".
  - A location *connects to* other locations, and *is controlled by* a faction.
  - A location *holds* points of interest and hidden loot.
- **Factions** *(violet)* — organizations with shared goals. Find them under **Factions**.
  - A faction *has members* and *is led by* an NPC.
  - A faction *keeps its headquarters at* a location, and *controls* territory.
- **Items** *(sky)* — treasures, artifacts, and key props, under **Items**. An item points at nothing — the rest of your world points at it: mention an item in lore, a plot, or a secret to weave it into the story.
- **Lorebook Articles** *(cyan)* — your world encyclopedia: lore, history, cosmology. Find them under **Lorebook**.
  - An article *nests under* a parent article, building a tree.
  - An article *can reference* anything else in your campaign.

**The story — what you plan to happen**

- **Adventures** *(orange)* — story arcs with a hook, a theme, and a level. Find them under **Adventures**.
  - An adventure *contains* an ordered list of scenes.
- **Scenes** *(blue)* — your prep unit for one moment of play: combat, social, exploration, or puzzle. They live inside their adventure in the sidebar.
  - A scene *takes place at* a location and *features* NPCs.
  - A scene *carries* read-aloud text, private GM notes, skill checks, and rewards.
- **Plots** *(yellow)* — ongoing storyline threads, tracked as active, dormant, or resolved across sessions. Find them under **Plots**.
  - A plot *involves* anything in your world — NPCs, locations, factions, items.
- **Secrets** — what the players don't know yet: secrets, clues, revelations, and rumors. They live in the [Secrets & Clues Tracker](#secrets-and-clues-tracker).
  - A secret *concerns* the entities it is linked to — the NPC who holds it, the place where it is buried.
  - A secret *is learned* by the party, or by one character, when the moment comes. The session's log keeps the record.

**The table — what actually happened**

- **Session Logs** *(rose)* — one per game night. Find them under **Session Logs**; the [Session Prep Wizard](#session-prep-wizard) builds one, and the Session Runner runs it.
  - Before play, a session *plans* the scenes, NPCs, and locations you expect to use.
  - During play, its running log *records* events as they happen.
  - After play, it *keeps* the recap and loose ends, and *records how each plot moved* — advanced, stalled, or unchanged.
- **Player Characters** *(teal)* — your players' heroes, under **Player Characters**. Like items, they point at nothing — the rest of the world *points at them*: NPC relationships, session plans, mentions.
- **Live combat** — initiative and HP for the current fight, in the [Combat Tracker](#combat-tracker). A combat *scene* is your prep; the live fight is its own thing at the table, and when the session ends it *is archived into* that session's log.
- **Notes** *(slate)* — quick freeform thoughts, under **Notes**. Deliberately connected to nothing, so you can jot without filing.

Two things are worth knowing about how the layers behave:

- **Connections maintain themselves.** Assign an NPC to a faction and the faction's member list updates too; type an `@`-mention in any description and both entities remember it; delete anything and every reference to it is cleaned up automatically (see [Linking Entities](#linking-entities)).
- **Player choices aren't pre-scripted.** RealmWeaver doesn't ask you to author branching decision trees. You prep scenes and secrets, your players do something unexpected at the table, and the running log and Session End Wizard *record* what actually happened — the world updates to match reality, not the other way around.

**A build order that works** (start anywhere — this is a well-worn path, not a rule):

1. **Set the stage** — create the campaign and write a world synopsis in the Campaign Setting Editor.
2. **Sketch the world** — a handful of NPCs, locations, and factions; link them as you go.
3. **Plan the story** — create an Adventure, then break it into ordered Scenes.
4. **Open plot threads** — add Plots for the storylines you want to track, linked to the entities they involve.
5. **Plant secrets and clues** — in the Secrets & Clues Tracker, write down what's hidden and connect each entry to who or where it lives.
6. **Prep the session** — the Session Prep Wizard turns your scenes, cast, and plots into a plan.
7. **Play, then close the loop** — run the session with the Session Runner, and let the Session End Wizard capture the recap, loose ends, and plot progress that feed your next prep.

Prefer a visual tour? The [campaign model walkthrough](architecture/campaign-model-walkthrough.html) covers this same picture as an interactive page — a clickable map of all twelve types with one example story running through it (open it in a browser).

### Entity Types

RealmWeaver organizes campaign content into these entity types, all accessible from the sidebar:

| Type | What it covers |
|------|---------------|
| **NPCs** | Characters — allies, villains, shopkeepers, anyone the players might meet |
| **Locations** | Places — cities, dungeons, taverns, regions; can be nested in hierarchies |
| **Factions** | Organizations, guilds, cults, governments, any group with shared goals |
| **Items** | Artifacts, weapons, treasures, key props |
| **Adventures** | Story arcs that contain ordered scenes |
| **Scenes** | Individual encounters, set pieces, or story beats within an adventure |
| **Lorebook Articles** | Lore entries, historical records, religion, culture, world encyclopedia |
| **Session Logs** | Records of past, present, and future game sessions |
| **Player Characters** | Your players' characters, imported or entered manually |
| **Plots** | Ongoing storyline threads tracked across sessions |
| **Notes** | Quick freeform notes that do not fit other categories |

### Two Ways to Create Entities

Press **Create** on any collection to open its creation workspace. It offers two modes, and switching between them keeps what you typed:

**Quick generation (Prompt + Structured Inputs)**
Write a description of what you want in the prompt field. Use **prompt chips** — quick-select buttons like "A mysterious merchant" or "A guard captain with a secret" — to fill the field instantly. Click **Create** and the AI generates a fully detailed entity using your world setting and existing campaign content as context.

**Chat draft**
The workspace opens here. Talk with the AI conversationally. Describe what you have in mind, ask for changes, and iterate until the entity feels right. The AI builds a live draft in the right panel as you chat. When satisfied, click **Add to Campaign**.

### Editing Entities

Click any entity in the sidebar to open its editor. Every field is editable. Look for the **sparkle icon** next to text fields — clicking it asks the AI to generate or rewrite that specific field using the entity's other information as context.

Edits save themselves as you type. In the NPC, Location, Faction, Article, and Plot editors, the rich `@`-mention fields settle a moment after you stop typing, and anything still in flight is written out the instant you click away to another entity — so jumping straight from one NPC to the next never strands a half-typed paragraph on the wrong character.

**Location Aspects.** Every location editor has a compact **Aspects** section above the main description — two or three short, sensory one-liners ("Cold mist beads on every surface," "A draft hums one low note through the cracks") you can read straight to the table without reaching for a full paragraph. Type one and press Enter to add it, or click **Suggest aspects** to have the AI propose some from the location's existing name and description — no prompt to write. Remove any aspect with its × button. Newly generated locations arrive with aspects already written. Aspects are entirely optional; a location with none behaves exactly like one always did, and when a location is on stage in the Session Runner its aspects sit at the top of its card.

**What This Player Wants More Of.** Open a player character and you'll find one small optional field for the *player*, not the character: jot down what you've noticed this player wants more of, one line each, in your own words — "wants more tactical combat," "came for the mystery." It's never required and never flagged as missing. The DM Coach's **Ask the Table** questions lean on it when it's there, and the AI's campaign context carries it into generation.

**Names, tags and pictures.** Characters, places, factions, items and articles can carry **other names** — nicknames and titles that linking and search recognise like the real one. NPCs and player characters can have a portrait; it is shrunk and kept inside the campaign, so it travels with an export.

**Is this NPC still alive?** The NPC editor records whether someone is alive, dead, undead or missing. Left blank, nothing is claimed either way.

**Stat blocks.** The **Stats & Combat** tab holds a full 5.5e stat block: AC, HP, speed, traits, actions, bonus actions, reactions, legendary and lair actions. Paste or type it, or ask the AI for a draft from what you already wrote. A **tactics brief** says what this creature opens with, when it runs, and what it never does. Mark a monster you reuse as a **creature record** and the **Bestiary** filter on the NPCs page lists it.

**Items with rules.** An item can say who carries it or where it rests, whether it is attuned, and its 5.5e mechanics: bonuses, charges and how they come back, spells and abilities. Paste the rules text and the AI can fill the fields for you to check.

**Battlefields.** A location's **Battlefield** tab lists its zones, which ones touch, and whose lair it is.

**Prepared fights.** A scene's **Encounter** tab holds the fight you expect there: the groups and which side they are on, what is at stake, the phases that change it, and a few twists. See [Combat Tracker](#combat-tracker) for bringing it to the table.

### Player Characters

Add a hero from **The Party** in whichever way is quickest:

- **D&D Beyond link** — paste the link to a public character. Realmweaver reads it on your computer, with no AI, and shows a preview before anything is saved. If the link does not work, paste or open the character's JSON instead.
- **PDF** — a D&D Beyond PDF is read line by line with no AI, and you review what was placed and what was not. Any other sheet can go through the AI reader. Reading a PDF without AI needs the free `pdftotext` program (see the README).
- **Another campaign** — copy a hero you already have. **Character library** on The Party shows every character in every campaign; the original sheet stays as it is.
- **New sheet or Quick Add** — start a sheet from ability scores, or note a name, class and level and fill the rest in later.

A 5.5e character opens as a full sheet: numbers, proficiencies, features, spells and slots, inventory, custom counters and story, with a list of decisions the sheet still needs. When a player levels up, **re-import** their sheet: you see what changed and choose what to keep. Kids on Bikes, Draw Steel and Blades in the Dark have their own sheets with their own dice and resources.

The **Story** tab holds bonds, ideals, flaws, backstory and the character's ties to people and places in your campaign.

### Plot Pressure: Clocks and "If Ignored"

Open a plot and you'll find a **Pressure** block. Two optional things live there:

- **What happens if the party ignores this?** — the plot's own next move, written as one or two sentences. It shows up in the Session Runner's plot panel and on Tonight's Table, and the AI reads it when it improvises, so the world can move without you scripting a branch.
- **Countdown clock** — pick 4, 6 or 8 segments and fill them as the fiction says time passed: **Tick** in the editor or in the Session Runner's plot panel (each tick lands in the running log), or click a pip directly. When the clock runs out the move above is due — the Continuity Checker mentions it as a plain note, never a warning. Reset the clock or resolve the plot when the world has made its move.

Nothing here ticks by itself, and a plot with no clock is exactly as valid as one with a clock — this is a tool for the DM who wants the world to push back, not a chore.

### Linking Entities

Connections make your world feel alive and improve AI generation quality:

- **NPCs to Factions** — assign an NPC to a faction in the NPC editor; both sides update automatically
- **Locations to Locations** — set a parent location to build hierarchies (e.g., "The Dragon's Lair" inside "Volcanic Peaks"); cycle detection prevents invalid nesting
- **Scenes to NPCs and Locations** — link a scene to the characters and places it involves
- **Suggested links** — while you write or generate a scene, Realmweaver points out names it recognises and offers to link them. Nothing is linked until you tick it, and a name two records share is never guessed
- **Articles to Entities** — reference any number of NPCs, locations, or factions from a lore article

When you delete an entity, all references to it across your campaign are automatically removed.

### Deleting Adventures

To delete an adventure, open it in the editor and use the **Delete** button. Deleting an adventure also removes all its scenes and cleans up any references to those scenes elsewhere in your campaign.

### Adventures and Scenes

An **Adventure** is a folder containing an ordered sequence of **Scenes**. Create an adventure first, then add scenes to it. Each generated scene includes:

- **Read-Aloud Text** — descriptive prose ready to read directly to your players, with a copy button
- **GM Notes** — private notes on goals, motivations, and outcomes
- **Skill Checks** — relevant checks and DCs
- **Rewards** — loot, gold, or story payoffs

**Add a saved module** on the Adventures page brings an adventure over from another campaign, with the people, places, plots and leads its scenes rely on. You see the list first, and the copies are fresh and unplayed.

Drag and drop scenes in the sidebar to reorder them. Open an adventure and click the **Prep Document** tab to compile the entire adventure into a clean, printable markdown document that includes linked NPCs, locations, and scenes.

### Backlinks Panel

The **Backlinks Panel** appears in entity editors and shows every other entity in your campaign that references the current one. The collapsed header displays a count at a glance (for example, "Referenced By (3)"), so you can quickly see how connected an entity is without opening the panel. Expand it to see the full list and click any entry to navigate there directly.

Backlinks cover structural links (faction membership, scene casts, location hierarchy, article references) *and* `@`-mentions typed into any entity's text — NPCs, locations, factions, articles, plots, and scenes are all scanned as mention sources. Session logs, player characters, and notes get backlinks too: opening a player character shows the articles, plots, and NPC relationships that point at them.

### Entity History and Versions

NPCs, Locations, and several other entity types maintain a version history. Use the **History** panel in the editor to see previous versions and restore earlier drafts if an AI-assist edit went in the wrong direction.

### Lorebook Articles

The Lorebook is your campaign encyclopedia. Articles are ideal for historical events, religious pantheons, cultural practices, magical systems, and legends. The AI reads Lorebook content when generating new entities, so well-written articles improve consistency across your whole world. Articles support nested organization in the sidebar as a tree structure.

---

## Session Prep

### Tonight's Table

**Tonight's Table** sits at the top of the sidebar and answers one question: what matters tonight. It reads what you have already written, so there is nothing to keep up to date.

- **Previously on** — the recap and loose ends from your last completed session, in the words you wrote them.
- **Open threads** — your active plot threads, stalest first, each labelled with how many sessions have passed since one moved it forward. A thread nobody has touched in four sessions sits at the top.
- **Who's been offstage** — your cast ranked by how long since the table saw them. An NPC counts as on stage when the running log tags them, when a session plans them, or when a planned scene features them.
- **Spotlight** — your players' characters, quietest first: who has not been named in a running-log note for the longest. It reads the notes you already take (a character counts as in the spotlight when a note names them, or tags them), so a character called only by a nickname the log never spells out will read as quiet — write the name once and it catches up.
- **Loaded guns** — leads the party has not learned yet that concern someone or somewhere the next session already plans to visit, or that was on stage last time.

Open threads also show a plot's **countdown clock** when it has one, "Time's up" once it has run out, and the plot's **If ignored** move — see [Plot Pressure](#plot-pressure-clocks-and-if-ignored).

Two buttons: **Prep tonight's session** opens the Session Prep Wizard from here, and **Just start playing** skips prep entirely — it opens a freeform session and drops you straight into the Session Runner with an empty Stage. Click any thread or name to go straight to it.

Tonight's Table also keeps your campaign's **Moments** — every running-log entry you starred during play, gathered chronologically across all your sessions. Star the natural 20 at the worst time or the betrayal nobody saw coming, and it lands here; click any moment to revisit its session.

### Session Prep Wizard

Open the **Session Weaver** from the header (or start a session directly from a Session Log). The wizard walks you through five steps:

1. **Adventure** — choose which adventure you are running, or run a session without an adventure
2. **Scenes** — select which scenes from the adventure to include; planned and in-progress scenes are pre-checked
3. **NPCs and Locations** — the wizard automatically pulls NPCs and locations linked to your selected scenes; add or remove extras with a search filter
4. **Plot Threads** — select which active plots are in play this session
5. **Go Live** — set a session title and write optional prep notes, then launch the Session Runner, or **save a draft** and come back to it

Loose ends from last session are offered at the start so you can carry the ones you want into tonight. If you try to leave with unsaved prep, the wizard asks first.

If no adventure is selected, the scenes and entities steps are skipped automatically.

Would rather prep light? Toggle **Lazy prep** on the first step and the wizard trades those middle steps for three quick moves: write a strong start — the first thing you'll say when the session starts — list a few beats for what might happen, and take a glance at **Leads for tonight**, the clues and secrets the party has not learned. You can jot a new clue there; one tied to nothing sits under **For any scene**. It works alongside whichever adventure you picked, so the cast and places you would have gathered anyway are still there for that glance, then you go live the same way.

Don't want to write the strong start cold? Wherever the wizard asks how you are opening tonight — the lazy path's Strong Start step, or the cold-open card on the standard path's Go Live step — a row of style chips drafts it for you, in your campaign's own voice. **Draft it from last session** composes a short read-aloud "previously on…" from your last recap, loose ends, and starred moments; it appears once you have a finished session to draw on. **Drop into action** always works, even in your very first session — it drops the party straight into motion with no recap needed. **Reincorporate** builds the opener around one piece of your campaign's own history you haven't touched in a while, and only shows up when there is something to spend. Each fills the strong-start field as a draft — edit it freely, or pick another.

Stuck for beats? **Suggest a few** on the Beats step asks the AI for five or six possible scenes for tonight — each a one-line title with an optional hook — with nothing to type. They arrive checked; untick the ones you don't want and click **Add** to fold the rest into your beats, or **Discard** to throw the whole batch away without a trace.

On the **Review & Go Live** step, the **Lazy DM checklist** (collapsed until you open it) is a plain, judgment-free mirror of the eight-step Lazy Dungeon Master method — what you have for a strong start, scenes, secrets, locations, NPCs, and rewards, in one glance. It never turns red, never nags, and never blocks Go Live. With lazy prep on, the Strong Start, Beats, and Leads for tonight lines are links that jump straight back to that step.

### Preparing Without the Wizard

You can also prep manually:

- Create a **Session Log** and link it to an adventure
- Review your **adventures and scenes** in the editor
- Open the **Prep Document** in your adventure for a printable overview
- Check your **Plots** dashboard to review active storylines
- Use **DM Coach** for narration and improv practice

Or don't prep at all. **Start Now** on the Session Timeline (and **Just start playing** on Tonight's Table) opens a freeform session immediately — no adventure, no scenes, nothing planned. You set the stage as you go; see [The Stage](#the-stage) below. Prepped scenes stay on the shelf and can be pulled in at any moment.

---

## Running a Session

### Session Runner Layout

The Session Runner is a three-column live-game interface. It works with a full prepped scene list, a handful of beats, or nothing at all — the centre column is never empty.

- **Left column — Scenes** — tonight's scenes as a menu, not a track: click any scene to enter it, in any order. A scene you started and stepped out of shows as paused so you can come back to it; **Pull a scene from the shelf** adds any prepped scene from any adventure, and each scene's small **put back** control returns it to the shelf for another night. Beats, your spotlight strip, and last session's recap live here too.
- **Center column — the Stage and the active scene** — the Stage (where the party is, who is with them, what is happening) sits on top; the active scene's read-aloud text, GM notes, skill checks and rewards render below it when a scene is open, with **Done**, **Next Scene** and **Set Aside** controls. The location card and the NPC cards show everyone and everywhere present, scene or Stage.
- **Right column — Quick Tools** — **Look up lore** (search every NPC, place, faction, item and article without leaving the table), DM Coach shortcut, Complicate This (with the dormant-material shelf), GM Intrusion, Extras, Quick Tables, dice roller, Leads & Lore, Quick NPC Generator, and your active plots with their status and countdown clocks

On mobile, the three columns collapse into tabs you can swipe between, and a floating **Quick Tools** button appears in the bottom-right corner with shortcuts to DM Coach, the Dice Roller, and — when your DM Style mode shows them — the Combat Tracker and Leads & Lore. The menu is fully keyboard-operable: opening it moves focus to the first item, Up/Down arrows move between items, and Escape closes it and returns focus to the button.

### The Stage

The Stage is the live truth of the table, independent of any prepped scene. It answers three questions and nothing else:

- **Where is the party?** Pick a place from your locations, or just name one — "a nameless roadside shrine" is fine. A named place can be promoted with **Save as a location** the moment it turns out to matter.
- **Who is here?** The active scene's own cast appears as fixed chips; anyone you add — **Add someone** searches your NPCs, and a Quick NPC made with no scene open walks straight on — appears as a chip you can take off stage again.
- **What's happening right now?** One line. Press Enter or click away to keep it.

Entering a prepped scene clears the Stage, because the scene now says where you are. Finishing a scene with **Done** (or stepping out with **Set Aside**) hands the scene's place and people back to the Stage, so the room persists after the script runs out. Every change — a move, an arrival, a departure, a new "now" — is logged to the Running Log, which is how an improvised night gets a timeline for the recap without anyone typing it.

Everything that reads the scene reads the Stage too: the NPC cards with their voice notes and logged lines, the Combat Tracker's auto-filled roster, Complicate This, and the DM Coach's picture of who is in the room.

### Scenes as a Menu

Nothing in tonight's list has to be played in order, or at all. Enter a scene and the one you were in stays *started*, not finished — it shows as paused in the list until you return, finish it, or put it back on the shelf. A scene you pull from another adventure carries a small label saying where it came from. Scenes you never reach stay exactly as they were, ready for another night, and the Callback Machine treats them as material to spend.

### Beats

Beats are a loose checklist that belongs to the session as a whole, not to any single scene — quick one-line prompts for what might happen tonight rather than a fully worked-out plan. List a few from the Session Prep Wizard before the table sits down, or add one straight from the Scene List panel while you play. Check one off when it lands, edit the wording if the story bends, or remove it if you never got to it — nothing here is locked in, so jot down more than you expect to use. Press the small **play** control on a beat to make it the Stage's "what's happening right now".

### Spotlight Tonight

Under the beats, **Spotlight tonight** lists your players' characters with how many running-log notes named them so far this session. A character reading "quiet so far" is not a warning — it is a nudge to look their way in the next scene. Tonight's Table keeps the same reading across sessions.

### Running Log

The Running Log sits at the bottom of the Session Runner. Use it to capture notes without leaving the screen:

- Type a note and hit Enter (or use the **voice button** to dictate hands-free via browser speech recognition)
- Tag notes as Combat, NPC, Decision, Loot, or Discovery
- Use `@` to mention entities by name — they become clickable links
- Toggle **Important Only** to filter the log to highlighted entries
- System events such as scene transitions, moves and arrivals on the Stage, dice rolls, NPC creation, and plot-clock ticks are automatically logged with color-coded icons

### Voice Capture

Tap the microphone icon in the Running Log to start voice capture. RealmWeaver uses browser speech recognition to transcribe your words in real time. Speak naturally — the captured text appears as a note entry. The microphone button only appears in browsers that support speech recognition.

For a longer-form transcript, open a Session Log and use **AI Scribe**, which streams audio to Google's live transcription service and appends the result to your running notes. AI Scribe requires a Google Cloud API key in Campaign Settings; if the connection fails you get a toast telling you to check the key.

### Make This Canon

Hover over any note you typed yourself in the Running Log (tap it on mobile) and click the **Make this canon** icon to turn it into a real entity. RealmWeaver proposes a name from the note's leading phrase — edit it if you like — then pick New NPC, New Location, New Item, or New Note and click Save. A new NPC is linked to your active scene automatically, or placed on the Stage if no scene is open; either way the promotion is logged to the Running Log and you get a confirmation toast. Nothing is ever promoted for you: Cancel throws nothing away, and a note you never promote stays exactly as valid as it always was.

You get the same **Make this canon** button on a session's structured notes in the Session Log editor, so you can turn a note into an entity after the fact too — reviewing a past session works the same way, just without scene-linking or Stage placement, since both only make sense mid-session. The promotion note lands in the log you are reviewing.

### Quick NPC Generator

In the right panel of the Session Runner, the **Quick NPC Generator** lets you create a new NPC on the fly without leaving the runner. The new NPC is immediately added to your campaign and linked to the active scene — or, when no scene is open, put straight onto the Stage.

### NPC Voice at the Table

Every NPC has an optional **Voice** field in their editor — accent, cadence, verbal tics, register ("clipped sentences, never uses contractions, calls everyone 'pet'"). When that NPC appears in the live scene, their voice notes sit at the top of their card, right where you glance before speaking.

Beneath the voice, the card shows the NPC's most recent **logged lines** — press **Log a line** on the card (or **Log this line** in the DM Coach's roleplay tool) to save something they actually said at the table. The AI reads both when it roleplays that NPC, so Serah still sounds like the Serah your table has heard, not the one on a six-month-old character sheet.

### Complicate This, GM Intrusion, and the Shelf

**Complicate This** in Quick Tools samples two or three pieces of your world's dormant material — an offstage NPC, an unrevealed secret linked to someone present, a stalled thread, a scene you prepped and never ran — and asks the AI for one complication that brings them back into the scene. Nothing to type: press it, read the card, **Use It** to log it (and, if a secret was spent, record that the party learned it in one tap) or **Another** for a fresh draw. The people currently on the Stage count as present, not offstage.

**GM Intrusion**, next to it, is the other live-complication button — and it needs nothing established first. Where Complicate This spends something your world already has lying around, GM Intrusion introduces a brand-new twist on the spot, straight from the Cypher System's own GM Intrusion technique. It works in your very first session, before anything is dormant to spend. Press it, read the card, and either **Use It** — which logs it to the running log — or hit **Another** for a different twist.

Every one of these tools shows **Cancel** while it is thinking, so a slow answer never holds up the table. Cancelling brings back whatever the tool showed before. RealmChat has it too, and puts your words back in the box to change.

Under Complicate This's card, **Browse dormant material** opens every piece of dormant material your campaign is carrying — offstage cast, unrevealed secrets, stalled threads, unused scenes — grouped and laid out for you to read. If you already know exactly which thread you want to pull back into tonight, click **Spend this** next to it instead of pressing Complicate This over and over hoping the random draw lands on it. Spending a piece writes the same kind of complication card, with its own **Use It** to log it.

### Extras and Quick Tables

When a scene needs bodies in it and none of them matter yet, **Extras** in Quick Tools hands you four to six names with one vivid detail each — a scar, an accent, a nervous habit — nothing more. **Copy all** puts the whole list on your clipboard to read straight off; **Promote to NPC** turns any one line into a real NPC, linked to the active scene if one is open (or put on the Stage when none is), with everything else defaulted so you don't have to fill out a form mid-session.

**Quick Tables** rolls instantly, with no AI wait — Tavern Interruption, The Watch Notices, A Rumor Making the Rounds, Complication on the Road, and What's in the Pocket, ready the moment you expand the panel. Click a table to roll it and read the result off the card; **Log it** writes the roll straight into your running notes.

### Plot Clocks at the Table

Active plots in Quick Tools show their **countdown clock** and **If ignored** move when they have one. Click the small arrow to tick the clock when the fiction says time passed — the tick lands in the running log — and when it runs out the panel says so. See [Plot Pressure](#plot-pressure-clocks-and-if-ignored) for setting them up.

### Session Timer

A live session timer displays in the Session Runner header, counting up from when the session started. The start time persists if you navigate away and return.

### Combat Tracker

Access the **Combat Tracker** from the quick tools panel or the sidebar. Add combatants (NPCs, player characters, or ad-hoc monsters), set initiative values, track current/max HP, and advance through rounds. Each combatant also has a freeform **Notes** field, and conditions that can count down in rounds. Adding an NPC with a stat block fills in its AC, HP and challenge rating.

Details worth knowing at the table:

- **The fight you prepared** is offered at the top while its scene is live. **Bring them in** adds every group with its numbers, along with the zones, phases and twists. Nobody already in the tracker is duplicated.
- **Zones** say who is where without a grid. Move combatants between them as the fight shifts, and tick phases off as they happen.
- **Difficulty** compares your party's levels with the foes' challenge ratings. Tick **Party's side** for a helper and they stop counting as a foe.
- **Sort by initiative** reorders the list without changing whose turn it is. Sorting mid-fight never skips or rewinds a turn.
- **Next/Previous turn** wrap around the order; wrapping forward past the last combatant advances the round, wrapping backward decrements it (never below round 1).
- **HP is not clamped.** The ▲/▼ steppers and the HP field accept values above max HP (temporary hit points) and at or below zero (downed or dying), so the tracker never fights your bookkeeping.
- **Escape** closes the Combat Tracker slide-out. If a dialog is open on top of it, Escape closes that dialog first and leaves the tracker open.
- **End Combat** saves the fight, with every combatant, to the session log and clears the board. A fight still running when you **end the session** is saved the same way.

### Dice Roller

The Dice Roller lives in the Session Runner's quick tools. Type a formula (`2d6+4`, `4d6kh3`, `2d20kl1`) or use the preset buttons. `kh`/`kl` keep the highest or lowest N dice — handy for advantage, disadvantage, and ability-score rolls.

Every roll lands in a **History** list. Each history entry is a button — click it (or focus it with Tab and press Enter) to log that roll into the session's running notes, optionally with a note of your own. Logged rolls record the dice that actually counted toward the total, so a `4d6kh3` entry logs the three kept dice, not all four. Logging the same roll twice creates two separate log entries rather than overwriting the first.

---

## After the Session

### Session End Wizard

When you click **End Session** in the Session Runner, the **Session End Wizard** opens and guides you through five steps:

1. **AI Recap** — the wizard reads the notes you captured in the Running Log and writes a summary, also detecting unresolved loose ends. It runs automatically on open once you have five or more logged notes; with fewer, it tells you how many notes it found and waits for you to click **Generate AI Recap** (sparse notes produce unreliable recaps). The generated text is fully editable, and **Regenerate** re-runs it. If generation fails, the error is shown inline with a **Try Again** button.
2. **Plot Status** — for each plot linked to the session, click it to cycle Advanced → Stalled → Unchanged
3. **Loose Ends** — review the AI-suggested loose ends and add your own; these carry forward into the next session. If the session has beats you never checked off, one click folds them in here too, so an unplayed idea survives to next week instead of vanishing
4. **Player Recap** — the AI generates a shorter version of the recap for your players. Read it over, then copy and share it with your group
5. **Save and End** — saves everything and closes the runner

Everything the wizard collects — the GM recap, loose ends, per-plot progressions, and the player-facing recap — is written to the session log when you finish. Reopening the wizard on a session that already has a saved recap loads those values back in rather than starting blank, so a second pass edits your existing text instead of overwriting it with an empty field. The wizard also lists which NPCs appeared, for you to correct, and asks before closing with words you have not saved.

### Ask the Table

Between sessions, open the **DM Coach** from the header and switch to the **Ask the Table** tab. One click on **Generate** produces four or five short, warm check-in questions worth sending your players — nothing to type. When you have noted what a player wants more of on their character (see [Editing Entities](#editing-entities)), the questions lean on it; otherwise they draw on the campaign as it stands. Copy any line, or all of them; nothing is logged or saved unless you paste it somewhere yourself.

### Notes: Digest and Questions

The **Notes** page can write a **story digest** of your notes and session logs, and answer a question about them ("What did we promise the harbourmaster?"). Answers cite the notes they came from, so you can open them and check.

### Session Logs

All session data is stored in **Session Logs**, accessible from the sidebar. Each log records the adventure played, planned scenes, running notes, structured note entries, plot progressions, loose ends, the GM recap, and the player-facing recap. You can edit any field after the session ends. Only one session can be live at a time — the **Start Session** button on a session log is disabled while another log is already active.

A planned or active session also offers a **Prep Sheet**: one clean printable page assembled from what prep already collected — your strong start first, beats as a checklist, the planned scenes with their opening lines, checks, and rewards, the cast and places, active threads, and the unrevealed secrets linked to them. Preview it, copy it, or download it and run the whole night from a single page.

---

## Advanced Features

### World Simulation

Access from the header under the tools menu. The **World Simulation Wizard** lets you fast-forward time between sessions and see what your world has been doing without the players:

1. Set how much time has passed (1 day to 6 months)
2. Click **Simulate** — the AI generates world events involving your factions, NPCs, locations, and plots, rated as Minor, Major, or Critical
3. Review the events and the specific entity field changes each one proposes
4. Approve or reject individual events
5. Click **Apply** — approved changes are written directly to your campaign, and a confirmation screen reports exactly how many events were applied and how many entity fields were actually updated. Click **Done** to close.

The simulation only ever rewrites prose. It can touch NPCs (description, traits, backstory, motivations, secrets, stats, example quote), factions (description, goals, alignment, resources, influence), locations (description, secrets), plots (description), and adventures (hook, theme) — nothing else. Structural data such as entity IDs, relationship links, and faction membership is never modified, so a bad suggestion can reword an NPC but cannot rewire your world. If an approved event's proposed changes all fall outside that list, the confirmation screen reports zero field updates.

This is useful before a time-skip, to simulate faction politics while players were off-screen, or to give the world a sense of momentum.

### Continuity Checker

Access from the header. The Continuity Checker scans your entire campaign data against thirteen rule-based checks and surfaces issues at three severity levels:

- **Errors** (red) — definite problems, such as scenes referencing deleted NPCs
- **Warnings** (amber) — likely issues, such as an adventure with no scenes
- **Info** (blue) — notable gaps worth reviewing, such as NPCs without a faction, or a plot whose countdown clock has run out while the plot is still active

Click any issue to navigate directly to the entity with the problem. Dismiss issues you have intentionally set up that way. Run the checker before session prep to catch problems before they surface at the table.

The checker deliberately does not flag items that no lore article references — an item can legitimately live in a scene's rewards or in a player's pack, and the app has no way for you to "fix" the flag.

### Leads & Lore

Available from the **Quick Tools** panel in the Session Runner, and from the sidebar in Standard and Power modes (Guided mode hides it unless you turn it back on with a feature override). It lets you catalog four types of information:

- **Secrets** — hidden truths players do not know yet
- **Clues** — discoverable hints pointing toward a bigger truth
- **Revelations** — the big answers a mystery is building toward
- **Rumors** — hearsay that may or may not be true

Each entry can be linked to specific entities — the NPC who holds the secret, the location where the clue can be found, the faction the revelation implicates. Use the category filter tabs to focus on one type at a time, and record that the party learned an entry when the moment comes. The entry goes in the live session's log, or in a log called "Outside a session" when no session is running. Press **Party learned this**, or **Only one character learned this**; **Take back** undoes either one. A lead's own people and places list it on their pages too.

**Wire your mysteries together.** A clue can name the revelation it *supports*, and a revelation can be marked **vital** with a "clues needed" count (three by default — the classic three-clue rule: give a vital answer three independent paths, so one missed clue never dead-ends the mystery). Every revelation card shows its count at a glance, like "1 of 3 clues," and the **Continuity Checker** leaves you a note when a vital revelation could use another clue, when no clue points at an answer yet, or when a lead isn't linked to anything. These are only notes: you can bring any lead into play however you like.

**Generate ten, keep what you like.** One button asks the AI for about ten fresh secrets and clues drawn from your world. They arrive as checkable cards — keep the ones you like, discard the rest for free. Kept entries arrive unrevealed, ready to wire in. Over-preparing is supposed to be cheap; now it is.

**Here now.** When a scene is live, a one-tap filter narrows the list to what's deployable in the room — secrets linked to this scene's cast or its location.

### Relationship Graph

Access from the **Relationships** view in the sidebar. The graph is a live, interactive visualization of how all your entities connect:

- **Nodes** use each entity type's own accent color — NPCs (amber), locations (emerald), factions (violet), items (sky), adventures (orange), scenes (blue), and articles (cyan) — the same colors used on dashboard cards and search badges
- **Edges** show relationships — faction membership, scene links, location hierarchy, article references
- **Click** any node to jump to that entity's editor
- **Zoom and pan** to explore dense connection webs
- **Toggle entity type filters** to reduce clutter

The graph is keyboard-navigable: press **Tab** to step through nodes (the focused node gets an amber ring) and **Enter** or **Space** to open the focused entity. Each node carries its entity name as its accessible label, and the graph itself is labeled for screen readers.

The graph uses D3 force-directed layout and updates as your world grows.

### Plot Timeline

Found inside the **Plots** view. The Plot Timeline shows each of your active plots as a horizontal row, with sessions as columns. For each session, a colored dot shows the plot's status that session: Advanced (filled), Stalled (ring), or Unchanged (hollow). Hover a dot for the exact status. Six rotating accent colors keep plots visually distinct even at scale.

Plot names and session headers are buttons — click or Tab to them and press Enter to navigate. Each status cell is focusable too, announcing its session and status (for example "Session 4: Advanced") and jumping to that session on Enter or Space, so the timeline can be read and driven entirely from the keyboard.

### RealmChat

The **RealmChat widget** (indigo chat icon in the bottom-right corner) is a floating conversational AI assistant. Unlike the entity generators in dashboards, RealmChat is open-ended and multi-turn:

- Chat freely — ask it to create entities, iterate on ideas, or brainstorm
- Drafts appear in the right panel of the widget as you chat
- Click any draft to open a full entity editor inline
- Click **Approve** to add the finished entity to your campaign

RealmChat persists your conversation history for the browser session, per campaign, and clears it when you start a new chat. Use the model selector to choose between **Fast**, **Smart** (the default), and **Best** (deepest reasoning) depending on what you are asking for.

### Evocation Wizard

Access from the header. The Evocation Wizard generates multiple connected entities at once — useful for rapidly populating a new region, establishing a faction web, or seeding a starting adventure.

**Simple mode** — give a single theme ("A gothic-horror city under a vampire's curse") and receive a set of interconnected NPCs, locations, factions, and an adventure.

**Detailed mode** — write separate prompts for each entity you want, each aware of the others.

**Ingest mode** — paste existing notes, a wiki article, or any text document. The wizard parses it to extract and structure entities.

**Chat mode** — an iterative approach where you build content conversationally.

After generation, preview all results, edit individual entities, select which ones to add, and discard anything that does not fit. Nothing is committed until you approve it.

### Style Matching

Found in the **Campaign Setting Editor** under the Writing Style Profile section. Once you have at least five entities with descriptive text (NPCs, locations, adventures), click **Generate Style Profile**. The AI reads a sample of your descriptions and produces a 200-word style guide that captures your writing voice — tone, vocabulary, sentence structure, use of metaphor, thematic preferences.

Once saved, this profile is automatically injected into every AI generation prompt. The result is AI content that reads like *you* wrote it. You can regenerate the profile as your campaign grows, or clear it to return to the AI's default voice.

---

## Keyboard Shortcuts

### Command Palette (Ctrl+K or Cmd+K)

Press **Ctrl+K** (Windows/Linux) or **Cmd+K** (Mac) from anywhere in the app to open the Command Palette. Type to search across all entity types — NPCs, locations, factions, items, adventures, articles, session logs, plots, player characters, and scenes — by name. Results appear instantly with type badges. Press **Enter** or click a result to navigate directly to that entity. Press **Escape** to close.

The Command Palette also shows **Recent Items** — the last several entities you opened — at the top when the search field is empty.

Selecting a scene from the Command Palette opens that scene directly, not just its parent adventure.

### Global Shortcuts

Press **?** at any time to see this list in-app.

| Shortcut | Action |
|----------|--------|
| **Ctrl+K** / **Cmd+K** | Open search / command palette |
| **/** | Open search / command palette |
| **Ctrl+N** / **Cmd+N** | New entity — jumps to the current view's dashboard |
| **Ctrl+S** / **Cmd+S** | Force an immediate save |
| **Escape** | Close the active modal |
| **?** | Show the keyboard shortcuts list |

Single-key shortcuts (**/** and **?**) are suppressed while you are typing in a text field, so they never interrupt writing. The modifier shortcuts work everywhere.

### Other Keyboard Navigation

- **Arrow keys** — navigate lists in dashboards (roving tabindex pattern)
- **Enter or Space** — activate the focused item in a list
- **Tab** — move between interactive elements in the standard order

Dialogs trap Tab inside themselves while open and skip controls that are hidden behind an in-dialog overlay, so Tab never lands on something you cannot see. Escape closes the topmost layer only — if a picker or sub-dialog is open inside a wizard, the first Escape closes that, not the whole wizard. Clicking a dialog's dimmed backdrop closes it, but a text selection that starts inside the dialog and releases over the backdrop does not, so dragging to select text can no longer discard your work.

---

## DM Style Settings

RealmWeaver has three experience modes, set in the **Campaign Setting Editor** under DM Style:

| Mode | Who it is for | What changes |
|------|--------------|--------------|
| **Guided** | New DMs or players new to the app | Hides advanced tools to reduce overwhelm: Continuity Checker, World Graph, Secrets & Clues, Combat Tracker, and the keyboard shortcuts help |
| **Standard** | Most DMs | All core features visible; advanced tools accessible |
| **Power** | Experienced DMs who want everything | All features and panels always shown |

Switching modes does not delete anything — it only shows or hides controls. Individual features can also be manually toggled on or off regardless of mode using the feature override toggles in the settings panel. This lets you, for example, run in Guided mode but enable the Combat Tracker. The override list shows exactly those five features — every toggle in it changes something on screen.

---

## Mock Mode

Toggle **Mock Mode** in the header to use RealmWeaver without any AI API calls.

In Mock Mode:
- All generation buttons return pre-written, realistic sample data
- The full UI and every workflow is functional
- Wizards, the Session Runner, and all dialogs work normally
- Useful for learning the app, offline preparation, or demonstrating it to others

One exception: **AI Scribe** live audio transcription in the Session Log editor still calls the real Google transcription service and still needs a Google Cloud API key. Everything else routes through the mock.

Switch back off to use your actual AI backend.

---

## Import and Export

### Exporting

Click **Export** in the header to save your campaign data:

- **JSON** — a complete backup of all campaign data. Can be re-imported into RealmWeaver. Use this for backups and for moving campaigns between devices.
- **Obsidian Markdown** — exports your campaign as a folder of interlinked markdown files, compatible with Obsidian, Logseq, or any markdown editor.

### Importing

- **Campaign JSON** — re-import a previously exported RealmWeaver campaign
- **PDF Character Sheets** — upload a PDF character sheet for a player character; the AI parses it to extract name, class, level, stats, and backstory automatically. Files are capped at **3 MB** — larger PDFs are rejected immediately with their size in the error message rather than failing partway through upload. Most character-sheet exports are well under this; if yours is not, print it to a smaller PDF or export a flattened copy.

**What you see after an import.** A clean import shows a success toast naming the campaign. If the file needed repairs — a field that was not a list and got reset, entries dropped for missing IDs, a legacy `name` field migrated to `title` — you get a single toast listing every warning, so nothing is lost to a toast queue that only shows three at a time. Read it before you start editing; it tells you exactly what was changed on the way in.

Files exported by a **newer version of RealmWeaver** are rejected outright with a clear message rather than partially imported. Update the app first.

### Data Storage

RealmWeaver stores all data in your browser's **localStorage**, falling back to **IndexedDB** if localStorage runs out of room (see [Saving, Backups, and Multiple Tabs](#saving-backups-and-multiple-tabs)). This means:
- Your data stays on your device — nothing is sent to a server except AI generation requests
- Data persists between browser sessions
- Clearing browser data or cookies will delete your campaigns, backups and all — export regular backups
- Data is tied to your browser; a different browser or device will not see the same campaigns

---

Happy weaving, Dungeon Master.
