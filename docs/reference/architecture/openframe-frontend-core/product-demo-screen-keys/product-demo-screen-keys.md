# Product Demo Screen Keys

The Product Demo Screen Keys module defines the stable vocabulary used to identify product-demo screens. It provides the canonical screen keys, human-readable labels, a picker-ready options list, and a runtime type guard for validating unknown values.

The module is intentionally small and framework-independent. It contains no React components, screen loaders, network calls, or rendering logic. Hosts can therefore use it in server-side code to validate persisted configuration and populate screen selectors without loading the screen implementations.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend. The package is pinned to the preview version recorded for this repository: `0.0.977`.

## Responsibilities

Product Demo Screen Keys has four closely related responsibilities:

- Define the canonical key-to-label map in `PRODUCT_SCREEN_LABELS`.
- Derive the `ProductScreenKey` union from that map.
- Expose `isProductScreenKey` for safe validation of values from untyped boundaries.
- Derive `PRODUCT_SCREEN_OPTIONS` for controls that need `{ value, label }` entries.

The keys are a persistence contract. A stored key must not be renamed because hosts may retain it per capability. To change wording, update the label; to introduce a new screen identity, add a new key.

## Architecture Overview

The module is the contract layer between screen-selection data and the modules that load or render product-demo screens. It deliberately does not depend on the registry or on individual screen implementations.

```mermaid
flowchart LR
    Host["Host Application"] --> Validation["isProductScreenKey"]
    Host --> Options["PRODUCT_SCREEN_OPTIONS"]
    Validation --> Labels["PRODUCT_SCREEN_LABELS"]
    Options --> Labels
    Registry["Product Demo Registry"] --> Keys["Product Screen Key"]
    Keys --> Labels
    Screens["Product Demo Screens"] --> Keys
```

The registry and screen modules are consumers of the key contract rather than dependencies of this leaf module. This separation allows a host to validate and select a screen before it loads the corresponding implementation.

## Screen Catalog

`PRODUCT_SCREEN_LABELS` is the source of truth for the supported screen identities and their display labels.

| Key | Display Label | Intended Demo Surface |
| --- | --- | --- |
| `remote-session` | Remote desktop session | Remote desktop session experience |
| `software-update` | Update software | Software update workflow |
| `devices` | Devices | Device inventory and management |
| `policies` | Policies | Policy management |
| `cloud-tenants` | Cloud tenants | Cloud tenant management |
| `tickets-board` | Ticket board | Ticket board experience |
| `logs` | Logs with a log open | Log viewer with an open detail |
| `knowledge` | Knowledge base | Knowledge-base experience |
| `scripts` | Script library and schedules | Scripts and scheduling experience |

The labels are presentation text. Code that selects or persists a screen should use the key, not the label, because labels may be revised without changing the screen identity.

## Data Model And Public API

### `PRODUCT_SCREEN_LABELS`

`PRODUCT_SCREEN_LABELS` is a readonly object whose keys are the supported `ProductScreenKey` values and whose values are the corresponding user-facing labels. The `as const` assertion preserves literal key and label types and prevents accidental widening.

This object is the authoritative declaration. The other exports are derived from it, which keeps the catalog, type guard, and picker options synchronized.

### `ProductScreenKey`

`ProductScreenKey` is the union of the keys in `PRODUCT_SCREEN_LABELS`:

```typescript
type ProductScreenKey = keyof typeof PRODUCT_SCREEN_LABELS;
```

This makes additions visible to TypeScript consumers while avoiding a second manually maintained union. It also means that removing a key is a breaking change for callers that use the removed literal.

### `PRODUCT_SCREEN_KEYS`

`PRODUCT_SCREEN_KEYS` is the runtime array of screen keys. It is created from `Object.keys(PRODUCT_SCREEN_LABELS)` and cast to `ProductScreenKey[]` because the source object establishes the key set.

Use this export when code needs to iterate over identities without display labels, such as validation helpers, tests, or registry checks.

### `isProductScreenKey`

`isProductScreenKey(value: unknown): value is ProductScreenKey` checks two conditions:

1. The value is a string.
2. The string is an own property of `PRODUCT_SCREEN_LABELS`.

The own-property check avoids accepting inherited names and narrows the value for TypeScript after a successful check. It is appropriate at boundaries such as persisted JSON, query parameters, CMS data, or API responses.

```typescript
import {
  isProductScreenKey,
  type ProductScreenKey,
} from '@flamingo-stack/openframe-frontend-core';

function readScreenKey(value: unknown): ProductScreenKey | undefined {
  return isProductScreenKey(value) ? value : undefined;
}
```

### `PRODUCT_SCREEN_OPTIONS`

`PRODUCT_SCREEN_OPTIONS` maps every key to a picker-friendly object with this shape:

```typescript
type ProductScreenOption = {
  value: ProductScreenKey;
  label: string;
};
```

The array is readonly at the type level and is derived from `PRODUCT_SCREEN_KEYS`, so every supported screen appears exactly once with its canonical label.

```typescript
import { PRODUCT_SCREEN_OPTIONS } from '@flamingo-stack/openframe-frontend-core';

const options = PRODUCT_SCREEN_OPTIONS.map(option => option.label);
```

## Relationship To Product Demo Modules

The Product Demo Screen Keys module sits beside the rest of the product-demo modules in the frontend core package:

- **Product Demo Cast** supplies demo people and organization context. It is separate from screen identity.
- **Product Demo Product Screen** provides the product-screen presentation boundary. It can receive a validated key or a resolved screen view.
- **Product Demo Registry** associates screen keys with screen loaders. The registry owns loading behavior; this module owns the key vocabulary.
- **Product Demo Screen Loading** provides loading-state behavior. It does not define which keys are valid.
- **Product Demo Screens** contains the concrete screen implementations, such as devices, policies, logs, scripts, and remote-session views.
- **Product Demo Types** defines shared product-demo view props. This module supplies the key type used to identify a view, but does not define view props.

Only the source file for this module was provided in the component set, so the exact loader signatures and render-time prop flow are intentionally not specified here.

## Selection And Loading Flow

A typical host flow validates an external value, presents the canonical options, and then passes the validated key to the product-demo integration that resolves the screen.

```mermaid
flowchart TD
    Input["Persisted Or External Value"] --> Guard{{"Valid Product Screen Key?"}}
    Guard -->|"No"| Fallback["Reject Or Choose Fallback"]
    Guard -->|"Yes"| Key["Validated Product Screen Key"]
    Options["PRODUCT_SCREEN_OPTIONS"] --> Picker["Screen Picker"]
    Picker --> Key
    Key --> Registry["Product Demo Registry"]
    Registry --> Loader["Screen Loader"]
    Loader --> View["Product Demo Screen View"]
```

The key module ends at validation and option generation. Loading, suspense, error handling, and rendering belong to the registry and screen integration layers.

## Picker Interaction

The options export supports a generic selector without duplicating labels in application code:

```mermaid
sequenceDiagram
    participant Host as Host Application
    participant Keys as Product Demo Screen Keys
    participant Picker as Screen Picker
    participant Registry as Product Demo Registry
    Host->>Keys: Read PRODUCT_SCREEN_OPTIONS
    Keys-->>Picker: Provide value and label entries
    Picker-->>Host: Return selected value
    Host->>Keys: Validate selected value
    Keys-->>Host: Narrow to ProductScreenKey
    Host->>Registry: Resolve screen by key
    Registry-->>Host: Return screen loader or view
```

A picker should submit `option.value`. The label is for presentation and should not be used as a persistence identifier.

## Validation Behavior

The type guard is deliberately conservative:

| Input | Result |
| --- | --- |
| A supported key such as `devices` | `true` |
| An unsupported string | `false` |
| A number, object, array, `null`, or `undefined` | `false` |
| A string matching a prototype property but not a catalog key | `false` |

The guard does not normalize values. Case changes, whitespace, aliases, and label text are not converted into valid keys. If an application needs migration or normalization, perform that policy before calling the guard and keep the canonical output in the supported key format.

## Compatibility And Change Management

Because keys can be stored by hosts, changes should follow these rules:

- Do not rename an existing key.
- Do not repurpose a key for a different screen.
- Add a new key for a new screen identity.
- Keep labels suitable for user-facing picker controls.
- Ensure a new key is also supported by the product-demo registry and its corresponding screen implementation before exposing it to users.
- Treat removing a key as a migration-sensitive change because persisted configurations may still contain it.

The derived type, key array, guard, and options list update automatically when `PRODUCT_SCREEN_LABELS` changes. The runtime registry does not update automatically; it must be updated by the product-demo integration that owns loaders.

## Testing Considerations

Tests for this module should focus on the contract rather than rendering details:

- Assert that every expected key has a label.
- Assert that `PRODUCT_SCREEN_KEYS` contains the same identities as `PRODUCT_SCREEN_LABELS`.
- Assert that `PRODUCT_SCREEN_OPTIONS` preserves each key and label pair.
- Test `isProductScreenKey` with valid keys and representative invalid unknown values.
- Test that inherited property names are rejected.
- When adding a screen, add coverage that confirms the key is accepted and that the registry can resolve it in the integration layer.

## Dependency Boundary

This module has no React or loader dependency. Its only runtime input is the static label object, and its only runtime outputs are the derived arrays and predicate result.

```mermaid
flowchart LR
    Labels["PRODUCT_SCREEN_LABELS"] --> KeyType["ProductScreenKey"]
    Labels --> KeyList["PRODUCT_SCREEN_KEYS"]
    Labels --> Guard["isProductScreenKey"]
    KeyList --> Options["PRODUCT_SCREEN_OPTIONS"]
    Guard --> Consumer["Host Validation"]
    Options --> Consumer
```

This leaf design keeps server-side validation and picker generation inexpensive and prevents screen-loader concerns from leaking into configuration code.

## Source Reference

The implementation is defined in the OpenFrame frontend core library:

- [Product Demo Screen Keys source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/product-demo/screen-keys.ts)

The library is consumed by OpenFrame OSS Frontend through the pinned `@flamingo-stack/openframe-frontend-core` package version described above.
