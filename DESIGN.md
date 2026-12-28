# Design system

Dark, quiet and dense, for people who watch a large screen in a dim room. Colour carries information; the city carries the drama. Tokens live in `frontend/src/index.css`; components never contain raw colour values.

## Colour

| Token | Value | Use |
|---|---|---|
| `bg`, `panel`, `surface`, `raised` | `#070B14`, `#0B1220`, `#111B2A`, `#172438` | Four steps of depth, instead of shadows |
| `line`, `line-strong` | `#1C293B`, `#30425B` | Separators, control borders |
| `text`, `muted` | `#F4F7FC`, `#94A6BD` | Values, labels |
| `primary` | `#00D4FF` | The main action, selection, focus |
| `secondary` | `#397BFF` | Supporting interactive accents |
| `ai` | `#9B7CFF` | NEO AI only |
| `success`, `warning`, `danger` | `#26D99B`, `#FFB547`, `#FF5268` | State only, always with an icon or word |
| `series-1` to `series-6` | See the file | Charts, in fixed order, validated for colour-blind readers |

No gradients as decoration, no glow, no glass.

## Type

Geist, one family. Body 14 px, labels 13 and 12, titles 20 to 32. Measured values use tabular figures (`num`) so columns line up and live numbers do not jump. Labels are written as sentences.

## Shape, space and depth

Radius 4, 6 or 8 px. A 4 px spacing grid. Panels are separated by lines and space and are never nested. Only menus, drawers and dialogs cast a shadow.

## Motion

160 ms for menus, 260 ms for drawers, one ease-out curve. Movement explains where something came from; nothing loops for decoration. With reduced motion, transitions are removed and the camera cuts instead of flying.

## Patterns

- **Readout strip** instead of a grid of identical cards: a value, its unit, and its change judged by whether it is better or worse.
- **Drawers** for detail and editing, so the list or city stays in view.
- **Destructive actions** need a second step that says what will happen.
- **Every state is designed:** skeletons in the shape of the content, empty states that say what to do next, errors with a retry.
- **Synthetic data** is labelled in the top bar, exports and answers.
- **Every chart** has a table view and one axis.

## Accessibility

WCAG 2.2 AA as the target: visible focus, labelled controls, 44 px targets on touch, no information by colour alone, a full 2D plan when 3D is not available.
