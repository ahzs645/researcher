# Building a research screen

The research screens share a few small parts in `components/interface/`. Use
them for a new screen and it will be readable in light and dark, work with the
keyboard, and look like the others.

## The parts

| Part                      | Use it for                                                                                                                           |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `ResearchSurface`         | Goes once around a whole page or dialog. Gives readable text, visible edges and a focus ring to everything inside. It draws nothing. |
| `ResearchPageHeader`      | The title as the heading, where the reader came from, what is read (`status`) and what is pressed (`actions`).                       |
| `ResearchTabBar`          | Tabs under the name of their group, with arrow, Home and End keys. One list with the same groups on a phone.                         |
| `ResearchSidePanel`       | The settings of one thing, beside the page. Opened by `ResearchSidePanelButton`, inside one `ResearchSidePanelLayout` for each page. |
| `ResearchDialog`          | A short task or choice to finish. `size="large"` for pictures side by side.                                                          |
| `ResearchMenu`            | The rarer actions, behind a word or the ⋮ sign.                                                                                      |
| `ResearchShowMore`        | A long list with little news: “Show 24 passed checks”. Remembers whether it is shown.                                                |
| `ResearchButton`          | A button that says whether what it opens is open. Otherwise Twenty's `Button`; they look the same.                                   |
| `StyledResearchActionBar` | The buttons of a whole screen or form. In tidy rows on a phone.                                                                      |
| `ResearchFileButton`      | Choosing a file.                                                                                                                     |
| `ResearchSelect`          | A list to choose from. It looks like Twenty's `Select` and opens the phone's own list.                                               |
| `ResearchFields.ts`       | A text field, a text area, and a label with its field.                                                                               |
| `ResearchFormRow`         | A field with its name above it and help below it.                                                                                    |
| `ResearchSection`         | One part of a screen: title, one line of help, actions, content.                                                                     |
| `ResearchStatus`          | Something to read, such as “Saved”. Each kind has its own sign.                                                                      |
| `ResearchEmptyState`      | What to do first when there is nothing yet.                                                                                          |

## A new tab in the composer

Everything inside `ManuscriptComposerPage` is already on a surface. Add one line
to `COMPOSER_TABS`, and the tab to `manuscriptComposerTabState.ts`:

```tsx
{ id: 'data', title: 'Data', group: 'paper' },
```

| Group   | What belongs there                                              |
| ------- | --------------------------------------------------------------- |
| `paper` | What is in the paper: text, figures, references, data, comments |
| `send`  | What goes out or comes back: submission, revisions, export      |
| `keep`  | Earlier versions                                                |

A tab opens the panel with the id `composer-<tab id>-panel`. Scripts find tabs by
name and by `#tab-composer-<tab id>`, so do not rename an existing one.

A new page of its own, or a dialog drawn outside the page, needs its own
`ResearchSurface`.

## Nothing folds out

There is no `<details>`, and no triangle that hides a part of the page. A reader
passes over it, or opens it to find out what is inside. Look at what it would
hide:

| What it is                                          | Where it goes                                                       |
| --------------------------------------------------- | ------------------------------------------------------------------- |
| Something the author must know: an error, a warning | On the page, always                                                 |
| Short content                                       | On the page                                                         |
| The settings of one thing                           | `ResearchSidePanel`, with a button that names it: “Section details” |
| A few actions: move, duplicate, delete              | `ResearchMenu`. Never among the settings                            |
| A short task: add a requirement, follow some steps  | `ResearchDialog`, or in place where there is room                   |
| A long list with little news: passed checks         | `ResearchShowMore`, with the number                                 |

The groups of the section outline do fold, since a thesis has many sections. They
use a small grey chevron like Twenty's own sidebar.

A side panel stands beside the page above 1100 px, so that the text can still be
read and written, and lies over it as a sheet below that. One is open at a time.
Escape and Close shut it, and the focus goes back to its button. Fields in it save
as they do elsewhere on the screen. A panel with a Save button has it in the
`footer`, where it is always in sight, and the page says “Not saved yet”.

## Buttons

| Level    | Looks                                 | Use it for                                                   | Write                                                             |
| -------- | ------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------- |
| Main     | Filled blue, 32 px                    | The one thing the author most likely came to do              | `variant="primary" accent="blue" size="medium"` or `level="main"` |
| Outlined | Grey edge, 32 px                      | The other actions of a screen, a form or a panel             | `variant="secondary" size="medium"` or the plain `ResearchButton` |
| Text     | No edge, 24 px and 32 px for a finger | What repeats in every row of a list, and Cancel or Close     | `variant="tertiary" size="small"` or `level="text"`               |
| Danger   | Outlined in red                       | Deleting many things, or the last word in a dialog or a menu | `variant="secondary" accent="danger"`, `isDanger` in a menu       |

- **One main action** on a screen. A panel, dialog or form that is open may have
  one of its own.
- **A verb and its object**: “Add section”, “Save reference”. “Edit” alone will do
  in a row that names the thing; its label for a screen reader says which one.
- **“…” at the end** when it asks for more before anything happens.
- **Order**: the main action first, then the others, then Cancel. In a menu,
  delete comes last, below a line.
- **At most three text buttons in a row** of a list. The rest go behind ⋮.
- **Delete in a row is grey**, and asks first or offers Undo. Thirty red words in a
  list are an alarm that never stops.
- **Signs** stand before the word, for adding, choosing a file and opening a
  panel. Only ⋮ and the arrows stand alone.

## Rules

- **Colour.** Use `themeCssVariables` as anywhere in Twenty. The surface points
  the faint steps to stronger ones: `font.color.tertiary` and `light` for hints,
  `border.color.medium` for the edge of anything that can be used,
  `border.color.light` only for lines between things. Never write a colour value.
- **Links and blue text** take `RESEARCH_LINK_COLOR`. `color.blue` is for filled
  buttons only; as text it is too dark on a dark page.
- **Never colour alone.** Add a word or a sign: "Required", "not exported", a
  tick.
- **No bar down the left edge** of a row, a card or a note. What is chosen has a
  light blue ground and half-bold words. A note or a card that needs a colour has
  it on its whole edge.
- **Nothing only on hover**, and nothing important behind a sign without a word.
  A phone has no hover.
- **A disabled control says why**, in a hint beside it. A choice with a single
  option is text, not a disabled list.
- **Labels** stand above their field in half-bold, small and grey, and what is
  typed is in plain weight.
- **Space before boxes.** Separate sections with space or a line. Do not put a
  box inside a box.
- **Plain names.** One short line of help where a term is not obvious.
- **Remember** what was open and chosen, in session storage or the address.
- **Dialogs** use the dialog manager for a question and `ResearchDialog` for a
  form. Escape closes them and the focus goes back to where it was. A new page
  puts one `ResearchDialogFocusEffect` on itself for that; the composer has one.
- **Size.** At least 24 × 24 px for anything that can be pressed, and 12 px for
  text. Nothing may be wider than a 390 px phone; let rows wrap.

## The contrast test

`components/interface/__tests__/researchSurfaceColors.test.ts` reads Twenty's own
light and dark theme files and checks every colour the surface sets: 4.5 to 1
for text, 3 to 1 for edges and the focus ring. Add a colour to
`researchSurfaceColors.ts` and to that test together.

## The rules test

`components/interface/__tests__/researchInterfaceRules.test.ts` reads the source
of every screen and fails when a `<details>`, a `<summary>` or a triangle returns,
when a list to choose from is not a `ResearchSelect`, or when a main or outlined
button is small. The HTML export and the chart editor are not screens of ours and
are left out.
