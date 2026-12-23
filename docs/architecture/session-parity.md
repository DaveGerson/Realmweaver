# In-person session parity with the AI DM app

Realmweaver holds every tool a human GM uses at a real table that the AI DM app has. The AI Dungeon Master is the one thing
left out. Checked against the AI DM app's `main` at commit `6957869c` (its pull request 808) on 2026-12-23.

## What a GM can do here

| Moment | In Realmweaver |
|---|---|
| **Prepare** | Tonight's Table, the prep wizard (standard and lazy), leads for tonight, loose ends carried forward, drafts, a one-page prep sheet, saved modules from another campaign |
| **Prepare a fight** | Stat blocks, tactics briefs, a bestiary, battlefield zones with their ground and ways, AI zone drafts, lairs, a scene's prepared fight and how hard it looks |
| **Map it** | Pictures and maps on a place, pins on them, and region maps with layers for who holds a place, roads, lairs and where the party has been |
| **Bring players in** | D&D Beyond link or JSON, PDF, another campaign, a new sheet; re-import after a level-up; 5.5e, Kids on Bikes, Draw Steel and Blades in the Dark sheets |
| **Run the table** | The Stage, scenes in any order, beats, running log, lore lookup, combat tracker with zones and phases, dice, quick tables, plot clocks, "Party learned this" for the party or one character |
| **Wrap up** | Recap, plot changes, loose ends, who appeared, a player recap, all saved in one step |
| **Between sessions** | Story digest and questions over your notes, world simulation, continuity checks, a second table for another group |

The two apps also share one look: see [look-and-feel.md](../design/look-and-feel.md).

## What is left out, and why

| Left out | Why |
|---|---|
| The AI narrator, its play table and its agents ("played by", key figures) | This is the AI DM |
| The game engine, host service and Neo4j store | They exist to run AI games. Realmweaver saves in the browser |
| Voices, painted scenes, and scene moods and weather | They dress the AI DM's narration. A person's or place's own page still keeps its mood, weather and drawing |
| Write-back from an AI game, game copies, and shared worlds | They connect AI games to a campaign. A copied campaign or a second table covers a human GM's need |
| The GM screen's audits of the AI, spoiler checks, and table and DM-flavour settings | They steer or check the AI DM |
| "Play with the AI DM", play-test, and "share with the DM" switches | They start or feed an AI game |
| Handouts, the house rules editor, the live character tracker, guided level-up and dice sounds | In the AI DM app they open only inside an AI game and keep their data on its host. Here, a levelled-up sheet is re-imported or edited by hand |
| AI portraits and crests, and saved design snapshots to compare against | They run on the host. A portrait can still be added from a picture file |
| Player views of maps and pins, the trip planner, and keeping a scene painting for a place | They belong to the AI DM's table |
| The semantic index ("Graffiti") and the book library | They need the AI DM app's database and host |
| Installing it as an app | It needs the host to serve the page. Realmweaver runs in the browser tab |
| Research that runs on the host | It needs the host service. Lore lookup, the notes digest and questions cover it from the campaign itself |
| The archive for deleted campaigns | It lives on the host. Here, deleting asks first, and JSON export is the way to keep a copy |

Files move both ways. A field only the AI DM app uses is carried through JSON import and export untouched.

## Keeping it true

`e2e/session-journey.spec.ts` plays one whole in-person session. When the AI DM app gains something a human GM would use at
the table, add it here and to that test; when it gains something only the AI DM uses, add a line to the second table.
