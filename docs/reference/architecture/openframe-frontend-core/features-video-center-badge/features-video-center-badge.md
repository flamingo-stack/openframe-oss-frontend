# Features Video Center Badge

The Features Video Center Badge module provides the shared visual language for video play and unmute affordances across OpenFrame surfaces. It is implemented in the OpenFrame frontend core library and consumed at runtime by applications such as `apps/web`.

The module deliberately keeps the affordance presentation separate from activation. Its exported components render bare, white icon glyphs with a legibility shadow; the host card, player, or button owns interaction and behavior.

[View the source implementation in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/video-center-badge.tsx)

## Module Scope

The module contains five exported symbols:

| Symbol | Kind | Purpose |
| --- | --- | --- |
| `VideoPlayBadge` | React component | Renders a centered, decorative play glyph. |
| `VideoPlayBadgeProps` | TypeScript interface | Defines the shared size and class-name inputs for play affordances. |
| `CardHoverPlay` | React component | Places a play badge over a card cover and reveals it on hover or focus. |
| `VideoUnmuteGlyph` | React component | Renders the muted-volume glyph used by an unmute control. |
| `VideoUnmuteGlyphProps` | TypeScript interface | Defines the shared size and class-name inputs for the unmute glyph. |

The implementation also defines the internal `VideoCenterBadgeSize` union and a size map. The union accepts `sm`, `md`, or `lg`; the default size for both public components is `md`.

## Architectural Role

Features Video Center Badge is a presentation primitive in the frontend core library. It does not fetch data, manage playback, own focus, or invoke navigation. Instead, it standardizes the visual layer that other video components place over media.

```mermaid
flowchart LR
    HostCard["Video Card or Cover"] --> HoverPlay["CardHoverPlay"]
    HoverPlay --> PlayBadge["VideoPlayBadge"]
    HostPlayer["File Player Unmute Control"] --> UnmuteGlyph["VideoUnmuteGlyph"]
    PlayBadge --> PlayIcon["PlayFilledIcon"]
    UnmuteGlyph --> VolumeIcon["VolumeOffFilledIcon"]
    PlayBadge --> DesignTokens["ODS Text and Shadow Tokens"]
    UnmuteGlyph --> DesignTokens
```

The source file belongs to the published `@flamingo-stack/openframe-frontend-core` artifact, which the OpenFrame OSS Frontend consumes through its pinned package reference. The badge module therefore acts as shared library code rather than an application-owned feature or route.

## Visual Language

The module enforces a consistent treatment for all center media affordances:

- The glyph starts with `text-ods-text-primary`, producing a solid white appearance.
- The glyph has no background disc and does not add a translucent overlay.
- `var(--ods-shadow-glyph)` supplies a soft drop shadow for contrast over arbitrary video frames.
- Accent color is applied only during the host interaction state. Consumers can provide host hover classes, while the shared play badge also recognizes the `group/card` marker.
- The icon components receive `currentColor`, so the surrounding text color controls the rendered glyph.
- The icon source is the generated icon system, not an inline SVG path. This keeps the custom affordances visually aligned with the media player's filled controls.

The design intentionally avoids permanently tinting or dimming a media cover. `CardHoverPlay` is hidden at rest and becomes visible only when the containing card is hovered or contains focus.

## Component Structure

### Video Play Badge

`VideoPlayBadge` is the base decorative play affordance. It renders a flex-centered `div` containing `PlayFilledIcon`.

Its behavior is defined by three concerns:

1. **Sizing:** The selected semantic size is converted to a numeric icon size through the internal size map.
2. **Interaction ownership:** `pointer-events-none` prevents the glyph from becoming an independent target. The parent surface must handle activation.
3. **Color transition:** The base color is the primary text token, with a `group-hover/card` transition to the ODS accent token.

The component accepts an optional `className`, allowing a host to add layout or state classes without replacing the shared visual rules.

### Card Hover Play

`CardHoverPlay` is the card-cover composition of the base badge. It renders an absolutely positioned, full-cover `span` with `aria-hidden="true"`, then nests a `VideoPlayBadge` inside it.

The host card is responsible for supplying the positioning context, normally through a relative cover slot, and for supplying the `group` marker used by the hover and focus selectors. The overlay itself provides:

- `absolute inset-0` coverage of the host cover;
- centered alignment for the play glyph;
- an initial opacity of zero;
- a 200-millisecond opacity transition;
- visibility on `group-hover` and `group-focus-within`.

Because the overlay is decorative and pointer-events are disabled, clicking or keyboard activation continues to belong to the card's own interactive element.

### Video Unmute Glyph

`VideoUnmuteGlyph` renders `VolumeOffFilledIcon` directly. It shares the same size map, color model, transition, and glyph shadow as `VideoPlayBadge`, ensuring that an unmute control looks like part of the same media-control system.

Unlike `CardHoverPlay`, it does not create an overlay or hide itself. The host unmute button determines its visibility, accessible name, keyboard behavior, and action. The glyph remains non-owning presentation inside that control.

## Size Contract

The internal semantic size map is:

| Size | Icon pixels | Intended surface |
| --- | ---: | --- |
| `sm` | 20 | Small media or gallery thumbnails. |
| `md` | 56 | Strip cards and unmute chips. |
| `lg` | 64 | Large hero or facade surfaces. |

The same contract is used for play and unmute glyphs. Consumers should select a semantic size based on the host surface rather than passing arbitrary pixel values.

## Interaction And Accessibility

The module separates visual indication from user interaction:

- `VideoPlayBadge` and its icon cannot intercept pointer events.
- `CardHoverPlay` is marked `aria-hidden="true"` because it communicates a visual affordance already owned by the card.
- The card or button that hosts the glyph must provide the accessible name and activation behavior.
- `VideoUnmuteGlyph` is an icon inside the host unmute control; the control must provide its own accessible label and state.
- Focus visibility for card covers is supported through `group-focus-within`, not only pointer hover. This allows keyboard users to discover the play affordance when focus enters the card.

These rules mean that the module should not be used as a standalone clickable control. It is a visual layer for an already interactive host.

## Runtime Flow

The module has no network or state-management flow. Rendering is deterministic from the supplied size and class name, with interaction state supplied by CSS selectors on the host surface.

```mermaid
sequenceDiagram
    participant Host as "Host Card or Player"
    participant Badge as "Badge Component"
    participant Icon as "Generated Icon"
    Host->>Badge: Render with semantic size
    Badge->>Icon: Pass mapped pixels and currentColor
    Icon-->>Badge: Render filled media glyph
    Badge-->>Host: Return decorative presentation
    Host->>Badge: Apply hover or focus state
    Badge-->>Host: Reveal or accent the glyph through CSS
```

For a card, the effective flow is:

```mermaid
flowchart TD
    Card["Interactive Card"] --> Cover["Relative Cover Slot"]
    Cover --> Overlay["CardHoverPlay Overlay"]
    Overlay --> Badge["VideoPlayBadge"]
    Badge --> Glyph["PlayFilledIcon"]
    Card --> State{{"Hovered or Focused?"}}
    State -->|"Yes"| Visible["Opacity One and Optional Accent"]
    State -->|"No"| Hidden["Opacity Zero"]
    Visible --> Badge
    Hidden --> Badge
```

## Integration Boundaries

The source comments identify the intended consumers of the shared affordances:

| Consumer surface | Module symbol | Expected use |
| --- | --- | --- |
| Video bite card posters | `VideoPlayBadge` or `CardHoverPlay` | Indicate that a resting or paused poster can play. |
| YouTube facade posters | `VideoPlayBadge` or `CardHoverPlay` | Provide the large hero-style play treatment. |
| Media carousel video thumbnails | `VideoPlayBadge` or `CardHoverPlay` | Provide the small thumbnail treatment. |
| File player unmute chip | `VideoUnmuteGlyph` | Show the muted-volume affordance inside the unmute control. |
| Mux player center pre-play control | Shared visual rules | Match the native control through application-level CSS rather than by nesting this React component. |

The module does not define the player, poster, carousel, or card data model. Those integrations remain in their respective host modules and should pass only the presentation inputs needed by these components.

## Styling And Token Dependencies

The implementation depends on the following local library facilities:

- `cn` from the shared utility layer combines the fixed classes with an optional caller class name.
- `PlayFilledIcon` supplies the filled play glyph.
- `VolumeOffFilledIcon` supplies the filled muted-volume glyph.
- `text-ods-text-primary` and `text-ods-accent` provide ODS color semantics.
- `--ods-shadow-glyph` provides the shared legibility effect.

The application-level Mux player styling mentioned by the source comment is outside this module. It should use the same visual rules when native controls are customized, rather than introducing a second badge treatment.

## Extension Guidance

When adding a new video surface:

1. Use `VideoPlayBadge` for a directly positioned decorative play glyph.
2. Use `CardHoverPlay` when the glyph should be centered over a card cover and revealed on hover or focus.
3. Use `VideoUnmuteGlyph` inside a host-owned unmute control.
4. Choose `sm`, `md`, or `lg` according to the surface contract.
5. Keep activation, accessible labeling, and playback state in the host component.
6. Avoid adding a background disc, inline SVG path, permanent cover tint, or independent pointer target.

If a surface requires different behavior rather than a different visual scale, keep the shared glyph components unchanged and implement that behavior in the host. This preserves one visual identity across video experiences.

## Failure Modes And Diagnostics

| Symptom | Likely cause | Diagnostic direction |
| --- | --- | --- |
| The badge is not visible on a card | The host has not supplied the expected `group` state or the cover is not positioned as the overlay context. | Inspect the host card, cover positioning, and hover/focus classes. |
| The badge cannot be clicked | Expected behavior: the glyph uses `pointer-events-none`. | Attach activation to the host card or button. |
| Accent color never appears | The required host group marker or hover selector is missing. | Check the card's `group/card` marker and the computed text color. |
| The glyph has poor contrast | The ODS shadow token or text color has been overridden. | Inspect the computed filter and color styles. |
| An unmute control has no accessible name | The host button has not supplied one. | Add an accessible label and state to the host control, not to the decorative glyph. |
| The icon scale looks inconsistent | A surface is using an arbitrary override instead of the semantic size contract. | Select the appropriate `sm`, `md`, or `lg` value. |

## Summary

Features Video Center Badge is a small but central design-system module. Its value is consistency: one filled play glyph, one filled muted-volume glyph, one semantic size contract, one legibility treatment, and clear ownership boundaries between presentation and playback interaction. The module should remain intentionally stateless and reusable so every video surface can share the same affordance without duplicating SVG, hover logic, or accessibility assumptions.
