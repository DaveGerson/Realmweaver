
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

- **Sidebar (left)** — your campaign's table of contents, organized by entity type. Open a list to browse it, or type in the filter to find a name; the record you are on keeps its list open.
- **Main workspace (center)** — shows dashboards, editors, generators, and tools depending on what is selected.
- **Header (top)** — the campaign menu (switch campaigns, create, import, export), global search, the save indicator, and quick access to the Continuity Checker, Evocation Wizard, World Simulation, the DM Coach, the keyboard shortcuts list, Display settings, and the Mock Mode toggle. On a phone the tools fold into two menus: the campaign's name, and **⋯**.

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
- **Live transcription** (at the end, folded) — optional; a Google Cloud API key here turns on real-time voice transcription in session logs. The fold says when a key is saved.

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
  - Generated NPCs have an immediate want and a speaking habit that can change with the listener. Add an optional **Voice sample** to show how a line might sound. The spoken history records what happened at the table.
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
  - A plot *involves* anyone and anything it is about — NPCs, player characters, locations, factions, items.
- **Secrets** — leads the party has not learned yet: secrets, clues, revelations, and rumors. They live in [Leads & Lore](#leads--lore).
  - A lead *concerns* the entities it is linked to — the NPC who holds it, the place where it is buried.
  - When the party learns it, **Party learned this** records it in that session's log, and the lead *remembers which session* it was learned in.

**The table — what actually happened**

- **Session Logs** *(rose)* — one per game night. Find them under **Session Logs**; the [Session Prep Wizard](#session-prep-wizard) builds one, and the Session Runner runs it.
  - Before play, a session *plans* the scenes, NPCs, and locations you expect to use.
  - During play, its running log *records* events as they happen.
  - After play, it *keeps* the recap and loose ends, and *records how each plot moved* — advanced, stalled, or unchanged.
- **Player Characters** *(teal)* — your players' heroes, under **Player Characters**. Like items, they point at nothing — the rest of the world *points at them*: NPC relationships, session plans, mentions.
- **Live combat** — initiative and HP for the current fight, in the [Combat Tracker](#combat-tracker). A combat *scene* is your prep; the live fight is its own thing at the table, and when the session ends it *is archived into* that session's log.
- **Notes** *(slate)* — quick freeform thoughts, under **Notes**. Jot without filing. Type `@` to name someone or somewhere, and the note shows on their page.

Two things are worth knowing about how the layers behave:

- **Connections maintain themselves.** Assign an NPC to a faction and the faction's member list updates too; type an `@`-mention in any description and both entities remember it; delete anything and every reference to it is cleaned up automatically (see [Linking Entities](#linking-entities)).
- **Player choices aren't pre-scripted.** RealmWeaver doesn't ask you to author branching decision trees. You prep scenes and secrets, your players do something unexpected at the table, and the running log and Session End Wizard *record* what actually happened — the world updates to match reality, not the other way around.

**A build order that works** (start anywhere — this is a well-worn path, not a rule):

1. **Set the stage** — create the campaign and write a world synopsis in the Campaign Setting Editor.
2. **Sketch the world** — a handful of NPCs, locations, and factions; link them as you go.
3. **Plan the story** — create an Adventure, then break it into ordered Scenes.
4. **Open plot threads** — add Plots for the storylines you want to track, linked to the entities they involve.
5. **Plant secrets and clues** — in Leads & Lore, write down what's hidden and, if you like, connect each lead to who or where it lives.
6. **Prep the session** — the Session Prep Wizard turns your scenes, cast, and plots into a plan.
7. **Play, then close the loop** — run the session with the Session Runner, and let the Session End Wizard capture the recap, loose ends, and plot progress that feed your next prep.

For how the whole app works, in plain words, see [How RealmWeaver works](how-realmweaver-works.md).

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

Edits save themselves as you type. In the NPC, Location, Faction, Article, Plot and Note editors, the rich `@`-mention fields settle a moment after you stop typing, and anything still in flight is written out the instant you click away to another entity — so jumping straight from one NPC to the next never strands a half-typed paragraph on the wrong character.

**Location Aspects.** Every location editor has a compact **Aspects** section above the main description — two or three short, sensory one-liners ("Cold mist beads on every surface," "A draft hums one low note through the cracks") you can read straight to the table without reaching for a full paragraph. Type one and press Enter to add it, or click **Suggest aspects** to have the AI propose some from the location's existing name and description — no prompt to write. Remove any aspect with its × button. Newly generated locations arrive with aspects already written. Aspects are entirely optional; a location with none behaves exactly like one always did, and when a location is on stage in the Session Runner its aspects sit at the top of its card.

**What This Player Wants More Of.** Open a player character and you'll find one small optional field for the *player*, not the character: jot down what you've noticed this player wants more of, one line each, in your own words — "wants more tactical combat," "came for the mystery." It's never required and never flagged as missing. The DM Coach's **Ask the Table** questions lean on it when it's there, and the AI's campaign context carries it into generation.

**Names, tags and pictures.** Characters, places, factions, items and articles can carry **other names** — nicknames and titles that linking and search recognise like the real one. NPCs and player characters can have a portrait and a faction a crest; it is shrunk and kept inside the campaign, so it travels with an export.

**Pictures and maps of places.** Add a view of the place, a region map or a zone map (PNG, JPEG or WebP, up to 8 MB), say what it is and give it a caption. Press a picture to open it full size. Press **Add pins** to mark on it where a place, a person, a faction, an item or one of this place's zones lies. Press the picture where the pin goes and choose what it marks, or just give it a name. Drag a pin to move it, use its arrow keys, or type how far it is from the left and the top. The list beside the picture says what each pin marks, and opens it. **Change the picture** puts a better map under the same pins. Only you see a place's pictures and their pins. A record that is pinned on a map says so on its own page: “Shown on a map of ...”. These pictures are files on this computer (see [Data Storage](#data-storage)), so an exported campaign holds only links to them.

**Is this NPC still alive?** The NPC editor records whether someone is alive, dead, undead or missing. Left blank, nothing is claimed either way.

**Stat blocks.** The **Stats & Combat** tab holds a full 5.5e stat block: AC, HP, speed, traits, actions, bonus actions, reactions, legendary and lair actions. Paste or type it, or ask the AI for a draft from what you already wrote. A **tactics brief** says what this creature opens with, when it runs, and what it never does. Mark a monster you reuse as a **creature record** and the **Bestiary** filter on the NPCs page lists it.

Change armor class, hit points and **Challenge rating** (a number, or 1/8, 1/4 or 1/2; its XP follows).
For a boss, press **Add legendary actions or resistance** and write the actions, how many it gets each round and
its Legendary Resistances. The editor keeps separate
counts inside and outside the lair, with a blank where the block gives no number.

**Items with rules.** An item can say who carries it or where it rests, whether it is attuned, and its 5.5e mechanics: bonuses, charges and how they come back, spells and abilities. Paste the rules text and the AI can fill the fields for you to check.

**Battlefields and prepared fights.** See [Adventures and Scenes](#adventures-and-scenes).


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
- **Articles and plots to entities** — under **Who and what this is about**, press **Add a tie** and find people, places, factions and items by name; a plot can also be about a player character

A linked name in your prep opens a quick card when you hover it with a mouse, or click or tap it. On a phone (a
window under 768 pixels wide) the card is a bottom sheet, which a tap or a click opens and a hover never does.
Escape closes the card and nothing else. In a dialog, pressing a name moves the keyboard into its card, and closing the
card puts you back on the name.

A name in double brackets, such as `[[Lamp Wardens]]`, is a link too, even when the record is called The Lamp Wardens;
`[[Lamp Wardens|the keepers]]` shows "the keepers". Brackets stay in the text when no record, or more than one, has that
name.

When you delete an entity, all references to it across your campaign are automatically removed.

### Deleting Adventures

To delete an adventure, open it in the editor and use the **Delete** button. Deleting an adventure also removes all its scenes and cleans up any references to those scenes elsewhere in your campaign.

### Adventures and Scenes

An **Adventure** is a folder containing an ordered sequence of **Scenes**. Create an adventure first, then add scenes to it. Have the words already? Choose **Write or paste it yourself** on the adventure's **Scenes** tab, or at the top of **Create New Scene**, and a blank scene opens. Anything already typed in **Your idea** goes along, into the new scene's GM Notes, where players never see it. Each generated scene includes:

- **Read-Aloud Text** — descriptive prose ready to read directly to your players, with a copy button
- **GM Notes** — private notes on goals, motivations, and outcomes
- **Skill Checks** — relevant checks and DCs
- **Rewards** — loot, gold, or story payoffs

**Preparing a fight.** In the location editor, open **Battlefield** or **Edit battlefield**. Name the zones,
add GM-only tags and tick which zones lead to each other. One tick joins both zones. Untick it on one of them for a way that works
in one direction only, such as a drop. Under each zone you can say how high it is, what the footing is like and what
cover it gives, and for each zone it leads to, how far it is and what it takes (*a 15 ft drop*, *40 ft, a running
jump*). Type a way's words on the side they are true from: the other side shows them until you write its own. Or press **Draft zones**: the AI drafts up to six from what the place already says, each with the words it was taken from. Untick what you don't want and press **Keep**. Nothing is saved before that, only the zones you keep are joined, and what you wrote stays.
Two zones with the same name are numbered. To find a zone again, search for its name or a tag with **Ctrl+K**. You can also specify whose lair it is and describe the
lair's regional effects.
A combat scene can hold an **Encounter** (its tab in the scene editor). Name who is in the fight as you type: the people
and creatures of your campaign are offered with their armor class and hit points, and any other name is kept as you
wrote it. Say how many there are and whose side they fight on: the enemies, the party, or a side of their own.
One line under them says how hard the fight looks for your heroes as they are now, the same rating the Combat Tracker
gives. It is information only. **Phases
and twists** holds the turns the fight can take in plain words with their numbers, and the twists. **Remove this fight** takes
the whole plan off the scene, after asking. The plan keeps the name you chose, so if you rename that creature later,
pick it again here.

**At the table**, the prepared fight waits on the live scene, under your GM notes: what is at
stake, who is in it, the turns with their cues, the twists and the zones of the place, with your words for them. **Start this fight** opens the
Combat Tracker with the heroes, every foe with its numbers, and the zones. If a fight is already running, the button
adds the prepared foes to it and leaves its own plan in place; someone who is there already stays one person, and takes
the side and the secret you planned for them. A foe whose name matches someone in your campaign comes with
that record's AC, HP and CR; any other name comes in as a name, with no numbers. A disguise, a hidden allegiance or a
side of its own goes into that foe's notes, which only you see. Once you have fought it, the scene says so and offers **Run it again**.
If another fight is on the board with every foe down, **Start this fight** logs and closes the last fight first, and **Add these foes to the fight** keeps it going.

Drag and drop scenes in the sidebar to reorder them, or use the up and down buttons on the adventure's **Scenes** tab. Open an adventure and click the **Prep Document** tab to read the whole adventure on one page: its people, places and scenes, and each prepared fight with its foes' numbers, turns and zones. **Copy to Clipboard** gives it as Markdown for your notes app.

### Backlinks Panel

The **Backlinks Panel** appears in entity editors and shows every other entity in your campaign that references the current one, and the [leads](#leads--lore) that name it. Titles of leads the party has not learned stay covered until you ask to see them. A lead's name opens it on Leads & Lore. The collapsed header displays a count at a glance (for example, "Referenced By (3)"), so you can quickly see how connected an entity is without opening the panel. Expand it to see the full list and click any entry to navigate there directly.

Backlinks cover structural links (faction membership, scene casts, location hierarchy, article references) *and* `@`-mentions typed into any entity's text — NPCs, locations, factions, articles, plots, scenes and notes are all scanned as mention sources. Sessions come first: a promise still open that names the person or place is at the top, then the sessions that met them, then those that only mention them. A note or session that types the name without `@` is found too, unless a player character or another record has the same name. Session logs, player characters, and notes get backlinks too: opening a player character shows the articles, plots, and NPC relationships that point at them.

### Entity History and Versions

NPCs, Locations, and several other entity types maintain a version history. Use the **History** panel in the editor to see previous versions and restore earlier drafts if an AI-assist edit went in the wrong direction.

### Lorebook Articles

The Lorebook is your campaign encyclopedia. Articles are ideal for historical events, religious pantheons, cultural practices, magical systems, and legends. The AI reads Lorebook content when generating new entities, so well-written articles improve consistency across your whole world. Articles support nested organization in the sidebar as a tree structure.

---

## Session Prep

### Tonight's Table

The sidebar keeps its main destinations visible while their lists start collapsed. Open a list to browse it,
or use the filter to reveal matching entries. The selected scene or lore entry keeps its parent path visible.
Collapse always closes a list, even on the selected path; selecting something new opens its path again.

**Tonight's Table** sits at the top of the sidebar and answers one question: what matters tonight. It reads what you have already written, so there is nothing to keep up to date. A session you have prepared leads, then your last recap; populated story signals follow. Empty signal categories stay out of the way, with one invitation pointing to existing routes for adding a face, a plot, or a clue. That invitation disappears once the campaign has a story signal to follow. A campaign with no people, places or adventures yet also offers **Draft a starting cast**, which reopens the starter wizard.

- **Ready to run** — the session you prepared, with the day you set for it, what it holds and its opening. **Run this session** opens it in the Session Runner; **Keep prepping** reopens it in the wizard. Other prepared sessions wait behind **Show more**: dated ones first, the earliest leading, then those without a date, the newest leading. A plan you dated before the last session you played reads **Prepared earlier, not played**, and prepping tonight's leads the page again.
- **Previously on** — **Still open**, the loose ends from the last session you wrote up, one to a line, then its recap, in the words you wrote them. A long recap is folded behind **Read the whole recap**. A session you ended without writing a recap is named first and never hides the one before it.
- **Plots in play** — populated active plot threads, stalest first, each labelled with how many sessions have passed since one moved it forward. A thread nobody has touched in four sessions sits at the top.
- **Who's been offstage** — populated cast, ranked by how long since the table saw them. Last seen uses logged entrances and appearances you confirm under **Who appeared?** at session close. You can search for an unexpected guest. Leaving a suggested name unchecked keeps a skipped scene out of history. A plan or an ordinary mention alone leaves **No appearance logged**.
- **Spotlight** — your players' characters, quietest first: who has not been named in a running-log note for the longest. It reads the notes you already take (a character counts as in the spotlight when a note names them, or tags them), so a character called only by a nickname the log never spells out will read as quiet — write the name once and it catches up.
- **Loaded guns** — leads not yet learned that concern someone or somewhere the next session already plans to visit, or that the last completed session refers to. A reference can suggest a lead without proving anyone was present.

Plots in play also show a plot's **countdown clock** when it has one, "Time's up" once it has run out, and the plot's **If ignored** move — see [Plot Pressure](#plot-pressure-clocks-and-if-ignored).

**Prep tonight's session** opens the Session Prep Wizard; **Start a live session** skips prep and opens the Session Runner with an empty Stage. Once a session is ready to run they read **Prep another session** and **Start without prep**. To run the same campaign for another group, choose **Start another table** in the campaign library: see [All Campaigns](#all-campaigns). Click any populated thread or name to go straight to it.

Tonight's Table also keeps your campaign's **Moments** — every running-log entry you starred during play, gathered chronologically across all your sessions. Star the natural 20 at the worst time or the betrayal nobody saw coming, and it lands here; click any moment to revisit its session.

### Session Prep Wizard

Open it with **Prep tonight's session** on Tonight's Table or **Prepare Session** on the Session Log dashboard. The header's **DM Coach** button opens the coach, not this wizard. The wizard walks you through five steps:

1. **Adventure** — choose which adventure you are running, or run a session without an adventure
2. **Scenes** — select which scenes from the adventure to include; planned and in-progress scenes are pre-checked
3. **NPCs and Locations** — the wizard pulls in the NPCs and locations linked to your selected scenes. Take out anyone who won't appear (they stay on the step, faded, so you can put them back), and search by any of their names to add others
4. **Plot Threads** — select which active plots are in play this session
5. **Go Live** — set a session title and write optional prep notes, then launch the Session Runner

If no adventure is selected, the scenes step and the NPCs and Locations step are skipped. To line up people and places anyway, press **NPCs** or **Locations** on the last step; this works with Lazy prep too. It is only a reminder for you: the Session Runner offers them first when someone walks in or the party moves.

Someone you add to a scene after preparing its session is expected in that session too.

**Save draft** keeps your plan as a planned session without going live. The wizard always opens on a fresh plan, so to carry on with a planned session press **Keep prepping** beside it on the first step. Save draft and Go Live change only what the wizard sets (title, adventure, scenes, cast and places, plots, beats and prep notes), so a session's scratchpad, running log, recap, notable events and loose ends are kept. Closing the wizard, opening another planned session, or leaving the page (the browser's Back, a pick in **Ctrl+K**, a reload) asks first when it would lose prep you haven't saved.

Beat completion marks made elsewhere are kept when you save. If the campaign changed, or the planned session was removed or has already gone live, the wizard leaves your entered prep in place and explains why it cannot save to that session.

Would rather prep light? Turn on **Lazy prep** at the top of the first step, which stays on for your next session, and the wizard trades those middle steps for three quick moves: write a strong start — the first thing you'll say when the session starts — list a few beats for what might happen, and take a glance at **Leads for tonight**: the leads not yet learned that are tied to tonight's cast and places, then the unlinked ones under "For any scene" (with no cast or places gathered, every lead not yet learned, in one list). Thought of one more clue while you look? Type it in **Add a clue for any scene** and press Enter. It joins the list right away, and your strong start and beats stay as you left them. To link or edit a lead, open Leads & Lore. It works alongside whichever adventure you picked, so the cast and places you would have gathered anyway are still there for that glance, then you go live the same way.

Don't want to write the strong start cold? Wherever the wizard asks how you are opening tonight — the lazy path's Strong Start step, or the **Strong start** card on the standard path's Go Live step — a row of style chips drafts it for you, in your campaign's own voice. **Draft it from last session** composes a short read-aloud "previously on…" from your last recap, loose ends, and starred moments; it appears once you have a finished session to draw on. **Drop into action** always works, even in your very first session — it drops the party straight into motion with no recap needed. **Reincorporate** builds the opener around one piece of your campaign's own history you haven't touched in a while, and only shows up when there is something to spend. Each fills the strong-start field as a draft — edit it freely, or pick another. While a draft is being written, **Cancel** beside the chips stops it and leaves the field as it was. Typing into the opening text also stops the draft, so a late AI reply cannot replace your words. When a draft takes the place of an opening you wrote, a line under the box says so, and **Put mine back** returns yours, with anything you have added since.

Stuck for beats? **Suggest a few** on the Beats step asks the AI for five or six possible scenes for tonight — each a one-line title with an optional hook — with nothing to type. They arrive checked; untick the ones you don't want and click **Add** to fold the rest into your beats, or **Discard** to throw the whole batch away without a trace.

On the **Review & Go Live** step, the **Lazy DM checklist** (collapsed until you open it) is a plain, judgment-free mirror of the eight-step Lazy Dungeon Master method — what you have for a strong start, scenes, secrets, locations, NPCs, and rewards, in one glance. It never turns red, never nags, and never blocks Go Live. Its locations and NPCs lines take you to the people and places step. With lazy prep on, the Strong Start, Beats, and Secrets and clues lines are links that jump straight back to that step (the last one to Leads for tonight).


### Preparing Without the Wizard

You can also prep manually:

- Create a **Session Log** and link it to an adventure
- Review your **adventures and scenes** in the editor
- Open the **Prep Document** in your adventure for a printable overview
- Check your **Plots** dashboard to review active storylines
- Use **DM Coach** for narration, random tables and improv practice. With no session live, **Save to Campaign Notes** keeps
  the text, table or roleplay as a note; during a session the same button is **Add to session log**
- Open a scene and press **Make this the current scene** so the DM Coach works from it. This does not start a session

Or don't prep at all. **Start Now** on the Session Timeline (and **Start a live session**, or **Start without prep**, on Tonight's Table) opens a freeform session immediately — no adventure, no scenes, nothing planned. You set the stage as you go; see [The Stage](#the-stage) below. Prepped scenes stay on the shelf and can be pulled in at any moment.

---

## Running a Session

### Session Runner Layout

The Session Runner is a three-column live-game interface. It works with a full prepped scene list, a handful of beats, or nothing at all — the centre column is never empty.

- **Left column — Scenes** — tonight's scenes as a menu, not a track: click any scene to enter it, in any order. A scene you started and stepped out of shows as paused so you can come back to it; **Pull a scene from the shelf** adds any prepped scene from any adventure, and each scene's small **put back** control returns it to the shelf for another night. Your Strong Start is at the top; **Open threads** (loose ends, plots, leads and scenes still waiting), beats and your spotlight strip live here too.
- **Center column — the active scene and the Stage** — with a scene open, its own words come first: the read-aloud text, then your GM notes, with **Done**, **Next Scene** and **Set Aside** beside the title. The Stage follows (where the party is, who is with them, what is happening), then the place, the people, and the scene's skill checks and rewards. The location card and the NPC cards show everyone and everywhere present, scene or Stage, with what you already wrote about them: a person's look, where they are mentioned (three titles, then **and N more**) and what they carry; for a place, what is kept there and where it is mentioned. With no scene open, the Stage is at the top.
- **Previously...** — last session's recap, folded, and on a phone or tablet what is still open with the session it came from. It sits right under the Stage when no scene is open, and at the end of the column when one is. **Read the whole recap** opens it.
- **Right column — Quick Tools** — DM Coach shortcut, Complicate This (with the dormant-material shelf), GM Intrusion, Extras, Quick Tables, dice roller, Leads & Lore, Quick NPC Generator, and your active plots with their status and countdown clocks

On a phone or tablet, the three columns become tabs, and your Strong Start opens above everything else in **Active** as the session begins. Press its heading to fold it. Every tool is in the **Tools** tab, and each one answers right under its own button.

### The Stage

The Stage is the live truth of the table, independent of any prepped scene. It answers three questions and nothing else:

- **Where is the party?** Pick a place from your locations, or just name one — "a nameless roadside shrine" is fine. A named place can be promoted with **Save as a location** the moment it turns out to matter.
- **Who is here?** The active scene's own cast appears as fixed chips; anyone you add appears as a chip you can take off stage again. Take off someone you made up tonight and they leave the scene they were made in too, even after the party has come back to it. **Add someone** searches your NPCs by name or other name, or puts someone new on stage from a name alone. Anyone you make up at the table, there or with Quick NPC, Extras or **Make this canon**, joins the scene that is open, so they are still in it when the party comes back. In a session you prepared, each scene shows its own people, minus anyone you took out in prep. When you add someone, two groups come first: **Also in this scene as written** is anyone the scene names who isn't showing in it, and **Expected tonight** is anyone you planned who isn't in a scene. Places work the same way. People the scene was written with who aren't showing are also named on the Stage itself, under **Also in this scene as written**: tap a name to bring them on.
- **What's happening right now?** One line. Press Enter or click away to keep it.

Entering a prepped scene clears the Stage, because the scene now says where you are. Finishing a scene with **Done** (or stepping out with **Set Aside**) hands the scene's place and people back to the Stage, so the room persists after the script runs out. Someone you made canon but have not said the party met stays in the scene. Every change — a move, an arrival, a departure, a new "now" — is logged to the Running Log, which is how an improvised night gets a timeline for the recap without anyone typing it.

Everything that reads the scene reads the Stage too: the NPC cards with their voice notes and logged lines, the people the Combat Tracker offers for a fight, Complicate This, and the DM Coach's picture of who is in the room.

### Scenes as a Menu

Nothing in tonight's list has to be played in order, or at all. Enter a scene and the one you were in stays *started*, not finished — it shows as paused in the list until you return, finish it, or put it back on the shelf. A scene you pull from another adventure carries a small label saying where it came from. Scenes you never reach stay exactly as they were, ready for another night, and the Callback Machine treats them as material to spend.

### Beats

Beats are a loose checklist that belongs to the session as a whole, not to any single scene — quick one-line prompts for what might happen tonight rather than a fully worked-out plan. List a few from the Session Prep Wizard before the table sits down, or add one straight from the Scene List panel while you play. Check one off when it lands, edit the wording if the story bends, or remove it if you never got to it (**Undo** puts it back for ten seconds) — nothing here is locked in, so jot down more than you expect to use. Press the small **play** control on a beat to make it the Stage's "what's happening right now".

### Spotlight Tonight

Under the beats, **Spotlight tonight** lists your players' characters with how many running-log notes named them, or the person who plays them, so far this session. A character reading "quiet so far" is not a warning — it is a nudge to look their way in the next scene. Tonight's Table keeps the same reading across sessions.

### Running Log

The Running Log sits at the bottom of the Session Runner. On a phone held sideways it folds to one line, so the scene keeps the screen; tap that line to open it. Use it to capture notes without leaving the screen:

- Type a note and hit Enter (or use the **voice button** to dictate hands-free via browser speech recognition)
- Tag notes as Combat, NPC, Decision, Loot, or Discovery
- Use `@` to mention entities by name — they become clickable links
- Toggle **Important Only** to filter the log to highlighted entries
- Deleting a note offers **Undo** for ten seconds, which puts it back in its place
- System events such as scene transitions, moves and arrivals on the Stage, dice rolls, NPC creation, and plot-clock ticks are automatically logged with color-coded icons
- A lead one character learned is logged as “Aria learned: …”, with both the lead and character chips; it does not imply party sharing
- A lead the party learned ("Party learned: …", from **Party learned this** in Quick Tools, the Callback Machine or Leads & Lore) is logged too, in plain text

### Voice Capture

Tap the microphone icon in the Running Log to start voice capture. RealmWeaver uses browser speech recognition to transcribe your words in real time. Speak naturally — the captured text appears as a note entry. The microphone button only appears in browsers that support speech recognition.

For a longer-form transcript, open a Session Log and use **AI Scribe**, which streams audio to Google's live transcription service and appends the result to your running notes. AI Scribe requires a Google Cloud API key, which you add in Setting Overview under **Live transcription**; if the connection fails you get a toast telling you to check the key.

Recorded the night with another tool? Open the session's page, during play or afterwards, and press **Import transcript** to add a .txt or .vtt file to its Scratchpad. Each speaker's words go on a line of their own, without the timestamps.

### Make This Canon

Hover over any note you typed yourself in the Running Log (tap it on mobile) and click the **Make this canon** icon to turn it into a real entity. RealmWeaver proposes a name from the note's leading phrase — edit it if you like — then pick New NPC, New Location, New Item, or New Note and click Save. A new NPC joins the scene that is open. Tick **The party met them in this session** and they go on the Stage too, which logs that they came in; leave it unticked for someone the party has only heard of. Either way the promotion is logged to the Running Log, and the note shows **Made canon** with a link to the new entry in place of the button. Nothing is ever promoted for you: Cancel throws nothing away, and a note you never promote stays exactly as valid as it always was.

You get the same **Make this canon** button on a session's structured notes in the Session Log editor, so you can turn a note into an entity after the fact too — reviewing a past session works the same way, just without scene-linking or Stage placement, since both only make sense mid-session. For a new NPC there, tick **The party met them in this session** if they did, and it counts toward when they were last seen. The promotion note lands in the log you are reviewing.

### Quick NPC Generator

In the right panel of the Session Runner, the **Quick NPC Generator** lets you create a new NPC on the fly without leaving the runner. The new NPC is immediately added to your campaign, put on the Stage and joined to the scene that is open. The preview shows everything that will be saved: their look, manner, voice and wants, with the rest under **Also saved with them**. **Edit** opens all of it, so you can change a line, clear it, or leave out a piece of their past. **Regenerate** keeps the draft you have, with your changes, until a new one arrives. You can fold the panel and come back to the draft.

### NPC Voice at the Table

Every NPC has an optional **Voice** field in their editor — accent, cadence, verbal tics, register ("clipped sentences, never uses contractions, calls everyone 'pet'"). When that NPC appears in the live scene, their voice notes sit near the top of their card, right under how they look, where you glance before speaking.

Beneath the voice, the card shows the NPC's most recent **logged lines** — press **Log a line** on the card (or **Log this line** in the DM Coach's roleplay tool) to save something they actually said at the table. The AI reads both when it roleplays that NPC, so Serah still sounds like the Serah your table has heard, not the one on a six-month-old character sheet.

### Complicate This, GM Intrusion, and the Shelf

**Complicate This** in Quick Tools samples two or three pieces of your world's dormant material — an offstage NPC, a lead not yet learned linked to someone present, a stalled thread, a scene you prepped and never ran — and asks the AI for one complication that brings them back into the scene. Nothing to type: press it, read the card, **Use It** to log it or **Another** for a fresh draw. If a secret was spent and the party found it out, **Party learned this** records it in one tap: the session where you used the complication gets "Party learned: <its title>". The button reads **Recorded as learned** only after the record is saved. Switching sessions keeps that learning with the complication; if its session was deleted, the tap reports failure. Both actions stay with the campaign that generated the complication. The people currently on the Stage count as present, not offstage.

**GM Intrusion**, next to it, is the other live-complication button — and it needs nothing established first. Where Complicate This spends something your world already has lying around, GM Intrusion introduces a brand-new twist on the spot, straight from the Cypher System's own GM Intrusion technique. It works in your very first session, before anything is dormant to spend. Press it, read the card, and either **Use It** — which logs it to the running log — or hit **Another** for a different twist.

Under Complicate This's card, **Browse dormant material** opens every piece of dormant material your campaign is carrying — offstage cast, leads not yet learned, stalled threads, unused scenes — grouped and laid out for you to read. The last group, **Not yet on stage**, lists the people you wrote whom no session has used: five first, and **Show all** for the rest. **Complicate This** never draws them at random. A person who is recorded dead, undead or missing says so, and you can still spend them. If you already know exactly which thread you want to pull back into tonight, click **Spend this** next to it instead of pressing Complicate This over and over hoping the random draw lands on it. The AI gets what you wrote on that record, secrets included, as notes for you alone, and introduces somebody the table has not met. Spending a piece writes the same kind of complication card, with its own **Use It** to log it.

### Looking something up at the table

**Look up lore** finds people, places, factions, items, lore, leads, plots, scenes, session log lines, recaps and prep notes, by name, other name or text. Names come first. Press a row to read it without leaving the table; **More on** opens its quick card, and **Mentioned in** looks up a record that names it. A lead says whether the party knows it, only some characters know it, or it is not yet learned. It looks through everything your sessions hold: each log line and its tags, what the party learned outside a session, who fought and what you noted of them, the place typed on the Stage, recaps, loose ends and prep notes. A line you took back stays out.

### Extras and Quick Tables

When a scene needs bodies in it and none of them matter yet, **Extras** in Quick Tools hands you four to six names with one vivid detail each — a scar, an accent, a nervous habit — nothing more. **Copy all** puts the whole list on your clipboard to read straight off; **Promote to NPC** turns any one line into a real NPC, linked to the active scene if one is open (or put on the Stage when none is), with everything else defaulted so you don't have to fill out a form mid-session.

**Quick Tables** rolls instantly, with no AI wait — Tavern Interruption, The Watch Notices, A Rumor Making the Rounds, Complication on the Road, and What's in the Pocket, ready the moment you expand the panel. Click a table to roll it and read the result off the card; **Log it** writes the roll straight into your running notes.

### Plot Clocks at the Table

Active plots in Quick Tools show their **countdown clock** and **If ignored** move when they have one. Click the small arrow to tick the clock when the fiction says time passed — the tick lands in the running log — and when it runs out the panel says so. See [Plot Pressure](#plot-pressure-clocks-and-if-ignored) for setting them up.

### Session Timer

A live session timer displays in the Session Runner header, counting up from when the session started. The start time persists if you navigate away and return.

### Combat Tracker

Access the **Combat Tracker** from the quick tools panel or the sidebar. Add combatants (NPCs, player characters, or ad-hoc monsters), set initiative values, track current/max HP and AC, add condition labels, and advance through rounds. Each combatant also has a freeform **Notes** field for resistances or tactics reminders.

Opened during a live session with nobody
fighting, from the Session Runner or the sidebar, it seats every saved hero with the level, AC and HP on their sheet. It does not know which players are here
tonight, so take off anyone who is away.

Details worth knowing at the table:

- **A fight you prepared** for the scene on stage is offered at the top: press **Start this fight** to bring it in.
  Nothing comes in by itself. While it runs, **Zones & Tactics Brief** keeps what is at stake, the twists and the turns
  you wrote, with their cues, under **What you prepared**.
- **On stage** lists the people in the scene and on the Stage who are not in the fight. Tap **+ name** to bring one in,
  or **Everyone**. Nobody on stage joins by themselves.
- **Wounds carry over** from the last fight each hero was in this session, with a maximum you raised at the table: the
  line at the top says who is still hurt, and **Full HP** puts every hero back to their maximum. A new session starts
  everyone at full.
- **Several of one creature** are numbered as you add them: *Dock Guard*, *Dock Guard 2*, *Dock Guard 3*. The Roster
  stays open so you can tap again, and says who came in. Its search finds people by their other names too.
- **HP not on file** shows as **?**. Type the HP once and both numbers are set. Until then there is no damage to deal,
  and nobody reads as down.
- **Sort by initiative** reorders the list without changing whose turn it is. Sorting mid-fight never skips or rewinds a turn.
- **Next Turn** wraps around the order and advances the round, and brings whoever is up to the top of the list with
  their whole row open. There is currently no Previous Turn.
- **More / Less:** with more than three in the fight, the other rows show only what a turn needs: initiative, name, AC,
  HP, the damage box and conditions. **More** opens one and keeps it open until you press **Less**.
- **Remove** takes someone out of the fight. **Undo**, for ten seconds, puts them back with their HP, conditions and notes.
- **Stat block**, in an open row, shows what that person or creature can do: speed, ability scores and any
  saving throw of its own, traits, attacks and other actions, and how it fights. Someone without a stat block shows the stats you wrote on their page.
- **HP bookkeeping:** the HP field and ▲/▼ steppers allow manual values, including values above maximum or below zero. The typed **Damage** action floors HP at zero; **Heal** caps it at maximum. There is no separate temporary-HP pool or death-save tracker here.
- **Conditions** can be added and removed, with optional durations counted in full rounds. They do not track concentration.
- **Difficulty** tells you how hard the fight looks for your party: **Low**, **Moderate**, **High** or **Beyond High**. It uses the current 5.5e rules (SRD 5.2.1): it adds up the foes' XP and compares it with what your party's levels can take. A crowd is not rated harder just for being many, so allow for the extra turns yourself. It is information, never a limit. Check the heroes' levels and the foes' CRs. Is someone helping the party, like a friendly watchkeeper? Tick **Party's side** beside their CR: they keep their turn, and the estimate leaves them out. The lines underneath name the foes it used and anyone it left out.
- **Zones & Tactics Brief**, under the difficulty estimate, keeps who stands where. Type an area's name (*Rafters*, *Pier*) and press **Add zone**; each zone shows how many stand in it, and its **×** removes it and leaves those combatants unassigned, and takes away every way to it. **What the zones are like** shows the tags, the ground and the ways you wrote at the place, to read only. Once there are zones, a menu beside each combatant's name puts it in one (a hidden or GM-only combatant is marked *(hidden)*). The line below holds a short **Tactics brief** for the fight: the foes' goals, what sets them off, their morale, the cover. When the encounter carries a plan, its title shows as **Plan:**. 
- **Escape** closes the Combat Tracker slide-out. If a dialog is open on top of it, Escape closes that dialog first and leaves the tracker open.
- **End Combat**, at the top of the tracker during a live session, is one press. The fight is kept whole with this session, the running log says how long it lasted and how everyone stood, and the board is cleared. The players' recap uses only the first of those two lines, never the foes' HP. **Undo**, for ten seconds, brings the fight back exactly as it was and takes the lines away. Ending the session keeps a fight still running too, without the two lines.

### Dice Roller

The Dice Roller lives in the Session Runner's quick tools. Type a formula (`2d6+4`, `4d6kh3`, `2d20kl1`) or use the preset buttons. `kh`/`kl` keep the highest or lowest N dice — handy for advantage, disadvantage, and ability-score rolls.

Every roll lands in a **History** list. Each history entry is a button — click it (or focus it with Tab and press Enter) to log that roll into the session's running notes, optionally with a note of your own. Logged rolls record the dice that actually counted toward the total, so a `4d6kh3` entry logs the three kept dice, not all four. Logging the same roll twice creates two separate log entries rather than overwriting the first.

---

## After the Session

### Session End Wizard

When you click **End Session** in the Session Runner or on the session's own page, the **Session End Wizard** opens and guides you through five steps:

1. **AI Recap** — the wizard reads the notes you captured in the Running Log and your Scratchpad, an imported transcript included, and writes a summary, also looking for unresolved loose ends. It says what it was written from. It runs automatically on open once you have five or more logged notes; with fewer, it waits for you to click **Generate AI Recap** (sparse notes produce unreliable recaps). The generated text is fully editable, and **Regenerate** re-runs it, with **Put mine back** under the box to return what you wrote. If generation fails, the error is shown inline with a **Try Again** button.
2. **Plot Status** — for each plot linked to the session, click it to cycle Advanced → Stalled → Unchanged
3. **Loose Ends** — last time's open lines come first, ticked: they stay on your list until you untick them. Add your own, and press **Add** beside any the AI suggests that you want; the rest are not saved. All of these carry forward into the next session. If the session has beats you never checked off, one click folds them in here too, so an unplayed idea survives to next week instead of vanishing
4. **Player Recap** — the AI generates a player-facing version of the recap (spoiler-free) you can copy and share with your group
5. **Save and End** — saves everything and closes the runner

Everything the wizard collects — the GM recap, loose ends, per-plot progressions, and the player-facing recap — is written to the session log when you finish. Reopening the wizard on a session that already has a saved recap loads those values back in rather than starting blank, so a second pass edits your existing text instead of overwriting it with an empty field. Closing the wizard before then asks first if you have written or generated anything that isn't saved.

### Ask the Table

Between sessions, open the **DM Coach** from the header and switch to the **Ask the Table** tab. One click on **Generate** produces four or five short, warm check-in questions worth sending your players — nothing to type. When you have noted what a player wants more of on their character (see [Editing Entities](#editing-entities)), the questions lean on it; otherwise they draw on the campaign as it stands. Copy any line, or all of them; this tab does not log or save them for you.

### Notes: Digest and Questions

The **Notes** page can write a **story digest** of your notes and session logs, and answer a question about them ("What did we promise the harbourmaster?"). Answers cite the notes they came from, so you can open them and check.

### Session Logs

All session data is stored in **Session Logs**, accessible from the sidebar. Each log records the adventure played, planned scenes, running notes, structured note entries, plot progressions, loose ends, the GM recap, and the player-facing recap. You can edit any field after the session ends. A finished session's page leads with what happened: the recap, what is still open, and the notes. What you had planned is folded below, under **What you planned**. Only one session can be live at a time — the **Start Session** button on a session log is disabled while another log is already active.

**Start Session** in the log editor makes that session and its first planned scene active while keeping you on
the editor page. It dates the session to now, unless you typed a date. A typed date gives way to today when it is still to come or when a finished session is dated after it, so a plan that slipped counts as your last session once you run it. Entering an old night after the fact? Set its date on the finished session's page. Beside it, **Run as human DM** makes the session live and opens the Session Runner; it also works
while another log is live, which then returns to planned. **End Session** opens the
[Session End Wizard](#session-end-wizard), just as it does in the Session Runner. Finishing it archives any active
encounter in the log and clears the campaign's active session and scene. The campaign's
people, relationships and history remain available for the next session.

A planned or active session also offers a **Prep Sheet**: one clean printable page assembled from what prep already collected — your strong start first, beats as a checklist, the planned scenes with their opening lines, checks, and rewards, the cast and places, active threads, and the leads not yet learned, those linked to tonight first and then, under "For any scene", the unlinked ones (headed "Leads & Lore"). Preview it, copy it, or download it and run the whole night from a single page.

---

## Advanced Features

### World Simulation

Access from the header under the tools menu. The **World Simulation Wizard** lets you fast-forward time between sessions and see what your world has been doing without the players:

1. Choose an elapsed-time prompt (1 day to 6 months). This does not advance a campaign clock.
2. Click **Simulate World** — the AI reads what your factions, NPCs, locations, plots and adventures say now (the first 10 NPCs and places, and 5 plots and adventures) and drafts narrative proposals, rated as Minor, Major, or Critical.
3. Review each proposal and the specific text edits it suggests. An approved edit replaces the whole field, so **Before** shows the text you have saved, and a line says so if you changed it after the AI read it. The AI can only edit records it was shown.
4. Approve or reject individual proposals. Every one starts approved; **Reject all** starts from none.
5. Click **Apply approved changes** — what happened is kept as one Campaign Note, and only valid edits to allowlisted entity text are saved. The confirmation reports the fields and campaign entries that actually changed; same-value, invalid, missing, or rejected edits count as no changes. Click **Done** to close.

The note holds the title and story of every event you approved, under a title such as "While the party was away: a week", so you can read it back or tell the players. Rejected events are not kept, and the campaign's date does not move. The writable text includes NPCs (description, traits, backstory, motivations, secrets, stats, example quote), factions (description, goals, alignment, resources, influence), locations (description, secrets), plots (description), and adventures (hook, theme). Structural data such as entity IDs, relationship links, and faction membership is never modified, so a bad suggestion can reword an NPC but cannot rewire your campaign.

This is useful before a time-skip, to simulate faction politics while players were off-screen, or to give the world a sense of momentum.

### Continuity Checker

Access from the header. The Continuity Checker scans your entire campaign data against thirteen rule-based checks and surfaces issues at three severity levels:

- **Errors** (red) — definite problems, such as scenes referencing deleted NPCs
- **Warnings** (amber) — likely issues, such as an adventure with no scenes
- **Info** (blue) — notable gaps worth reviewing, such as NPCs without a faction, a plot whose countdown clock has run out while the plot is still active, or the four mystery notes from [Leads & Lore](#leads--lore) (a vital answer with fewer than three clues, an answer no clue points at yet, a lead nothing links to yet, a learned answer whose clues aren't recorded as learned)

The header's red count adds up errors and warnings only, so leads you keep unlinked never light it.

Click any issue to navigate directly to the entity with the problem. Press **Hide this** on an issue you set up that way on purpose. It stays hidden for that campaign on this device and leaves the header's count. **Show them** under the list brings hidden issues back into view, and **Put it back on the list** undoes it. An issue whose problem changes, or that was solved and returns, is listed again. Run the checker before session prep to catch problems before they surface at the table.

The checker deliberately does not flag items that no lore article references — an item can legitimately live in a scene's rewards or in a player's pack, and the app has no way for you to "fix" the flag.

### Leads & Lore

Available from the **Quick Tools** panel in the Session Runner, and from the sidebar in every mode (unless you switched it off yourself). It lets you catalog four types of information:

- **Secrets** — hidden truths players do not know yet
- **Clues** — discoverable hints pointing toward a bigger truth
- **Revelations** — the big answers a mystery is building toward
- **Rumors** — hearsay that may or may not be true

Each entry can be linked to specific entities — the NPC who holds the secret, the location where the clue can be found, the faction the revelation implicates. Use the category filter tabs to focus on one type at a time, and record that the party learned an entry when the moment comes. The entry goes in the live session's log, or in a log called "Outside a session" when no session is running. Press **Party learned this**, or **One character** and their name; **Take back** undoes either one. On the Leads & Lore page each linked name opens its record, an open card lists the scenes it is tied to under **In the scenes**, and **Hide learned** keeps what is still to find. A lead's own people and places list it on their pages too.

**Wire your mysteries together.** A clue can name the revelation it *supports*, and a revelation can be marked **vital** with a "clues needed" count (three by default — the classic three-clue rule: give a vital answer three independent paths, so one missed clue never dead-ends the mystery). Every revelation card shows its count at a glance, like "1 of 3 clues," and the **Continuity Checker** leaves you a note when a vital revelation could use another clue, when no clue points at an answer yet, or when a lead isn't linked to anything. These are only notes: you can bring any lead into play however you like.

**Generate ten, keep what you like.** One button asks the AI for about ten fresh secrets and clues drawn from your world. They arrive as checkable cards — keep the ones you like, discard the rest for free. Kept entries arrive unrevealed, ready to wire in. Over-preparing is supposed to be cheap; now it is.

**Here now.** When a scene is live, a one-tap filter narrows the list to what's deployable in the room — secrets linked to this scene's cast or its location.

### Relationship Graph

Open **World Graph** in the sidebar. The **Relationship map** shows how your entities connect:

- **Nodes** use each entity type's own accent color — NPCs (amber), locations (emerald), factions (violet), items (sky), adventures (orange), scenes (blue), and articles (cyan) — the same colors used on dashboard cards and search badges
- **Edges** show relationships — faction membership, scene links, location hierarchy, article references
- **Click** any node to jump to that entity's editor
- **Zoom and pan** to explore dense connection webs
- **Toggle entity type filters** to reduce clutter

The graph is keyboard-navigable: press **Tab** to step through nodes (the focused node gets an amber ring) and **Enter** or **Space** to open the focused entity. Each node carries its entity name as its accessible label, and the graph itself is labeled for screen readers.

The graph uses D3 force-directed layout and updates as your world grows.

#### Region maps

Select **Region maps** in World Graph to see a place's region map with its pins. Switch on **Who holds each place**, **Ways between places**, **Lairs** or **Where the party has been**. Every layer is read from your records, and the list beside the map says the same. **Where the party has been** counts each prepared scene you took live and each place you moved the party to. Select a pin to see what is known of it and to open its record. Nothing is saved on the picture, and only you see it.

### Plot Timeline

Found inside the **Plots** view. The Plot Timeline shows each of your active plots as a horizontal row, with sessions as columns. Each session you have played is a column, oldest first, and the timeline opens at the newest. A dot shows the mark you gave the plot that session: Advanced (filled), Stalled (ring) or Unchanged (hollow). A small dot, **In play, not marked**, means the session was linked to the plot and you did not say how it went. A check beside a plot's name means it is resolved. When at least one of your last three sessions marks a plot stalled or unchanged, and none advanced it or only links it, a note says it hasn't moved.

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

**Your text** — paste an adventure, notes or a wiki article, or open a text file (`.txt`, `.md`, `.json`). The **Adventures** page of a campaign opens the wizard here with **Bring in an adventure from text**; **Read my text** starts it. When your text sets out scenes or numbered areas, the wizard is asked to keep every one, in order, with its boxed text as written and its clues in the scene's GM notes. Loose notes are shaped into scenes for you. For a PDF, copy its text and paste it.

**Keep my text as a campaign note** is ticked when the results come from your text. It saves your text word for word in **Campaign Notes**, tagged `Source`, under the file's name or its first line and the date. The note is the original to search and quote; your scenes and people are what you run. Bringing in the same text again does not make a second note. Untick the box to add only the records. Untick every record to keep only the note.

**Chat mode** — an iterative approach where you build content conversationally.

After generation, preview all results, edit individual entities, select which ones to add, and discard anything that does not fit. Nothing is committed until you approve it.
If you close the wizard with words or results you have not added, it asks before discarding them.

In **Review relationships**, check each suggestion you want to save. Evocation can propose
a faction membership, leader or headquarters, two characters’ relationship, a lair owner, a place’s parent
or controlling faction, a travel route or an item’s starting holder. A choice you made yourself in
Detailed mode is already selected. Edit a record to correct the target or resolve a missing link.
If you leave out a destination, the route is left out too. Check the warnings before
saving. A route or relationship with text still needs a destination or person.

Choose or clear a faction’s headquarters on its **Overview** tab and its leader on **Members**. While it has no headquarters, Overview offers up to three places it already controls.
A leader can belong to another faction. Changing the leader leaves the roster alone.
In a scene, a player character can be a **Mention only** reference. This preserves the
connection without placing that character among the NPCs the GM expects to play.

Template imports keep explicit memberships. Describing someone fighting a named faction can
add a reference to that faction. To make the person a member, choose the faction in their editor.

### Style Matching

Found in the **Campaign Setting Editor** under the Writing Style Profile section. Once you have at least five entities with descriptive text (NPCs, locations, adventures), click **Generate Style Profile**. The AI reads a sample of your descriptions and produces a 200-word style guide that captures your writing voice — tone, vocabulary, sentence structure, use of metaphor, thematic preferences.

Once saved, this profile is automatically injected into every AI generation prompt. The result is AI content that reads like *you* wrote it. You can regenerate the profile as your campaign grows, or clear it to return to the AI's default voice.

---

## Keyboard Shortcuts

### Command Palette (Ctrl+K or Cmd+K)

Press **Ctrl+K** (Windows/Linux) or **Cmd+K** (Mac) to open the Command Palette. It searches the full record content of the current document, including fields that are not shown in collection cards, and labels the search with the open document's name and kind. Each result shows the line that matched and which part of the record it is from. Leads are found here too, each with who knows it; choosing one opens it on Leads & Lore. It also finds a page by everyday words: monsters or stat blocks for the Bestiary, clues for Leads & Lore, threads for Plots & Arcs, recaps or session logs for the Session Timeline, players for Party & Characters, settings for Setting Overview, and books for the Lorebook and Reference sources. A record with that name comes first. Results are limited to actions valid for that document kind. Press **Enter** or click a result to navigate. Press **Escape** to close.

The Command Palette also shows **Recent Items** — the last several entities you opened — at the top when the search field is empty.

Selecting a scene from the Command Palette opens that scene directly, not just its parent adventure.

The Command Palette also finds a zone of a place, such as "rope bridge", by its name or tag. Choosing one opens the place at its battlefield, at that zone.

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

- **JSON** — a full copy of the campaign, for backups and for moving it to another device. The pictures of places stay on this computer: the file holds links to them, and the export window says how many.
- **Obsidian Markdown** — one file (`.md`) to read, print or open in Obsidian or any Markdown editor. It holds your people, places (with their zones, and what is pinned on their pictures), lore, leads (with where each was learned), plots, adventures, notes, characters and session records. Records that share a name are numbered, such as Guard (1) and Guard (2). It holds your secrets too, so don't hand it to players: its first line says so. Full character sheets, stat blocks, fight details, dice rolls and your style settings are only in the JSON file.

### Importing

- **Campaign JSON** — re-import a previously exported RealmWeaver campaign
- **PDF Character Sheets** — upload a PDF character sheet for a player character; the AI parses it to extract name, class, level, stats, and backstory automatically. Files are capped at **3 MB** — larger PDFs are rejected immediately with their size in the error message rather than failing partway through upload. Most character-sheet exports are well under this; if yours is not, print it to a smaller PDF or export a flattened copy.

**What you see after an import.** A clean import shows a success toast naming the campaign. If your library already has a campaign with that title, the import's title says the day it came in, such as Saltmere (imported Dec 23). If the file needed repairs — a field that was not a list and got reset, entries dropped for missing IDs, a legacy `name` field migrated to `title` — you get a single toast listing every warning, so nothing is lost to a toast queue that only shows three at a time. Read it before you start editing; it tells you exactly what was changed on the way in.

Files exported by a **newer version of RealmWeaver** are rejected outright with a clear message rather than partially imported. Update the app first.

### Data Storage

RealmWeaver stores all data in your browser's **localStorage**, falling back to **IndexedDB** if localStorage runs out of room (see [Saving, Backups, and Multiple Tabs](#saving-backups-and-multiple-tabs)). This means:
- Your data stays on your device — nothing is sent to a server except AI generation requests
- Data persists between browser sessions
- Clearing browser data or cookies will delete your campaigns, backups and all — export regular backups
- Data is tied to your browser; a different browser or device will not see the same campaigns

---

Happy weaving, Dungeon Master.

**Pictures of places** are too large for the browser's storage. They are files in `~/.realmweaver/pictures` on this computer. Copy that folder too when you move to another computer.
