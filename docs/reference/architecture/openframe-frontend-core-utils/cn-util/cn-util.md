# Cn Util

The Cn Util module provides the shared `cn` class-name composition helper used by the OpenFrame frontend. It combines the flexible conditional-input handling from `clsx` with Tailwind-aware conflict resolution from `tailwind-merge`, while extending the merge configuration for OpenFrame's custom typography utilities.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/cn.ts).

## Module Scope

Cn Util is a small, dependency-backed presentation utility rather than a UI component or stateful service. It has one public function:

- `cn(...inputs: ClassValue[])`: accepts the class-value forms supported by `clsx` and returns a normalized class string with Tailwind conflicts resolved.

The module also owns the configured `twMerge` instance that defines the custom `ods-typography` class group.

## Architecture Overview

The module is a two-stage adapter. First, `clsx` turns conditional class inputs into one class string. Then the configured Tailwind merger removes conflicting utilities while preserving compatible utilities.

```mermaid
flowchart LR
    Caller["UI Component or Utility"] -->|"cn inputs"| Cn["cn()"]
    Cn -->|"conditional values"| Clsx["clsx"]
    Clsx -->|"class string"| TwMerge["Configured twMerge"]
    TwMerge -->|"merged classes"| Result["Stable class attribute value"]
    TwMerge -.->|"custom group rules"| Typography["ods-typography group"]
```

## Dependencies and Ownership

Cn Util delegates generic behavior to two external packages and adds OpenFrame-specific configuration locally:

| Dependency or element | Responsibility |
| --- | --- |
| `clsx` | Flattens strings, arrays, objects, and other supported `ClassValue` inputs into a class string. |
| `tailwind-merge` | Detects conflicting Tailwind utilities and keeps the effective utility according to Tailwind conflict rules. |
| `extendTailwindMerge` | Creates a merger configuration that knows about OpenFrame's custom typography group. |
| `ods-typography` class group | Prevents custom typography utilities from being mistaken for text-color utilities. |

The frontend consumes this implementation from the OpenFrame OSS Library's frontend-core artifact. The application repository does not define a second local implementation in the supplied component set.

## Public API

### `cn`

```typescript
cn(...inputs: ClassValue[]): string
```

`cn` accepts any `ClassValue` supported by `clsx`, including:

- Static class strings.
- Conditional object entries.
- Arrays or nested combinations of supported values.
- Falsy values that should not contribute a class.

The returned value is suitable for a component's class-name property. The function is synchronous and has no side effects.

## Custom Typography Handling

The central design decision in this module is the explicit `ods-typography` class group. The configured group contains these custom utilities:

- `text-h1`
- `text-h2`
- `text-h3`
- `text-h4`
- `text-h5`
- `text-h6`
- `text-code`
- `text-badge`
- `text-shell-body`
- `text-wordmark`

Tailwind Merge cannot infer that these utilities represent typography. Because they use the `text-*` prefix, an unconfigured merger can classify them as text colors. That classification can incorrectly remove either a typography utility or a color utility when both are present.

By placing the custom utilities in their own group, Cn Util makes typography and color independent dimensions. A typography class and a text-color class can therefore coexist in the result.

```mermaid
flowchart TD
    Inputs["text-badge plus text-ods-text-on-accent"] --> Classify["Classify utilities"]
    Classify --> Custom["Custom utility is in ods-typography"]
    Classify --> Color["Color utility is in text-color"]
    Custom --> Preserve["Keep both utilities"]
    Color --> Preserve
    Preserve --> Output["Typography and color remain available"]
```

## Processing Flow

The runtime path for a call to `cn` is intentionally linear:

1. A caller supplies one or more class values.
2. `clsx` normalizes conditional values into a space-separated class string.
3. The extended Tailwind merger groups utilities, including the custom typography group.
4. Conflicting utilities are reduced according to Tailwind Merge rules.
5. The normalized class string is returned to the caller.

```mermaid
sequenceDiagram
    participant Caller as Component
    participant Cn as cn
    participant Clsx as clsx
    participant Merge as Configured twMerge
    Caller->>Cn: Provide class values
    Cn->>Clsx: Normalize inputs
    Clsx-->>Cn: Return class string
    Cn->>Merge: Resolve utility conflicts
    Merge-->>Cn: Return merged class string
    Cn-->>Caller: Return final classes
```

## Component Interaction

Cn Util sits at the boundary between component code and styling infrastructure. Components do not need to know whether a class is conditional or whether two Tailwind utilities conflict. They provide intent through class values; Cn Util centralizes normalization and conflict policy.

```mermaid
flowchart TD
    Component["Component styling intent"] --> Conditional["Conditional class values"]
    Conditional --> Cn["cn helper"]
    Cn --> Standard["Standard Tailwind conflict resolution"]
    Cn --> OpenFrame["OpenFrame typography conflict rules"]
    Standard --> Final["Final class string"]
    OpenFrame --> Final
    Final --> Render["Rendered element"]
```

## Behavior Examples

The examples below describe the observable behavior without depending on a particular component implementation.

### Conditional Composition

`cn` can combine a base class with a conditional class. Falsy conditional values are ignored by `clsx` before merging.

```typescript
cn('rounded-md', isActive && 'bg-accent')
```

### Tailwind Conflict Resolution

When two utilities belong to the same Tailwind conflict group, the merger resolves the conflict rather than returning both competing utilities.

```typescript
cn('p-2', 'p-4')
```

The result follows `tailwind-merge` semantics, so callers should not rely on both conflicting padding utilities being present.

### Typography and Color Coexistence

Custom typography utilities and text colors are deliberately placed in separate groups.

```typescript
cn('text-badge', 'text-ods-text-on-accent')
```

This preserves both the badge typography and its foreground color. The same rule applies to the other custom typography utilities listed in the configuration.

## Design Constraints

### Keep Custom Typography Utilities Registered

Whenever a new custom `text-*` utility is added to the Tailwind configuration, it should also be added to the `ods-typography` class group in Cn Util. Omitting it can reintroduce the ambiguity between typography and color utilities.

### Use `cn` for Composed Class Values

Components should pass conditional and potentially conflicting class values through `cn` instead of manually concatenating strings. This keeps behavior consistent and ensures the custom merge configuration is applied.

### Preserve Tailwind Merge Semantics

The module extends `tailwind-merge`; it does not replace the library's standard conflict rules. Changes to the merger configuration should be narrowly scoped to OpenFrame-specific utilities so standard Tailwind behavior remains predictable.

## Error and Edge-Case Behavior

Cn Util contains no explicit error handling, validation, I/O, or asynchronous work. Input interpretation and falsy-value handling are delegated to `clsx`, while conflict interpretation is delegated to the configured `tailwind-merge` instance. As a result:

- Empty or falsy class inputs contribute no class names.
- Valid non-conflicting classes are preserved.
- Conflicting classes are resolved by Tailwind Merge's grouping rules.
- Custom typography classes are protected from accidental text-color merging.

## Maintenance Checklist

When modifying Cn Util:

1. Add every new custom `text-*` utility to the `ods-typography` group.
2. Verify that typography and color utilities survive together.
3. Verify that standard Tailwind conflicts still resolve as expected.
4. Exercise conditional, array, and object-style `ClassValue` inputs when changing composition behavior.
5. Keep the implementation synchronous and side-effect free.

## Source Reference

The documented implementation is maintained in the OpenFrame OSS Library:

- [Cn Util source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/cn.ts)
