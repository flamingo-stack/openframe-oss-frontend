# Utils Cn

The Utils Cn module provides the shared class-name composition helper used by OpenFrame frontend applications. Its exported `cn` function combines conditional class values with `clsx` and then resolves conflicting Tailwind utility classes with an extended `tailwind-merge` configuration.

The module is intentionally small, but it sits at an important styling boundary: components can pass strings, conditional values, arrays, and other `ClassValue` inputs while preserving the intended result when multiple Tailwind utilities target the same CSS property.

## Purpose and Scope

Utils Cn addresses two related concerns:

- **Class-name composition:** delegates conditional-value handling to `clsx`.
- **Tailwind conflict resolution:** delegates utility precedence and conflict removal to a customized `tailwind-merge` instance.
- **Design-system typography protection:** registers OpenFrame-specific `text-*` typography utilities so they do not conflict with text-color utilities.

The module does not render UI, access application state, make network requests, or mutate the input values. It returns a class-name string suitable for a component's `className` property.

## Module Location and Ownership

The application consumes this implementation from the `@flamingo-stack/openframe-frontend-core` package supplied by the OpenFrame OSS Library. The source implementation is available in the [OpenFrame OSS Library `cn.ts` source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/cn.ts).

The local module-tree entry is `utils-cn`; the display name used in this documentation is **Utils Cn**.

## Architecture Overview

Utils Cn is a functional adapter around two external utilities. The first stage normalizes the caller's class values into a string. The second stage applies Tailwind-aware conflict resolution, including the custom `ods-typography` group.

```mermaid
flowchart LR
    Caller["OpenFrame component"] -->|"ClassValue inputs"| Cn["cn helper"]
    Cn -->|"Conditional composition"| Clsx["clsx"]
    Clsx -->|"Class-name string"| Merge["Customized tailwind-merge"]
    Typography["OpenFrame text utilities"] -->|"ods-typography group"| Merge
    Merge -->|"Conflict-free class string"| Caller
```

## Core Components

### `cn`

`cn` is the module's only exported runtime function. It accepts a variadic list of `ClassValue` inputs and returns the result of composing and merging them.

Conceptually, its pipeline is:

1. Receive class values from a component.
2. Call `clsx(inputs)` to omit falsey conditional values and flatten supported class-value structures.
3. Pass the resulting string to the configured `twMerge` function.
4. Return a string in which conflicting Tailwind utilities have been reduced according to Tailwind precedence rules and the custom OpenFrame groups.

The function is defined with the following effective shape:

```typescript
function cn(...inputs: ClassValue[]): string
```

`ClassValue` comes from `clsx`, so callers can use the class-value forms supported by that dependency rather than manually concatenating strings.

## Internal Configuration

### Customized Tailwind Merge Instance

The module creates a private `twMerge` instance using `extendTailwindMerge`. The extension declares an `ods-typography` class group containing the following OpenFrame utilities:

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

These utilities are typography or text-size semantics, not text colors. Registering them separately prevents `tailwind-merge` from treating them as members of the text-color group.

### Why the Custom Group Matters

Tailwind Merge has built-in knowledge of standard Tailwind utilities, but it cannot infer the semantics of project-specific utilities. A custom utility beginning with `text-` can therefore be misclassified as a color utility when it is not explicitly registered.

Without the custom group, a typography class and a text-color class could be considered conflicting even though both are required. For example, a component may need both a badge text size and an accessible text color. With the `ods-typography` group, those utilities remain independent.

```mermaid
flowchart TD
    Input["Component class values"] --> Parse["clsx normalizes values"]
    Parse --> Groups["tailwind-merge class groups"]
    Groups --> Standard["Standard Tailwind conflicts"]
    Groups --> Custom["ods-typography group"]
    Standard --> Result["Merged class string"]
    Custom --> Result
```

## Processing Flow

The processing behavior is deterministic for a fixed set of inputs and dependency versions.

```mermaid
sequenceDiagram
    participant Component as OpenFrame component
    participant Cn as cn helper
    participant Clsx as clsx
    participant Merge as tailwind merge
    Component->>Cn: Pass class values
    Cn->>Clsx: Normalize and compose inputs
    Clsx-->>Cn: Return composed class string
    Cn->>Merge: Resolve utility conflicts
    Merge-->>Cn: Return merged class string
    Cn-->>Component: Return final className value
```

## Conflict Resolution Semantics

The helper should be understood as a composition-and-normalization function rather than a simple string joiner.

### Standard Tailwind Utilities

When multiple utilities from the same recognized Tailwind conflict group are supplied, `tailwind-merge` applies its normal resolution behavior. This allows component-level overrides to be expressed by passing additional classes without manually removing earlier classes.

### OpenFrame Typography Utilities

The custom group makes the OpenFrame typography utilities mutually aware of one another while keeping them separate from color utilities. In practice:

- Multiple typography utilities can be reduced according to the custom group's conflict behavior.
- A typography utility and a text-color utility can coexist.
- An arbitrary text color such as `text-[--some-colour]` is not accidentally treated as a replacement for a typography utility.

The exact winner for two competing utilities follows the configured `tailwind-merge` behavior and the order in which values are supplied. The important design guarantee is that typography and color utilities do not silently annihilate each other merely because both use the `text-` prefix.

## Dependency Relationships

Utils Cn has two direct runtime dependencies and no application-service dependencies:

| Dependency | Responsibility in Utils Cn |
| --- | --- |
| `clsx` | Accepts and composes conditional class values into a class-name string. |
| `tailwind-merge` | Detects and removes conflicting Tailwind utility classes. |

The OpenFrame OSS Library packages this helper for consumption by the frontend application. The helper itself does not depend on GraphQL, NATS, authentication, routing, browser storage, or backend APIs.

```mermaid
flowchart TD
    App["Frontend application"] --> Core["OpenFrame frontend core"]
    Core --> Utils["Utils Cn"]
    Utils --> Clsx["clsx"]
    Utils --> Tailwind["tailwind-merge"]
    Utils --> Config["OpenFrame typography configuration"]
```

## Usage Pattern

A component can pass base classes, conditional classes, and an optional override through the helper:

```typescript
import { cn } from "@flamingo-stack/openframe-frontend-core";

const className = cn(
  "text-badge",
  isDisabled && "opacity-50",
  "text-ods-text-on-accent",
);
```

The resulting value preserves the typography utility and the color utility as separate concerns. Consumers should prefer `cn` over manual interpolation when composing Tailwind classes, especially when custom OpenFrame utilities are involved.

## Design Invariants

Maintainers should preserve the following invariants when changing the module:

1. **Keep `cn` variadic.** Callers rely on passing more than one class value.
2. **Keep `ClassValue` compatibility.** The helper should continue accepting the value forms supported by `clsx`.
3. **Run `clsx` before Tailwind merging.** Conditional values must be normalized before conflict resolution.
4. **Keep custom typography utilities registered.** Every custom `text-*` typography utility defined by the design system must be represented in the `ods-typography` group.
5. **Do not classify typography as color.** Typography and text-color utilities must remain independently composable.
6. **Return a string.** The public helper should remain directly usable as a component `className` value.

## Extension Guidelines

When a new custom typography utility is added to the Tailwind configuration:

1. Confirm whether it represents typography, text color, or another semantic category.
2. If it is typography and uses the `text-*` prefix, add it to the `ods-typography` class group in this module.
3. Add or update focused tests for interactions with text colors and other typography utilities.
4. Verify the generated class string in both conditional and override scenarios.

Do not add arbitrary application-specific classes to this group solely because they begin with `text-`. The group should describe the same semantic category as the registered OpenFrame typography utilities.

## Testing Considerations

Tests for Utils Cn should focus on observable class-string behavior:

- Plain class names are preserved.
- Falsey conditional inputs are omitted.
- Nested or compound class values supported by `clsx` are composed.
- Standard conflicting Tailwind utilities are merged.
- OpenFrame typography utilities are not removed when paired with text-color utilities.
- Competing typography utilities follow the configured merge order.
- Arbitrary text colors remain compatible with typography utilities.

A useful test matrix covers each custom utility family, especially `text-code`, `text-badge`, and the heading utilities, because their `text-*` names are the reason for the custom merge configuration.

## Operational Characteristics

- **Execution model:** synchronous and in-process.
- **State:** no mutable runtime state is exposed by the module.
- **I/O:** none.
- **Error handling:** errors, if any, originate from invalid values or dependency behavior; the helper does not perform recovery or logging.
- **Performance:** suitable for normal component render paths; it performs class-value normalization followed by merge parsing.
- **Browser specificity:** none in the helper itself; it can be used in browser-rendered components and other TypeScript code that needs class-name composition.

## Maintenance Checklist

Before modifying Utils Cn, verify:

- The exported name remains `cn`.
- The import remains compatible with the package's public export surface.
- The custom class group still matches the Tailwind configuration.
- New `text-*` utilities have an explicit semantic classification.
- Existing component styling does not lose text color when typography classes are added.
- Documentation and tests use the display name **Utils Cn** while source paths retain their repository naming conventions.

## Summary

Utils Cn is the shared class-name normalization boundary for OpenFrame frontend components. It combines flexible `clsx` inputs with Tailwind-aware conflict resolution and extends that resolution for OpenFrame typography utilities. Its primary architectural responsibility is preventing project-specific `text-*` typography classes from being mistaken for colors, ensuring that component styling remains composable, predictable, and compatible with the design system.
