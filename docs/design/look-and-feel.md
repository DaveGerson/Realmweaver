# Look and feel

Realmweaver wears one of two looks, chosen by the screen and never by a setting. Both come from the RealmWeaver AI DM app,
so the two apps read as one family. This page is the one place their rules are written.

| | Classic | Illustrated |
|---|---|---|
| Where | A window 1024px or wider with a mouse | A phone, a tablet, or a narrow window |
| Feel | Ink and gold: near-black slate, matte gold | A printed book: warm paper, or candlelight in the dark |
| Chosen by | `utils/uiStyle.ts` (`useUiStyle()`) | The same |
| Light or dark | Always dark | The reader's choice in **Display settings** (`utils/pageLight.ts`) |

`App.tsx` writes `data-ui-style` and `data-folio-polarity` on the shell. `index.css` holds every colour.

## Type

Fonts are self-hosted (`@fontsource-variable/*`, loaded in `index.tsx`); the page's security policy allows no remote ones.

| Class | Face | For |
|---|---|---|
| `font-sans` | Geist | Controls and labels |
| `font-serif` | Literata | Names and prose |
| `font-display` | Cormorant Garamond | Titles of 20px or more |
| `font-mono` | Geist Mono | Dice and code |

## Classic

- `slate-*` is ink and `amber-*` is gold. Never `stone-*`. Gold takes dark ink (`text-slate-950`), never white.
- Cards are `surface-card` or `bg-slate-900` with a hairline `border-white/[0.07]`. A page starts with `PageHeader`.
- One gilded button (`<Button>` primary) on each surface: the thing to do next. Everything else is secondary or ghost.
- A dialog is `DialogShell` around `DialogPanel`, `DialogHeader`, `DialogBody` and `DialogFooter`.

## Illustrated

- Most screens are the Classic ones, recoloured by the `[data-ui-style="illustrated"]` rules in `index.css` §8. A new
  colour class there can come out as pale text on pale paper: `e2e/light-theme-contrast.spec.ts` measures every screen.
- A person, a place, the title and the campaign list have pages of their own, built from `components/common/page/`. Their
  root is a `Page` (`rw-page`), and they use only the six `rw-*` colours: paper, plate, ink, soft, rule and rubric.
- A person or place reads as prose. Double-click a line, tap it and press Change, or press Enter on it, to edit it where it
  stands. Leaving keeps what was typed; "Put it back" undoes it. Secrets are covered until opened.
- `RecordLayout` picks the page or the Classic form (`ClassicNpcEditor`, `ClassicLocationEditor`). Both edit the same draft,
  so turning a tablet loses nothing.
- A record can carry its own `pageMood`, `pageWeather` and `plateDrawing`. A place without them takes them from the place
  above it (`utils/pageAtmosphere.ts`).

## Both

- Layers, low to high: content, header 60, drawer 70, pop-ups 95, dialogs 100, banners 105, toasts 110.
- Controls a finger uses are at least 44px tall.
- Icons come from `common/Icons.tsx`. Entity colours come from `ENTITY_TYPE_CONFIG`. Indigo belongs to RealmChat alone.
- Each open screen has an address (`utils/appRoutes.ts`, `hooks/useUrlNavigation.ts`), so Back, Forward and reload work.

## What a prep or table tool does

- The answer opens under the control that asked for it, and moves no other tool.
- Cancel and a failure bring the last answer back, with the GM's changes to it.
- Prepared things are offered, one press away. They never start themselves.
- A fold's whole heading is the button (`common/FoldHeading`).
- A control stays where it was pressed, and one that removes something never takes its place.
- A press the store can take back offers Undo for ten seconds. One that cannot be taken back asks first.
- The GM's words outlast an AI draft: the line beside the box offers **Put mine back** (`common/ReplacedWords`,
  `useDraftUndo`).
- People and places are found by any of their names, and someone new is named in the same box.
- A number nobody wrote down says so ("HP not on file").
- A date is a day, in words (`utils/sessionDates.ts`). A plan with no day set shows none.
- One word for one thing. *Loose ends* are the GM's own lines, *Still open* the ones not let go, *Plots in play* the plots.
  A fight has *At stake*, *When* and *What changes*. The opening is the *Strong start*.
