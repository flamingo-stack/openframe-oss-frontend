# Icon Registry

The Icon Registry module provides the brand-aware icon lookup and rendering boundary used by OpenFrame chat utilities. It converts an incoming icon name into a normalized registry reference, resolves that reference through the shared icon-loading layer, and returns either a React icon component or a sized React element.

The module is implemented in the shared OpenFrame frontend library and consumed at runtime by applications in this repository. Its source is [`icon-registry.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/icon-registry.ts).

## Purpose and Scope

Icon Registry centralizes two related operations:

- `getIconComponent` resolves a name to a reusable icon component, preferring the brand variant and guaranteeing a visible fallback glyph.
- `getDynamicIcon` resolves a name and immediately creates a size-aware React element for social links, channel platforms, and source rows.

The module does not decide which visual asset a brand name represents. That policy belongs to the Icon References module, especially `iconRefFor`. Icon Registry is the rendering-facing adapter between that reference table and React consumers.

## Module Position

The frontend application consumes Icon Registry from the `@flamingo-stack/openframe-frontend-core` artifact. The module relies on the following neighboring capabilities in that library:

- **Icon References** — normalizes names and selects brand or Lucide references from `ICON_REGISTRY`.
- **Icon Loading** — resolves references to lazily loaded icon components and renders them through `NamedIcon`.
- **Class Utilities** — combines the preset size class with an optional caller-supplied class name through `cn`.

```mermaid
flowchart LR
    App["OpenFrame application"] --> Registry["Icon Registry"]
    Registry --> Refs["Icon References"]
    Registry --> Loading["Icon Loading"]
    Registry --> Classes["Class utility"]
    Refs --> Table["ICON_REGISTRY"]
    Loading --> Assets["Lucide and brand icon assets"]
    Registry --> React["React component or element"]
```

## Public API

### `getIconComponent`

```typescript
getIconComponent(iconName: string | null | undefined): IconComponent
```

Returns the component associated with the brand interpretation of `iconName`.

Resolution behavior:

1. Calls `iconRefFor(iconName, { variant: 'brand' })`.
2. Converts the returned `IconRef` with `iconOf`.
3. If the reference is absent or cannot be loaded, returns a Lucide `file-text` fallback component.

The fallback is intentional: chips and other compact surfaces still receive a glyph when the input is empty, unknown, or not represented in the registry.

### `getDynamicIcon`

```typescript
getDynamicIcon(
  iconName: string | undefined | null,
  size: DynamicIconSize = 'md',
  className?: string,
): ReactNode
```

Creates a `NamedIcon` element with a standard size class and an optional caller class. Supported size presets are:

| Size | Classes | Intended dimensions |
| --- | --- | --- |
| `xs` | `w-3 h-3` | 12 pixels |
| `sm` | `w-4 h-4` | 16 pixels |
| `md` | `w-6 h-6` | 24 pixels |
| `lg` | `w-8 h-8` | 32 pixels |
| `xl` | `w-12 h-12` | 48 pixels |

The caller's `className` is appended through `cn`, so a consumer can override or supplement the preset without changing the registry.

## Architecture

```mermaid
flowchart TD
    Input["Icon name, size, and optional class"] --> Dynamic["getDynamicIcon"]
    Input --> Component["getIconComponent"]
    Dynamic --> Missing["Missing name check"]
    Missing -->|"missing"| GlobeA["Globe fallback"]
    Missing -->|"present"| Normalize["normalizeIconKey"]
    Normalize --> BrandRef["iconRefFor with brand variant"]
    BrandRef -->|"reference found"| Color["Optional social color lookup"]
    BrandRef -->|"reference missing"| GlobeB["Globe fallback and error log"]
    Color --> NamedA["NamedIcon element"]
    Component --> ComponentRef["iconRefFor with brand variant"]
    ComponentRef --> Resolve["iconOf"]
    Resolve -->|"component found"| Result["Resolved icon component"]
    Resolve -->|"component missing"| FileText["file-text fallback component"]
```

## Name Resolution

Icon names are interpreted as registry keys. The brand lookup path first normalizes known PascalCase aliases into the canonical kebab-case form. For example, an incoming name may be mapped to a key such as `facebook`, `github`, or `openframe` before it is checked against `ICON_REGISTRY`.

The registry contains both brand and Lucide-oriented keys for selected platforms. For example, `github` represents the brand mark while `github-lucide` represents the Lucide outline. Icon Registry always requests the brand variant, so the final meaning is controlled by the Icon References policy table rather than by this module.

```mermaid
flowchart LR
    Name["Incoming icon name"] --> Alias["PascalCase alias mapping"]
    Alias --> Key["Canonical registry key"]
    Key --> Lookup["Brand ICON_REGISTRY lookup"]
    Lookup --> Brand["Brand icon reference"]
    Lookup --> Unknown["No reference"]
    Brand --> Load["iconOf or NamedIcon"]
    Unknown --> Fallback["file-text or Globe fallback"]
```

## Rendering Paths

### Component Path

`getIconComponent` is appropriate when a caller needs the component itself. It returns the resolved component without applying a size class or creating an element. The caller can therefore choose its own props and rendering context.

```mermaid
sequenceDiagram
    participant Caller as Caller
    participant Registry as Icon Registry
    participant Refs as Icon References
    participant Loader as Icon Loading
    Caller->>Registry: getIconComponent(name)
    Registry->>Refs: iconRefFor(name, brand)
    Refs-->>Registry: IconRef or null
    Registry->>Loader: iconOf(IconRef)
    Loader-->>Registry: IconComponent or null
    Registry-->>Caller: Component or file-text fallback
```

### Sized Element Path

`getDynamicIcon` is appropriate when the caller needs a ready-to-render element. It handles missing names, size classes, brand resolution, social color overrides, and the final `NamedIcon` construction.

```mermaid
sequenceDiagram
    participant Caller as Caller
    participant Registry as Icon Registry
    participant Refs as Icon References
    participant Loader as Icon Loading
    Caller->>Registry: getDynamicIcon(name, size, className)
    alt name is absent
        Registry-->>Caller: Globe element with preset size
    else name is present
        Registry->>Registry: Combine preset and caller classes
        Registry->>Refs: iconRefFor(name, brand)
        alt reference exists
            Refs-->>Registry: IconRef
            Registry->>Registry: Apply known social color override
            Registry->>Loader: NamedIcon with IconRef
            Loader-->>Caller: Sized icon element
        else reference is absent
            Refs-->>Registry: null
            Registry-->>Caller: Globe element and error log
        end
    end
```

## Fallback and Error Behavior

The two public functions intentionally use different fallback glyphs for different failure cases:

| Situation | `getIconComponent` | `getDynamicIcon` |
| --- | --- | --- |
| Null or empty input | `file-text` component | `globe` element with the requested size preset |
| Unknown non-empty name | `file-text` component | `globe` element with an error log |
| Known name whose icon cannot be loaded | `file-text` component | The loader's behavior determines the rendered result; the registry still supplies the reference |

When `getDynamicIcon` receives no name, it logs a warning and returns immediately. When it receives a non-empty unknown name, it logs an error and returns a Globe element. These logs help identify malformed or stale platform data without preventing the surrounding row or chip from rendering.

## Color Overrides

`getDynamicIcon` applies explicit CSS color variables to four social icons:

| Canonical key | CSS variable |
| --- | --- |
| `linkedin` | `var(--social-linkedin)` |
| `facebook` | `var(--social-facebook)` |
| `youtube` | `var(--social-youtube)` |
| `instagram` | `var(--social-instagram-pink)` |

The lookup uses `normalizeIconKey(iconName)`, so the color configuration follows the canonical registry key even when callers pass a supported alias. Other icons receive no module-level color override and inherit their normal props or surrounding styles.

## Data and Control Flow

```mermaid
flowchart TD
    Source["Social link, channel platform, or source row"] --> Name["iconName"]
    Name --> Normalize["Normalize key"]
    Normalize --> RegistryLookup["Look up brand IconRef"]
    RegistryLookup --> Decision{{"Reference found?"}}
    Decision -->|"yes"| ColorDecision{{"Known social color?"}}
    Decision -->|"no"| LogError["Log unknown icon"]
    ColorDecision -->|"yes"| ApplyColor["Apply CSS color variable"]
    ColorDecision -->|"no"| Preserve["Preserve default colors"]
    ApplyColor --> Render["Create NamedIcon"]
    Preserve --> Render
    LogError --> Globe["Create Globe fallback"]
    Render --> Output["Render icon element"]
    Globe --> Output
```

## Dependencies and Responsibilities

### Icon References

Icon Registry delegates name policy to `iconRefFor` and `normalizeIconKey`. The references layer owns the canonical registry, PascalCase aliases, and the distinction between brand and design or Lucide variants. Additions or corrections to icon identity should be made there rather than by adding lookup logic to Icon Registry.

### Icon Loading

The loading layer owns the conversion from an `IconRef` to a component. `iconOf` resolves and caches component references, while `NamedIcon` creates the loaded component with React's `createElement`. This keeps dynamic loading and mark-specific color behavior outside the registry's public API.

### React

The module uses React's `createElement` and `ReactNode`. It returns a component from `getIconComponent` and a concrete element from `getDynamicIcon`, allowing both component-oriented and element-oriented consumers.

### Class Composition

The `cn` utility combines the size preset and caller class. The registry does not inspect or validate Tailwind class conflicts; class precedence remains the responsibility of the class utility and the consumer's styling conventions.

## Usage Guidance

Use `getIconComponent` when:

- a component reference is needed for a wrapper or higher-order component;
- the caller owns sizing and layout props;
- the icon should be selected once and rendered in multiple contexts.

Use `getDynamicIcon` when:

- the caller has a name and wants a ready-to-render `ReactNode`;
- a standard `xs` through `xl` size is sufficient;
- the surface is a social link, channel platform, or source row;
- the caller benefits from built-in Globe fallback behavior and social color tokens.

Prefer canonical kebab-case names when writing new data. PascalCase aliases remain supported for compatibility, but normalization only maps aliases known by the Icon References module; arbitrary casing should not be assumed to work.

## Extension and Maintenance

To add or change an icon:

1. Add or update the reference in the Icon References registry.
2. Decide whether the entry is a brand mark, a Lucide icon, or both.
3. Ensure any PascalCase input used by existing data has a corresponding alias.
4. Add a color override in Icon Registry only when the icon requires a module-level social color token.
5. Verify that unknown names still produce the intended fallback and diagnostic log.
6. Test both APIs, because component fallback and dynamic-element fallback are intentionally different.

Do not duplicate brand selection rules in `getIconComponent` or `getDynamicIcon`. Keeping identity in the registry and loading in the icon-loading layer prevents platform aliases, colors, and lazy component resolution from drifting apart.

## Operational Considerations

- **Rendering resilience:** Unknown names do not prevent the parent UI from rendering; both APIs return a fallback glyph.
- **Diagnostics:** Missing input produces a warning, while an unknown non-empty name produces an error in the dynamic path.
- **Styling:** Dynamic icons always receive a preset size class. A caller can add or override styling through `className`.
- **Theme integration:** Social colors are CSS custom properties, allowing the consuming application to define the actual palette.
- **Lazy loading:** Actual icon component loading is delegated to Icon Loading, preserving the shared library's loading strategy.
- **Variant consistency:** The module explicitly requests the brand variant, so social and platform surfaces do not accidentally fall back to a generic Lucide outline when a brand mark exists.

## Summary

Icon Registry is a small but important boundary around shared icon policy. It turns loosely typed names into consistently rendered brand icons, supplies predictable fallbacks, applies standard sizing, and preserves theme-aware social colors. The module itself stays deliberately policy-light: Icon References defines what a name means, Icon Loading defines how the asset is loaded, and Icon Registry coordinates those services for React consumers.
