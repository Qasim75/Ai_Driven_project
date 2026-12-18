# Violet Nexus design system

## Colour tokens (`tailwind.config.ts`)
| Token | Hex | Use |
|---|---|---|
| `violet` | #8B5CF6 | primary actions, focus rings |
| `violet-deep` | #6D28D9 | gradient end, depth |
| `violet-lav` | #C4B5FD | accents, links, code keywords |
| `ink` | #100B1F | page background |
| `ink-surface` | #1B1430 | panels |
| `ink-raised` | #251B3D | raised controls |
| `ink-line` | #33284F | borders, dividers |
| `text` / `text-muted` | #F5F3FF / #A69BBF | body / secondary |
| `ok` / `bad` / `warn` | #34D399 / #FB7185 / #FBBF24 | verdicts, status |

## Type
Space Grotesk (display), Inter (body), JetBrains Mono (code, labels, data). The `.label` class is mono, uppercase, letter-spaced: the platform's "console" voice.

## Motifs
- `.bg-grid`: 44px faint lavender grid behind hero and student canvas.
- `CodeRain`: slow drifting code fragments, masked to the centre, decorative only (`aria-hidden`).
- `.glass`: translucent surface + blur, used sparingly (hero verdict card).
- Gradients only on primary buttons, the hero headline, and the AI Judge panel.
- Motion: Framer fade/slide on entry, 150–300 ms hover transitions; everything is disabled under `prefers-reduced-motion`.

## Components (`src/components/ui`)
`Button` (primary, secondary, ghost, outline, danger; sm/md/lg; `loading`), `Input` + `Field` (label, error, hint, accessible ids), `Badge` (tones), `EmptyState`, `LoadingState`, `ErrorState`, `StatusDot`.

## Layout per role
Student: horizontal arena · Teacher: vertical studio rail and authoring board · Admin: dense console with a live service strip. Landing page sections each use a different composition (split hero, sticky list, pipeline, highlight panel, stat strip).

## Accessibility
Visible focus rings, labelled form fields, `role="alert"` errors, `role="status"` loaders, radio-group role selector, sufficient contrast on ink surfaces.
