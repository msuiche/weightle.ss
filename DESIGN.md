# Weightless design system

## Direction

The site is technical and editorial. Dark surfaces, serif display type, sans-serif reading text, and monospace measurements keep the emphasis on models, evidence, and artifacts. Use thin rules and spacing for structure. Panels are for code, controls, and meaningful figure boundaries, not decoration.

Dark is the default. The system light preference applies unless the reader has explicitly chosen a theme. `:root[data-theme="light"]` and `:root[data-theme="dark"]` override the operating-system preference. Set the matching `color-scheme` so browser controls follow the page.

## Color

Use the tokens in `themes/weightless/assets/css/base.css`, `design.css`, and `accents.css`. Do not introduce one-off hex values in components.

| Token | Dark | Light | Use |
|---|---|---|---|
| `--bg` | `#0d1117` | `#f6f8fa` | Page and transparent-figure surroundings |
| `--panel` | `#161b22` | `#ffffff` | Code, controls, figure nodes |
| `--line` | `#30363d` | `#d1d9e0` | Rules, grids, borders |
| `--text` | `#e6edf3` | `#1f2328` | Primary text |
| `--muted` | `#9198a1` | `#59636e` | Secondary text |
| `--faint` | `#8b949e` | `#6e7781` | Metadata and neutral series |
| `--cyan` | `#62acff` | `#0964ca` | Links, focus, interactive accents |
| `--ok` | `#3fb950` | `#1a7f37` | Positive state |

Diagrams also use the established art tokens:

| Token | Dark | Light | Use |
|---|---|---|---|
| `--art-weights` | `#b9a0ef` | `#72519a` | Weight representations |
| `--art-stream` | `#75dfe3` | `#286d73` | Residual stream and runtime steering |
| `--art-blue` | `#62acff` | `#1269cf` | Blue data series |
| `--art-green` | `#61de96` | `#11834c` | Green data series |
| `--art-projection` | `#f5a0bc` | `#b1436a` | Projection or comparison series |

Keep color meanings stable across a figure. Do not rely on color alone: pair series colors with labels, values, or shapes.

## Typography

- Display headings: `"Source Serif 4"`, with the serif fallbacks in `--serif`.
- Body and interface text: `"Inter"`, with the sans-serif fallbacks in `--sans`.
- Code, measurements, and diagrams: `"JetBrains Mono"`, with the monospace fallbacks in `--mono`.
- Body text: `17px` with `1.75` line height. Detail text: `15px`. Metadata: `13px`. Code: `14px`.
- Use the existing fluid heading sizes: `--display-size`, `--page-size`, `--section-size`, and `--subheading-size`.

Use at most these three roles in a composition. Keep article headlines serif and data labels monospace.

## Layout and spacing

- The shared `.wrap` reaches `1220px` with `40px` inline padding.
- The sticky navigation is `78px` high. Keep touch targets at least `44px` high.
- Major landing sections use `100px` vertical padding and a `1px solid var(--line)` separator.
- Blog posts use a `1130px` container, with the article and `225px` table of contents separated into columns on wide screens.
- Article images and inline SVGs stay within the prose column. Wide figures, tables, equations, and code scroll horizontally when necessary instead of forcing page overflow or shrinking figure labels below a readable size.
- Collapse multi-column content at the existing `800px` and `820px` breakpoints rather than adding new breakpoint systems.

## Components and interaction

- Use `1px` line-colored borders and panel fills for containment.
- Radii are purposeful: `8px` for controls and code, up to `12px` for media. Do not apply a large radius to every surface.
- Links and focus states use `--cyan`. Keyboard focus uses a `2px` outline with `5px` offset.
- Use restrained hover transitions around `180–200ms`. Keep the feather's slow float as the signature ambient motion; do not add scroll snapping.
- Preserve the existing visited-link accent and visible keyboard focus.

## Adaptive SVG figures

Figures must work in both themes and when opened directly. Use a transparent outer canvas, `var(--panel, #ffffff)` for nodes, `var(--text, #1f2328)` for primary labels, `var(--muted, #59636e)` for secondary labels, and `var(--line, #d1d9e0)` for grids and rules. Use the art tokens for series and flows, with the light value as each standalone fallback.

An SVG loaded through `<img>` cannot inherit page tokens or the site's manual theme choice. For an adaptive article figure, put the SVG in the post bundle and render it with:

```go-html-template
{{< inline-figure src="images/diagram.svg" alt="Describe the diagram's evidence and relationships." >}}
```

The shortcode inlines the SVG, wraps it in a full-size link, and keeps the alternative text on the link. The SVG remains a separate page resource for social metadata and direct downloads. Do not restore a solid white outer rectangle or hard-code dark-only text.

## Verification

Run `hugo build --panicOnWarning --printPathWarnings`. Check the rendered page at desktop and mobile widths in dark and light themes, including an explicit theme choice that differs from the operating-system preference. Verify figure labels, full-size links, focus states, and horizontal overflow.
