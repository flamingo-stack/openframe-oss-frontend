# Navigation Site Nav Mobile Menus

The Navigation Site Nav Mobile Menus module provides the shared predicate that determines whether a site navigation configuration has content suitable for a mobile navigation surface. It keeps the mobile menu trigger and the lazily mounted mobile sheet aligned around one decision: whether the resolved navigation contains at least one menu entry.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` library consumed by OpenFrame OSS Frontend. Its implementation is intentionally small, but it protects an important interaction contract: the header should not open an empty mobile navigation sheet.

## Purpose And Scope

The Navigation Site Nav Mobile Menus module answers one question:

> Does the supplied site navigation contain any mobile menu entries, falling back to the regular menus when mobile-specific menus are not configured?

It does not render a button or sheet, manage open state, perform routing, or transform navigation items. Those responsibilities remain with the host navigation components, including the mobile menu trigger and `MobileNavSheet`.

## Architecture Overview

The module sits between a host application's site navigation configuration and two independent consumers:

- The header uses the result to decide whether to display a mobile menu button.
- The mobile navigation sheet uses the same result before it is mounted or opened.
- The navigation configuration supplies either a mobile-specific menu collection or the standard menu collection as a fallback.

```mermaid
flowchart LR
    Config["Site navigation configuration"] --> Predicate["siteNavHasMobileMenus"]
    Predicate --> Header["Mobile menu button"]
    Predicate --> Sheet["Mobile navigation sheet"]
    Config --> Menus["Standard menus"]
    Config --> MobileMenus["Mobile-specific menus"]
    Menus --> Predicate
    MobileMenus --> Predicate
```

The predicate is deliberately kept separate from `MobileNavSheet`. The host can evaluate it on every page without loading the sheet implementation until the user opens the menu.

## Core Component

### `siteNavHasMobileMenus`

**Source:** [`site-nav-mobile-menus.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/site-nav-mobile-menus.ts)

```typescript
export function siteNavHasMobileMenus(
  nav: Pick<SiteNav, 'menus' | 'mobileMenus'>,
): boolean {
  return (nav.mobileMenus ?? nav.menus).length > 0;
}
```

The function accepts only the two `SiteNav` properties needed for this decision:

| Input | Meaning | Resolution Behavior |
| --- | --- | --- |
| `menus` | The standard site navigation menu collection | Used when `mobileMenus` is absent or `undefined` |
| `mobileMenus` | An optional mobile-specific menu collection | Used whenever it is defined, including when it is empty |

The return value is `true` when the selected collection has one or more entries and `false` when it is empty.

### Input Narrowing

The parameter uses `Pick<SiteNav, 'menus' | 'mobileMenus'>` rather than requiring a complete `SiteNav` object. This has two benefits:

1. Callers can pass the navigation fields needed for the decision without constructing unrelated site metadata.
2. The function's dependency surface documents that menu availability is independent of branding, authentication, footer links, or other site navigation properties.

The `SiteNav` type and the navigation item model are owned by the shared OpenFrame frontend library. This module consumes their menu fields but does not modify or reinterpret their entries.

## Resolution Rules

The implementation uses nullish fallback semantics:

```typescript
(nav.mobileMenus ?? nav.menus).length > 0
```

This produces the following behavior:

| `mobileMenus` | `menus` | Selected Collection | Result |
| --- | --- | --- | --- |
| Non-empty | Any value | `mobileMenus` | `true` |
| Empty | Non-empty | Empty `mobileMenus` | `false` |
| `undefined` | Non-empty | `menus` | `true` |
| `undefined` | Empty | `menus` | `false` |

An explicitly configured empty `mobileMenus` collection therefore disables the standard-menu fallback. This allows a site navigation configuration to intentionally suppress mobile menu entries even when desktop or standard menus exist.

The function falls back only for `null` or `undefined` values because it uses `??`, not a truthiness check. Empty arrays remain valid, intentional configuration values.

## Data Flow

The data flow is synchronous and side-effect free. No network request, state update, route transition, or lazy-loading action occurs inside the module.

```mermaid
flowchart TD
    Start["Host provides menu fields"] --> Check["Read mobileMenus"]
    Check --> Decision{{"mobileMenus defined?"}}
    Decision -->|"Yes"| SelectMobile["Select mobileMenus"]
    Decision -->|"No"| SelectStandard["Select menus"]
    SelectMobile --> Count["Read collection length"]
    SelectStandard --> Count
    Count --> HasEntries{{"Length greater than zero?"}}
    HasEntries -->|"Yes"| Available["Return true"]
    HasEntries -->|"No"| Unavailable["Return false"]
```

## Component Interaction

The function is designed for two callers that must make a consistent decision without sharing rendering state. The header can use the result to render or omit its trigger, while the sheet can use the same navigation configuration when it is eventually opened.

```mermaid
sequenceDiagram
    participant Host as Host page
    participant Header as Site header
    participant Check as Navigation predicate
    participant Sheet as Mobile navigation sheet
    Host->>Header: Provide site navigation fields
    Header->>Check: Evaluate menu availability
    Check-->>Header: Return true or false
    alt menus available
        Header-->>Host: Render mobile menu trigger
        Host->>Sheet: Open sheet after user action
        Sheet->>Check: Reuse the same menu decision
        Check-->>Sheet: Confirm non-empty menu source
        Sheet-->>Host: Render navigation entries
    else no menus available
        Header-->>Host: Omit mobile menu trigger
    end
```

## Process Flow

A typical host integration follows this process:

1. Obtain the current `SiteNav` configuration.
2. Pass its `menus` and `mobileMenus` fields to `siteNavHasMobileMenus`.
3. Render the mobile menu trigger only when the function returns `true`.
4. Keep the mobile sheet lazy or conditional so it is not loaded for pages without mobile navigation content.
5. When the trigger is activated, provide the same navigation configuration to the sheet.

The module does not prescribe a particular rendering framework or state-management strategy. It only establishes the shared availability check.

## Dependency Relationships

```mermaid
flowchart TD
    Type["SiteNav type"] --> Fields["menus and mobileMenus fields"]
    Fields --> Predicate["siteNavHasMobileMenus"]
    Predicate --> Trigger["Header trigger visibility"]
    Predicate --> Lazy["Mobile sheet loading decision"]
    Lazy --> Render["Mobile navigation rendering"]
```

The direct code dependency is the type-only `SiteNav` import from the shared library's navigation types. At runtime, the function depends only on the shape of the object passed by the caller and the array `length` property.

The broader delivery relationship is:

- **Provider:** OpenFrame OSS Library, artifact `@flamingo-stack/openframe-frontend-core`.
- **Consumer:** OpenFrame OSS Frontend, which consumes the preview package version `0.0.977`.
- **Implementation ownership:** The source file is maintained in the OpenFrame OSS Library repository and is reused by applications built on that library.

## Edge Cases And Configuration Semantics

### No Mobile-Specific Configuration

When `mobileMenus` is `undefined`, the function uses `menus`. This supports sites that define one menu collection for both desktop and mobile contexts.

### Explicitly Empty Mobile Menus

When `mobileMenus` is an empty array, the function returns `false` even if `menus` contains entries. This is an explicit opt-out, not a missing configuration case.

### Empty Standard Menus

If both collections are absent from the effective input model or the selected collection is empty, the function returns `false`. Normal `SiteNav` typing is expected to provide `menus`; callers should preserve that contract rather than passing malformed values.

### Non-Empty Collections

The function checks only collection length. It does not inspect labels, URLs, permissions, feature flags, or whether individual entries are renderable. Any filtering or authorization must happen before the navigation configuration reaches this predicate or within the navigation renderer.

## Testing Guidance

Tests for this module should focus on the fallback contract and the distinction between an absent mobile collection and an explicitly empty one.

Recommended cases:

| Case | Expected Result |
| --- | --- |
| `mobileMenus` contains entries | `true` |
| `mobileMenus` is empty and `menus` contains entries | `false` |
| `mobileMenus` is `undefined` and `menus` contains entries | `true` |
| Both effective collections are empty | `false` |
| A collection contains one entry with minimal navigation data | `true` |

Because the function is pure, these tests can be ordinary synchronous unit tests. No browser, router, network client, or rendered component is required.

## Operational Considerations

The function is inexpensive enough to call during every render or page evaluation. It allocates no collection, mutates no input, and has no observable side effects. Its small input projection also makes it suitable for use in applications that load the full mobile sheet lazily.

The main maintenance risk is changing fallback semantics accidentally. In particular, replacing nullish fallback with a truthiness-based expression could cause empty `mobileMenus` to fall back to `menus`, removing the explicit opt-out behavior. Any change to this rule should be accompanied by tests covering both `undefined` and empty-array configurations.

## Summary

Navigation Site Nav Mobile Menus is a focused availability boundary for responsive site navigation. `siteNavHasMobileMenus` selects mobile-specific menus when configured, otherwise uses standard menus, and returns whether the selected collection contains entries. By sharing this result between the header trigger and the mobile sheet, the module prevents empty sheets while preserving lazy loading and explicit mobile-navigation opt-out behavior.
