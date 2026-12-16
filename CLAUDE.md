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

**Surfaces and lines**
| Token | For |
|---|---|
| `--bg` | The ground behind every screen |
| `--surface` | Raised cards on the ground (install steps, panels) |
| `--surface-border` | The border of a `--surface` card; scrollbar thumb |
| `--surface-lip` | The darker bottom edge that makes a card look pressable |
| `--key-face` | Quiet containers: answer rows, back button, inputs |
| `--key-line` | Hairline around containers on the dark ground |
| `--key-chip` | Small things inside a container: tags, day circles |
| `--key-edge` | Edge under a `--key-face` container |
| `--lift` | Soft shadow under containers (none in dark, soft in light) |
| `--rule` | Divider lines between rows |
| `--track` | Empty part of a progress bar |
| `--line-strong`, `--box-line` | Dashed drop box and day ring; empty tick box |
| `--thumb-bg`, `--doodle`, `--art-page`, `--art-page-line`, `--art-bar` | Illustration and thumbnail fills |

**Action and choice**
| Token | For |
|---|---|
| `--action` | The "go forward" colour: main button, progress, done |
| `--action-low`, `--action-lip`, `--action-edge` | The main button's lower half, bottom edge and bright top edge |
| `--on-action` | Text and icons on an `--action` fill |
| `--choice`, `--choice-surface`, `--choice-fill`, `--choice-lip`, `--on-choice` | A selected answer: its outline, row fill, filled tick, edge, and text on the fill |
| `--error`, `--error-lip` | Error fills and their edge |
| `--brand` | The logo's lime, nothing else |
| `--icon-1` … `--icon-5`, `--icon` | Answer icons, one colour each, in that order |

**Non-colour tokens** (in `primitives.css`, no semantic layer): type `--size-12` … `--size-60`, `--weight-regular` (400) … `--weight-black` (900), spacing `--space-1` (4px) … `--space-8` (32px), `--radius-sm/md/lg/pill`, `--lip-sm/md/lg`, motion `--ease-*` and `--dur-*`. Use these directly.

### Rules

1. **Colours come from semantic tokens only.** No hex, `rgb()` or `rgba()` values in components, and never colour primitives (`--char-*`, `--cream-*`, `--grey-*`, `--lav-*`, `--purple-*`, `--hue-*`, `--coral-*`, `--lime-*`, `--forest-*`) directly. Sizes, weights, spacing and radii come from their tokens too.
2. **Reuse what exists before making something new:** `BackButton` (`components/BackButton.tsx`), `.button` and its variants (`button.css`), fields (`field.css`), the `question` screen layout (`question.css`: `question__top`, `question__title`, `question__help`, `question__footer`).
3. **Text levels:** headings and emphasis use `--text`; body text uses `--text-muted`; the faintest small print uses `--hint`.
4. **If a needed style doesn't exist, propose a new token to the owner** (name, value for dark and light, and what it's for) instead of inventing a value or borrowing a token meant for something else.

### Hard-coded colours to clean up

Found 16 December 2026: 82 occurrences, 60 distinct values. Line numbers as of that date.

**Probably fine to keep, but confirm:**
- `account.css:20`, `inputs.css:127–128`: `#000` / `#0000` in `mask` gradients. Only the alpha matters there, not the colour.
- `field.css:48–49`: `#FFFFFF` and `#1F1F1F` on the Google sign-in button. Google's branding rules set these.

**To replace with semantic tokens (new ones proposed where none fit):**

`today.css`: a private palette on `.home`, used across Today, its sheets and the install card
- `:8–10` `--t1/--t2/--t3`: `rgba(244,241,234, .92/.58/.36)`, three text levels → `--text`, `--text-muted`, `--hint`
- `:11–13` `--card` `#121115`, `--tile` `#18171A`, `--sq` `#1D1C21`: card, tile and day-square fills
- `:14` `--lav` `#AA9BF9` (same as `--lav-400`); `:15` `--warm` `#E8906F`; `:16` `--amber` `#F5A524` (same as `--hue-amber`)
- `:50` `#1D1C21`: week tag · `:72` `#221F19`: day square, off · `:78` `rgba(244,241,234,.28)`: day dash
- `:85`, `:165`, `:365`: lavender rings `rgba(170,155,249, .35/.9/.5)`
- `:159` `rgba(5,4,6,.62)`, `:222` `rgba(0,0,0,.62)`: tour dim and sheet scrim
- `:170–176` `#1F1E24` and `rgba(255,255,255,.08)`: tour card, its arrow and border; `:171` `rgba(0,0,0,.55)`: its shadow
- `:181` `rgba(244,241,234,.2)`: tour dots
- `:194` `#111013`: nav bar
- `:207–209` `rgba(44,42,50,.9)`, `rgba(255,255,255,.09)`, `rgba(0,0,0,.5)`: toast fill, border and shadow · `:216` `rgba(170,155,249,.14)`: toast Undo button
- `:226` `#1A191E`: sheet · `:239` `#3A3842`: sheet grab handle
- `:252`, `:294`, `:334`, `:342`, `:347` `#25242A`: secondary sheet button, chip, choice, category and plus rows
- `:264`, `:326` `#232228`: food input box, meal dish · `:277` `#34323B`: mic button
- `:268`, `:280`, `:285` `#FF6B5E`, `:282` `rgba(255,107,94, .45/0)`, `:280` `#fff`: recording state (mic, pulse, dot)
- `:310` `#141317`: day-sheet rows · `:313`, `:361` `rgba(255,255,255, .05/.06)`: row dividers

`account.css`: sign-in hello and "save your plan" card
- `:16` `rgb(120 94 255 / .22, .07, 0)`: glow behind the character
- `:27` `#121118`, `#1F1E26`: card behind · `:30` `#1C1A24`, `#141319`, `#2A2833`: card gradient and border · `:31` `rgb(0 0 0 / .8)`: card shadow
- `:33` `#24222C`, `:39` `#201E28`: card dividers · `:37` `#B9ABFF` on `rgb(120 94 255 / .16)`: card tag · `:41` `rgb(255 255 255 / .05)`: icon tile

Other files
- `install.css:20` `rgba(170,155,249,.14)`: install card button. The card also uses Today's private `--card`, `--t2`, `--lav` (`:11`, `:15`, `:21`, `:37`).
- `inputs.css:346` `rgb(255 255 255 / .06)`: a quiet button's edge
- `splash.css:6` `#16131F`: logo eye on the splash · `:34` `rgb(120 94 255 / 0)`: end of the splash flash
- `desktop.css:19` `#0c0d10`, `#2b2d36`, `rgb(0 0 0 / .55)`: laptop phone frame, bezel and shadow

**Colour primitives used directly:** `desktop.css:10` `--char-950`; `splash.css:5` `--cream-50`; `splash.css:14`, `:33` and `wordmark.css:11` `--hue-lavender`.
