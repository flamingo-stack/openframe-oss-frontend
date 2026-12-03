# Product Demo Cast

The Product Demo Cast module provides the identity and branding data used by product-demo fixtures. It separates stable demo-story metadata, such as names and roles, from host-owned media, such as portraits and customer logos. Product screens can therefore render consistent demo scenarios without requiring the shared library to own storage URLs.

The module is implemented in the OpenFrame OSS Library and consumed by applications through the `@flamingo-stack/openframe-frontend-core` artifact. Its source is [cast.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/product-demo/cast.tsx).

## Responsibilities

Product Demo Cast has four primary responsibilities:

- Define the host-supplied `ProductDemoCast` input shape.
- Resolve fixture keys into complete demo people and organizations.
- Apply optional host-owned avatar and logo URLs without mutating fixture data.
- Expose the resolved cast through React context for product-demo screens.

It does not fetch media, validate URLs, persist cast configuration, or choose which product screen is displayed. Those concerns belong to the host application and the surrounding product-demo modules.

## Architecture Overview

The module has a small adapter architecture. Shared fixtures provide the canonical people and organizations. The host provides optional media keyed by fixture identity. `resolveProductDemoCast` combines both sources, while `ProductDemoCastProvider` and `useProductDemoCast` make the result available to descendant screens.

```mermaid
flowchart LR
    Host["Host Application"] -->|"ProductDemoCast"| Provider["ProductDemoCastProvider"]
    Provider --> Context["React Context"]
    Context --> Hook["useProductDemoCast"]
    Hook --> Resolver["resolveProductDemoCast"]
    Fixtures["Shared Demo Fixtures"] --> Resolver
    Host --> Resolver
    Resolver --> Cast["Resolved DemoCast"]
    Cast --> Screens["Product Demo Screens"]
```

The provider is optional. A screen can still obtain a usable cast when no provider is mounted because the resolver falls back to fixture data and initials.

## Data Model

### Product Demo Cast

`ProductDemoCast` is the host integration contract:

- `people` is an optional read-only record keyed by a person persona slug, such as `tech`, `leo`, or `alex-reed`.
- Each person entry may contain an `avatarUrl`, or may be `undefined`.
- `organizations` is an optional read-only record keyed by a customer key, such as `acme`, `northbridge`, or `harbor`.
- Each organization entry may contain a `logoUrl`, or may be `undefined`.
- A URL may also be `null`, which is treated the same as an omitted URL.

The record values are intentionally partial. The host may brand only some cast members, and all unbranded members remain renderable.

### Demo Person

`DemoPerson` is the resolved representation of a fixture person:

| Field | Meaning |
| --- | --- |
| `id` | Stable fixture identifier. |
| `slug` | Persona slug used to look up host media. |
| `name` | Display name from the shared fixture. |
| `initials` | Fallback visual identity when no portrait is available. |
| `role` | Demo role, such as technician or end user. |
| `avatarUrl` | Optional host-owned portrait URL. |

The `role` type is derived from the shared `DEMO_PEOPLE` fixture rather than redefined locally. This keeps the cast contract aligned with the fixture vocabulary.

### Demo Organization

`DemoOrganization` is the resolved representation of a fixture organization:

| Field | Meaning |
| --- | --- |
| `id` | Stable fixture identifier. |
| `name` | Customer display name from the shared fixture. |
| `initials` | Fallback visual identity when no logo is available. |
| `domain` | Customer domain used by the demo story. |
| `logoUrl` | Optional host-owned logo URL. |

### Demo Cast

`DemoCast` is the resolved lookup interface exposed to screens:

- `person(key: DemoPersonKey): DemoPerson`
- `organization(key: DemoOrganizationKey): DemoOrganization`

Consumers use fixture keys rather than depending on the underlying fixture-record shape. This keeps screen code focused on the story it is rendering and centralizes media resolution in one place.

## Resolution Behavior

`resolveProductDemoCast` returns a new object containing two lookup functions. Each lookup reads the canonical fixture entry and creates a new result object.

```mermaid
flowchart TD
    Start["Resolve Cast"] --> Input{"Host Cast Provided?"}
    Input -->|"No"| FixtureOnly["Read Shared Fixture"]
    Input -->|"Yes"| ReadHost["Read Host Media Record"]
    ReadHost --> Fixture["Read Shared Fixture"]
    FixtureOnly --> Merge["Copy Fixture Fields"]
    Fixture --> Merge
    Merge --> PersonOrOrg{"Person or Organization?"}
    PersonOrOrg -->|"Person"| PersonMedia["Lookup Person Slug Avatar"]
    PersonOrOrg -->|"Organization"| OrganizationMedia["Lookup Organization Key Logo"]
    PersonMedia --> Fallback["Use Undefined When Missing"]
    OrganizationMedia --> Fallback
    Fallback --> Result["Return Resolved Cast Entry"]
```

### Person Resolution

For a person key, the resolver:

1. Reads the person from `DEMO_PEOPLE`.
2. Uses the fixture person's `slug` to look up `cast.people[slug]`.
3. Reads `avatarUrl` from the host entry.
4. Converts a missing or null value to `undefined`.
5. Returns the fixture fields plus the resolved `avatarUrl`.

The lookup is slug-based because a persona slug is the stable media-facing identity, while the fixture key is an internal scenario key.

### Organization Resolution

For an organization key, the resolver:

1. Reads the organization from `DEMO_ORGANIZATIONS`.
2. Uses the organization key to look up `cast.organizations[key]`.
3. Reads `logoUrl` from the host entry.
4. Converts a missing or null value to `undefined`.
5. Returns the fixture fields plus the resolved `logoUrl`.

### Fallbacks

When a host does not provide a picture, the resolved object still contains all required identity fields. Rendering components can use `initials` instead of conditionally handling an absent person or organization. This supports:

- no provider mounted;
- a null provider value;
- a partially branded cast;
- an omitted record entry; and
- an entry whose URL is null.

## React Integration

### Product Demo Cast Provider

`ProductDemoCastProvider` stores the host cast in a React context. It accepts:

- `cast: ProductDemoCast | null`;
- `children: ReactNode`.

The provider should be mounted once around the product-demo screens that need host-owned portraits or logos. It does not resolve the cast itself and does not alter its input.

```mermaid
sequenceDiagram
    participant Host as Host Application
    participant Provider as ProductDemoCastProvider
    participant Context as React Context
    participant Screen as Product Demo Screen
    participant Hook as useProductDemoCast
    participant Resolver as resolveProductDemoCast

    Host->>Provider: Pass cast and children
    Provider->>Context: Store cast
    Screen->>Hook: Request resolved cast
    Hook->>Context: Read host cast
    Context-->>Hook: Return cast or null
    Hook->>Resolver: Resolve fixture identity and media
    Resolver-->>Hook: Return DemoCast
    Hook-->>Screen: Return person and organization lookups
```

### useProductDemoCast

`useProductDemoCast` is the screen-facing hook. It:

1. Reads the nearest `ProductDemoCastContext`.
2. Memoizes the result of `resolveProductDemoCast`.
3. Recomputes when the context value changes.
4. Returns a `DemoCast` regardless of whether a provider exists.

The memoization makes the resolved lookup object stable while the host cast reference is stable. Hosts should therefore avoid recreating an equivalent cast object on every render when descendant screens rely on referential stability.

## Component Interaction

```mermaid
flowchart TD
    Screen["Product Demo Screen"] --> Hook["useProductDemoCast"]
    Hook --> ProviderState["Nearest Provider Value"]
    ProviderState --> Resolver["resolveProductDemoCast"]
    Resolver --> PersonLookup["person(key)"]
    Resolver --> OrganizationLookup["organization(key)"]
    PersonLookup --> PersonFixture["DEMO_PEOPLE"]
    OrganizationLookup --> OrganizationFixture["DEMO_ORGANIZATIONS"]
    PersonLookup --> AvatarRecord["Host People Record"]
    OrganizationLookup --> LogoRecord["Host Organizations Record"]
    PersonLookup --> PersonView["Person Identity and Avatar"]
    OrganizationLookup --> OrganizationView["Organization Identity and Logo"]
```

The cast module is a shared identity boundary for product-demo screens such as device, ticket, knowledge, policy, script, software-update, cloud-tenant, log, and remote-session demonstrations. Those screens can request the same person or organization by fixture key and receive consistent identity data.

## Dependency Relationships

The module depends on the following local library concerns:

- `DEMO_PEOPLE`, `DEMO_ORGANIZATIONS`, `DemoPersonKey`, and `DemoOrganizationKey` from the shared product-demo fixtures.
- React context, context consumption, memoization, and React node typing.

The module is part of the `openframe-frontend-core` package. The application in this repository consumes that package at the pinned prerelease reference recorded in the repository ecosystem metadata. The cast implementation itself does not depend on network clients, GraphQL, NATS, browser storage, or image fetching.

```mermaid
flowchart LR
    App["OpenFrame Frontend Application"] --> Package["openframe-frontend-core"]
    Package --> CastModule["Product Demo Cast"]
    CastModule --> React["React Runtime"]
    CastModule --> Fixtures["Product Demo Shared Fixtures"]
    CastModule --> Screens["Product Demo Screens"]
```

## Usage Pattern

A host supplies only the media it owns and mounts the provider around the relevant screen tree:

```tsx
import {
  ProductDemoCastProvider,
  useProductDemoCast,
} from '@flamingo-stack/openframe-frontend-core';

const cast = {
  people: {
    tech: { avatarUrl: technicianPortraitUrl },
  },
  organizations: {
    acme: { logoUrl: customerLogoUrl },
  },
};

function DemoSurface() {
  const demoCast = useProductDemoCast();
  const technician = demoCast.person('tech');
  const customer = demoCast.organization('acme');

  return `${technician.name} supports ${customer.name}`;
}

export function ProductDemo() {
  return (
    <ProductDemoCastProvider cast={cast}>
      <DemoSurface />
    </ProductDemoCastProvider>
  );
}
```

The example demonstrates the contract, not a required application route. Hosts should provide actual media URLs from their own asset configuration and keep those URLs outside the shared fixture definitions.

## Operational Characteristics

### Purity And Immutability

`resolveProductDemoCast` does not mutate `DEMO_PEOPLE`, `DEMO_ORGANIZATIONS`, or the supplied host cast. The lookup functions create new objects by spreading fixture entries and adding the resolved media field.

### Rendering Stability

The hook memoizes the resolved cast by the context value. A changed cast reference causes new lookup functions to be produced; an unchanged reference preserves the prior resolved object.

### Missing Media

Missing media is represented as `undefined`, not as a missing resolved identity object. Product screens should render initials when `avatarUrl` or `logoUrl` is absent.

### Scope

The provider applies only to descendants in the same React tree. Product-demo screens outside the provider continue to work, but they use initials unless they receive cast data through another integration boundary.

## Testing Considerations

Tests for this module should verify behavior rather than implementation details:

- resolving without an argument returns fixture identity and no media URLs;
- a person avatar is found by the fixture person's slug;
- an organization logo is found by organization key;
- null, missing, and undefined media values fall back to initials-compatible `undefined` fields;
- unrelated people and organizations remain unaffected by partial cast input;
- provider descendants receive the supplied cast; and
- the hook returns a stable resolved cast while the context reference remains unchanged.

Because the resolver has no asynchronous work, these cases can be tested synchronously. Provider tests should use a small descendant component that calls `useProductDemoCast` and records the resolved person or organization.

## Extension Guidelines

When adding a new demo identity:

1. Add its canonical metadata to the shared fixture definitions.
2. Preserve the fixture key and, for people, the media-facing slug contract.
3. Keep host media optional so existing hosts continue to render.
4. Avoid adding storage URLs to the shared library fixture.
5. Keep lookup and fallback behavior centralized in this module.

When changing the cast contract, consider every product-demo screen that consumes `DemoCast`, as well as applications that mount `ProductDemoCastProvider`. Changes to fixture keys or person slugs are especially significant because they can make an existing host media map stop resolving without producing a type error.

## Summary

Product Demo Cast is the identity adapter for reusable product-demo stories. It combines library-owned fixture metadata with optional host-owned pictures, exposes consistent person and organization lookup functions, and provides those functions through an optional React context. Its fallback-first design lets every product-demo screen render safely with initials while allowing branded hosts to supply media independently.
