# Working on Dig In

## Rules

1. **Plan first, then wait.** Before editing anything, list the files you'll change and what you'll change in each. Wait for the go-ahead before making the edits.
2. **No git commit or push.** Never run `git add`, `git commit` or `git push`. Make the changes, then stop and say what changed. The owner commits and pushes.
3. **No SQL or database commands.** Never run SQL, `supabase db push`, migrations or any other command that changes the database. Write the SQL (also as a file in `supabase/migrations/`) and hand it over; the owner runs it in the Supabase SQL editor.
4. **The Today log always syncs to the account.** It must never be device-only. Every change is saved on the device first and then sent to the user's row in the `journals` table, and merged with other devices' copies:
   - `src/today/merge.ts`: the merge rules. Every change is recorded with an entry ID, when it last changed, and a record of anything removed. Water is counted per device.
   - `src/lib/journalSync.ts` and `src/today/useJournalSync.ts`: sending the log to the account and reading it back.
   - In `src/screens/Home.tsx`, all saving goes through `store()`, so each change is recorded and then synced. New features that change the log must go through it too.

## How Dig In gets a number

The AI reads what was eaten. The app works out the numbers from a food list we trust.

1. Calories and nutrients come from the food list, multiplied by the amount. The AI never supplies a number for a food that is on the list.
2. Every number carries its source and a trust grade, A to E.
3. An unknown food stays unknown. No assumed numbers.
4. Food data lives in the database only. Never commit food data to the repo.
5. A logged food keeps a copy of the numbers used, so past days never change when the list is updated.
6. No AI instruction or model change ships unless the test set passes.
7. The finish date moves on calories and real weight only. Sugar, salt, fat and processing are shown as their own signals and never change the date.

Where it lives:
- Tables `foods`, `food_names`, `food_portions` and the search function `search_foods` (`supabase/migrations/*_food_list.sql`). Signed-in users read; nothing in the app writes.
- `src/food/calc.ts`: the only place numbers are worked out. No network calls; runs on the phone and the server. A named portion is rounded per portion, then multiplied by the count; grams or ml are rounded once per item; totals are the sum of the rounded items (round half up).
- `src/food/checks.ts` and `npm run food:check -- "<folder outside the repo>"`: every row is checked before it is loaded.
- `npm test` runs the calculator and check tests (Vitest).

## Design system

Styles live in `src/styles/`, in cascade layers: reset → tokens → base → components → utilities.

- **`tokens/primitives.css`:** raw values (palette hexes, type sizes, weights, spacing, radii, motion).
- **`tokens/semantic.css`:** what each colour is *for*. Components read these. The values switch with the ground (`data-ground="charcoal"` or `"forest"`) and the light theme (`data-theme="light"` on `<html>`).

### Semantic tokens

**Text**
| Token | For |
|---|---|
| `--text` | Primary text: titles, headings, bold lead-ins, button labels |
| `--text-muted` | Secondary text: body copy, help lines, descriptions |
| `--hint` | Faintest text: dates, placeholders, small print |
| `--label` | Small lavender labels and section eyebrows (`question__section`) |
| `--live` | Numbers that react to answers as they change |
| `--error-text`, `--error-ink` | Error messages; text on an error fill |
| `--off-plan` | Off plan, softer than an error: a skipped workout, an off day, extras' numbers |
| `--late` | The finish date slipping |

**Surfaces and lines**
| Token | For |
|---|---|
| `--bg` | The ground behind every screen |
| `--surface` | Raised cards on the ground (install steps, panels) |
| `--surface-border` | The border of a `--surface` card; scrollbar thumb |
| `--surface-lip` | The darker bottom edge that makes a card look pressable |
| `--card` | Today's and Journey's big cards (week, journey, install) and the nav bar |
| `--card-raised` | A small control on the ground, one step lighter than a card (the You button) |
| `--sheet` | A bottom sheet |
| `--field` | The text field on a sheet (darker than the sheet) |
| `--second-fill` | The second button on a sheet: a soft fill one tone lighter than the sheet |
| `--key-face` | Quiet containers: answer rows, back button, inputs |
| `--key-line` | Hairline around containers on the dark ground |
| `--key-chip` | Small things inside a container: tags, day circles |
| `--key-edge` | Edge under a `--key-face` container |
| `--lift` | Soft shadow under containers (none in dark, soft in light) |
| `--rule` | Divider lines between rows |
| `--track` | Empty part of a progress bar |
| `--line-strong`, `--box-line` | Dashed drop box and day ring; empty tick box; a sheet's grab handle |
| `--day-off` | A day square for a day that went off plan |
| `--scrim` | The dim behind a sheet and the tour |
| `--float` | Shadow under things that float: the toast, the tour card |
| `--toast` | The toast's fill |
| `--thumb-bg`, `--doodle`, `--art-page`, `--art-page-line`, `--art-bar` | Illustration and thumbnail fills |

**Action and choice**
| Token | For |
|---|---|
| `--action` | The "go forward" colour: main button, progress, done |
| `--action-low`, `--action-lip`, `--action-edge` | The main button's lower half, bottom edge and bright top edge |
| `--on-action` | Text and icons on an `--action` fill |
| `--choice`, `--choice-surface`, `--choice-fill`, `--choice-lip`, `--on-choice` | A selected answer: its outline, row fill, filled tick, edge, and text on the fill |
| `--error`, `--error-lip` | Error fills and their edge |
| `--danger`, `--danger-lip`, `--on-danger` | Erasing or deleting for good: only the Start over and Delete account buttons. Not for error messages |
| `--brand` | The logo's lime, nothing else |
| `--icon-1` … `--icon-5`, `--icon` | Answer icons, one colour each, in that order |

**Non-colour tokens** (in `primitives.css`, no semantic layer): type `--size-12` … `--size-76`, `--weight-regular` (400) … `--weight-black` (900), spacing `--space-1` (4px) … `--space-8` (32px), `--radius-sm/md/lg/pill`, `--lip-sm/md/lg`, motion `--ease-*` and `--dur-*`. Use these directly.

### Rules

1. **Colours come from semantic tokens only.** No hex, `rgb()` or `rgba()` values in components, and never colour primitives (`--char-*`, `--cream-*`, `--grey-*`, `--lav-*`, `--purple-*`, `--hue-*`, `--coral-*`, `--lime-*`, `--forest-*`) directly. Sizes, weights, spacing and radii come from their tokens too.
2. **Reuse what exists before making something new:** `BackButton` (`components/BackButton.tsx`), `.button` and its variants (`button.css`), fields (`field.css`), the `question` screen layout (`question.css`: `question__top`, `question__title`, `question__help`, `question__footer`).
3. **Text levels:** headings and emphasis use `--text`; body text uses `--text-muted`; the faintest small print uses `--hint`.
4. **If a needed style doesn't exist, propose a new token to the owner** (name, value for dark and light, and what it's for) instead of inventing a value or borrowing a token meant for something else.
5. **Sheets are built only from the pieces in `src/today/kit.tsx`** (and its behaviour in `kitHooks.tsx`): `SheetHeader`, `FoodRow`, `RemovedRow`, `AddRow`, `RowList`, `NavRow`, `TypingBar`, `Chips`, `MainButton`, `SecondButton`, `QuietLink`, `NeedsLine`, `QuietLine`, `NumberStep`, `HoldButton`, `QuietList`, `InfoTiles`, `IconLine`. Three button levels: one filled `MainButton` per sheet; at most one soft-filled `SecondButton` (`--second-fill`, no border), for the other real answer; `QuietLink` only for ways out (Change it, Cancel, Not now). One exception: on a sheet with a danger button (`MainButton danger`, `HoldButton`), the way out is a filled `SecondButton` (Cancel, Keep my account). Choices like Walk's times are outlined `Chips`. No sheet gets its own copy of a piece; if one is missing, add it to the kit.
6. **Icon colours live only in `src/today/palette.ts`.** Illustrations and icons (`Art` and its callers) take their hex from there, because `Art` shades each icon from its one colour and a CSS token can't be shaded that way. Every other colour on screen is a semantic token.

### Hard-coded colours to clean up

Found 16 December 2026: 82 occurrences, 60 distinct values. Line numbers as of that date. On 17 December 2026 `today.css`, the Today sheets and `install.css` were moved onto tokens (branch `sheets-match`); what's below is what remains.

**Probably fine to keep, but confirm:**
- `account.css:20`, `inputs.css:127–128`: `#000` / `#0000` in `mask` gradients. Only the alpha matters there, not the colour.
- `src/today/Art.tsx`: `#fff` / `#000` in the icons' masks and shading overlays. Only the brightness matters there.
- `field.css:48–49`: `#FFFFFF` and `#1F1F1F` on the Google sign-in button. Google's branding rules set these.

**To replace with semantic tokens (new ones proposed where none fit):**

`account.css`: sign-in hello and "save your plan" card
- `:16` `rgb(120 94 255 / .22, .07, 0)`: glow behind the character
- `:27` `#121118`, `#1F1E26`: card behind · `:30` `#1C1A24`, `#141319`, `#2A2833`: card gradient and border · `:31` `rgb(0 0 0 / .8)`: card shadow
- `:33` `#24222C`, `:39` `#201E28`: card dividers · `:37` `#B9ABFF` on `rgb(120 94 255 / .16)`: card tag · `:41` `rgb(255 255 255 / .05)`: icon tile

Other files
- `inputs.css:346` `rgb(255 255 255 / .06)`: a quiet button's edge
- `splash.css:6` `#16131F`: logo eye on the splash · `:34` `rgb(120 94 255 / 0)`: end of the splash flash
- `desktop.css:19` `#0c0d10`, `#2b2d36`, `rgb(0 0 0 / .55)`: laptop phone frame, bezel and shadow

**Colour primitives used directly:** `desktop.css:10` `--char-950`; `splash.css:5` `--cream-50`; `splash.css:14`, `:33` and `wordmark.css:11` `--hue-lavender`.
