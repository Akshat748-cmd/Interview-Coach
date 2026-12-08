# Interview Coach — Design System ("Morning glass")

## 1. Colour Tokens (`src/styles/tokens.css`)

| Token | Value | Purpose |
| --- | --- | --- |
| `--paper` | `#F6F8FC` | Cool white page canvas (never `#FFFFFF`) |
| `--ink` | `#0F172A` | Headings & primary text |
| `--ink-soft` | `#475569` | Body copy & secondary text |
| `--ink-faint` | `#94A3B8` | Subtle captions & decorative accents |
| `--sky` | `#3B82F6` | Primary actions, links, focus ring |
| `--sky-mist` | `#A5B4FC` | Brand gradient partner (`--sky` -> `--sky-mist`) |
| `--peach` | `#FFB38A` | Warm accent & voice orb core |
| `--lilac` | `#C4B5FD` | Glass tint & ambient blob |
| `--correct` / `--correct-bg` | `#16A34A` / `#DCFCE7` | Verdict: Correct (feedback only) |
| `--partial` / `--partial-bg` | `#B45309` / `#FEF3C7` | Verdict: Partially correct (feedback only) |
| `--incorrect` / `--incorrect-bg` | `#DC2626` / `#FEE2E2` | Verdict: Not correct & error alerts |

### Typography & Radii
- **Display**: `"Bricolage Grotesque Variable"` (`600`–`700`, `-0.02em` tracking)
- **Body / UI**: `"Figtree Variable"` (`400` / `500` / `600`, max `65ch` body line length)
- **Scale**: `72 / 56 / 40 / 28 / 20 / 17 / 15 / 13` px
- **Radii**: `32px` hero & feature panels (`--radius-panel`), `20px` cards (`--radius-card`), `14px` inputs (`--radius-input`), `999px` buttons & pills (`--radius-pill`).

---

## 2. Core Primitives

- **`AuroraBackground` (`src/components/AuroraBackground.tsx`)**: Fixed `--paper` backdrop with 3 soft blurred blobs (`--sky-mist`, `--peach`, `--lilac` at ~28–34% opacity on a 60s drift) plus a masked `24px` 1px dot grid (`rgba(15, 23, 42, 0.04)`). Pauses when `document.hidden` is true or `prefers-reduced-motion` is enabled.
- **`Glass` (`src/components/Glass.tsx`)**: Light frosted surface (`rgba(255,255,255,0.62)`, `backdrop-filter: blur(22px) saturate(160%)`, `1px` white inner border, `1px rgba(15,23,42,0.06)` outer ring, sky-tinted shadow), falling back to solid `#FFFFFF` when `backdrop-filter` is unsupported.
- **`Orb` (`src/components/Orb.tsx`)**: Light glass sphere (`peach` core -> `sky-mist` -> `lilac` edge, top-left specular highlight, soft coloured shadow):
  - `idle`: slow breathing (`scale 1 -> 1.03`)
  - `listening`: inner gradient ripples with live `useMicLevel` (`AudioContext` + `AnalyserNode`)
  - `thinking`: slow inner gradient rotation during generation/review
  - `verdict`: tints toward the verdict colour for `1.2s`
- **`ScoreRing` (`src/components/ScoreRing.tsx`)**: Animated SVG circular gauge for `0–10` answer scores and `0–100` readiness scores.
- **`ReviewCard` (`src/components/ReviewCard.tsx`)**: Verdict-tinted feedback card showing verdict badge, score ring, transcript, covered points, missing points, better answer, and learn-next chips.

---

## 3. Motion, Performance & Accessibility

- Global `<MotionConfig reducedMotion="user">` in `src/App.tsx`.
- Only `transform` and `opacity` are animated for ambient/background motion; all ambient loops pause on `visibilitychange` (`document.hidden`) and collapse under `prefers-reduced-motion: reduce`.
- Authenticated `/app/*` routes are lazy-loaded via `React.lazy` + `Suspense`.
- WCAG 2.1 AA: `3px rgba(59,130,246,0.35)` focus rings, `>= 44px` interactive targets, `aria-live="polite"` for review results, `aria-hidden="true"` on decorative blobs and orb.
