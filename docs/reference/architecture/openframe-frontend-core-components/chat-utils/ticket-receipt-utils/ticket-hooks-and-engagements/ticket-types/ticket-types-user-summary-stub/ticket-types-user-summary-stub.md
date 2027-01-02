# Ticket Types User Summary Stub

## Purpose

The Ticket Types User Summary Stub module documents a small set of shared frontend primitives supplied by the `@flamingo-stack/openframe-frontend-core` artifact and consumed by the OpenFrame web application. The module groups three related concerns:

- `UserSummary`, a responsive user identity card with avatar, authentication-provider indicators, optional MSP context, and a compact presentation.
- `YesNoDisplay`, a visual boolean or feature-value presentation using success and failure icons.
- Vitest navigation and browser-environment setup helpers used to keep component tests deterministic.

The module is a **stub** in an intentional sense. `UserSummary` accepts the future profile-editing props `editHref`, `userId`, `profileData`, `editablePhoto`, and `onPhotoChange`, but does not currently implement navigation, analytics, profile editing, or photo uploads. These props preserve the host application's intended call-site contract while those features remain outside the stub.

## Module Context

The implementation is assembled from the OpenFrame OSS Library rather than defined in this repository. The frontend consumes the pinned npm artifact `@flamingo-stack/openframe-frontend-core` at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

| Concern | Supplied By | Role |
| --- | --- | --- |
| User identity presentation | OpenFrame OSS Library, `user-summary-stub.tsx` | Renders the full and compact user summary variants |
| Boolean and feature-value presentation | OpenFrame OSS Library, `yes-no-display.tsx` | Renders Yes or No states and normalizes feature values |
| Test environment and navigation mocks | OpenFrame OSS Library, `vitest.setup.ts` | Provides browser shims, router mocks, and search-parameter controls |

Source files:

- [`user-summary-stub.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/user-summary-stub.tsx)
- [`yes-no-display.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/yes-no-display.tsx)
- [`vitest.setup.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/vitest.setup.ts)

## Architecture Overview

The module has a presentation layer and a test-support layer. The presentation layer is client-side React code. `UserSummary` delegates remote or proxied avatar URL handling to `useProxiedImageUrl` and image rendering to the library's image shim. `YesNoDisplay` delegates iconography to the custom icon set. The test setup registers a navigation implementation so components that use the library's navigation shim can be rendered without a framework router.

```mermaid
flowchart TD
    HostApp["OpenFrame Web Application"] --> UserSummary["UserSummary"]
    HostApp --> YesNoDisplay["YesNoDisplay"]
    UserSummary --> ImageShim["Image Shim"]
    UserSummary --> ProxiedImage["useProxiedImageUrl"]
    YesNoDisplay --> CustomIcons["Custom Check and X Icons"]
    Vitest["Vitest Test Runner"] --> TestSetup["Vitest Setup"]
    TestSetup --> NavigationShim["Registered Navigation Implementation"]
    TestSetup --> BrowserShims["matchMedia, ResizeObserver, Storage"]
    NavigationShim --> HostApp
```

## User Summary

### Responsibilities

`UserSummary` renders identity information in either a full profile-style layout or a compact horizontal row. It accepts required `name` and `email` values, while optional props control the displayed subtitle, avatar, authentication providers, MSP context, and edit-profile placeholder.

The component is declared as a client component because it uses the proxied-image hook and renders interactive-application primitives. It does not itself perform data fetching or mutate profile state.

### Props

| Prop | Type | Default | Behavior |
| --- | --- | --- | --- |
| `name` | `string` | Required | Primary user label and fallback avatar initials |
| `email` | `string` | Required | Secondary line when `subtitle` is absent or blank |
| `avatarUrl` | `string \| null` | None | Proxied image source when present; otherwise initials are rendered |
| `subtitle` | `string \| null` | `null` | Replaces the email line when it contains non-whitespace text |
| `authProviders` | `string[]` | None | Displays an `Authorized by` row for recognized or fallback providers |
| `showEditButton` | `boolean` | `false` | Shows the text label `Edit Profile`; it is not a functioning button in the stub |
| `editHref` | `string` | None | Accepted for the future edit route, currently ignored |
| `userId` | `string` | None | Accepted for future analytics or edit integration, currently ignored |
| `profileData` | `unknown` | None | Accepted for host-specific profile data, currently ignored |
| `mspPreview` | Object or `null` | None | Adds MSP name, logo badge, seat count, technician count, and annual revenue |
| `compact` | `boolean` | `false` | Selects the compact avatar-and-name row instead of the full layout |
| `avatarSize` | `number` | `AVATAR_SIZE_PX.md` | Controls the compact avatar dimensions |
| `editablePhoto` | `boolean` | None | Reserved for a future photo-upload control, currently ignored |
| `onPhotoChange` | `(url: string \| null) => void` | None | Reserved for future photo-upload callbacks, currently ignored |

The `mspPreview` object can contain `name`, `seatCount`, `technicianCount`, `annualRevenue`, and `logoUrl`. Numeric values are shown only when they are actually numbers. The annual revenue is formatted with a currency prefix, while the other counts receive `Seats` or `Technicians` labels.

### Rendering Modes

The full layout uses a large circular avatar, an identity text stack, optional MSP details, and a responsive authorization or edit area. On desktop-sized layouts, authorization and edit content is aligned to the right. On smaller layouts, the same information moves to a separate row below the identity block.

The compact layout is intended for dense contexts such as comment headers. It uses a caller-selected avatar size, a rounded-square avatar, a two-character initials fallback, and a single line for the user name and optional MSP name. The second line chooses a non-blank subtitle before falling back to email.

```mermaid
flowchart TD
    Start["UserSummary Receives Props"] --> ResolveImages["Resolve Avatar and MSP Image URLs"]
    ResolveImages --> CompactCheck{{"Compact Mode?"}}
    CompactCheck -->|"Yes"| CompactAvatar["Render Compact Avatar and Name Row"]
    CompactCheck -->|"No"| FullAvatar["Render Full Profile Avatar and Identity Stack"]
    CompactAvatar --> MspBadge["Overlay MSP Logo When Available"]
    FullAvatar --> MspDetails["Render MSP Details When Available"]
    FullAvatar --> ResponsiveMeta["Render Authorization and Edit Placeholder Responsively"]
    MspBadge --> Finish["Return Client-Side UI"]
    MspDetails --> ResponsiveMeta
    ResponsiveMeta --> Finish
```

### Avatar And MSP Handling

When `avatarUrl` is present, the component passes it through `useProxiedImageUrl` with `directHttps` disabled before giving it to the image shim. If no user avatar is available, the full layout displays the first uppercase character of the name, while the compact layout displays up to two initials derived from the name's space-separated parts.

An MSP badge is rendered only when `mspPreview` exists. In compact mode, the badge is an overlaid small logo only when `logoUrl` exists. In the full layout, the badge always has a circular container: it uses the MSP logo when available and otherwise falls back to the first uppercase character of the MSP name or a question mark.

### Authentication Providers

Provider names are normalized to lowercase before icon selection:

- `google` uses the Google logo asset.
- `microsoft` and `azure` use the Microsoft logo asset.
- `slack` and `slack_oidc` use a neutral circular marker.
- Unknown provider values also use the neutral marker.

The provider row is omitted when `authProviders` is absent or empty. The desktop and mobile layouts both use the same provider list, but position it differently through responsive utility classes.

### Number Formatting

The internal `formatNumber` helper abbreviates large values for MSP preview metadata:

| Input Range | Display Form |
| --- | --- |
| Billions | One decimal place when needed plus `B` |
| Millions | One decimal place when needed plus `M` |
| Thousands | Rounded value plus `K` |
| Below one thousand | Locale-formatted number |

The helper is presentation-only. It does not alter the numeric values supplied by the host application.

### Stub Boundaries

The following behavior is deliberately not implemented:

- `showEditButton` renders a muted `Edit Profile` label rather than a clickable control.
- `editHref` is not used for navigation.
- `userId` is not emitted for analytics or event tracking.
- `profileData` is accepted without interpretation.
- `editablePhoto` does not replace the avatar with an upload widget.
- `onPhotoChange` is never invoked.

Consumers should therefore treat these props as forward-compatible API surface, not as active functionality.

## Yes No Display

### Responsibilities

`YesNoDisplay` provides a consistent icon-and-label treatment for boolean states. It accepts a boolean `value`, optional replacements for the positive and negative labels, optional `customText`, and an optional CSS class string.

When `customText` is present, the component always renders the check-circle icon and the custom text, regardless of `value`. Without custom text, a truthy value renders the check-circle icon and positive label, while a false value renders the X-circle icon and negative label.

### Feature Value Evaluation

`evaluateFeatureValue` converts string-like feature values into a boolean using an explicit data-type strategy:

- Empty, `null`, `undefined`, `n/a`, `none`, and `-` values evaluate to `false`.
- Boolean values recognize `true`, `1`, `yes`, and check-mark forms as `true`.
- Text values treat check marks as true, explicit negative words and zero as false, and other non-empty text as true.
- Number values evaluate to true only when parsing produces a number greater than zero.
- Unsupported or unmatched cases fall back to `false`.

The evaluator is useful when feature values arrive from APIs or records as strings instead of native booleans. It is separate from `YesNoDisplay`, allowing callers to normalize data before choosing how to render it.

```mermaid
flowchart TD
    RawValue["Raw Feature Value"] --> EmptyCheck{{"Empty or Explicit Null Marker?"}}
    EmptyCheck -->|"Yes"| NoState["False"]
    EmptyCheck -->|"No"| TypeCheck{{"Declared Data Type"}}
    TypeCheck -->|"Boolean"| BooleanRules["Recognize True, One, Yes, or Check Mark"]
    TypeCheck -->|"Text"| TextRules["Recognize Positive and Negative Text Rules"]
    TypeCheck -->|"Number"| NumberRules["Parse and Require Value Greater Than Zero"]
    BooleanRules --> Display["YesNoDisplay"]
    TextRules --> Display
    NumberRules --> Display
    NoState --> Display
    Display -->|"True or Custom Text"| Positive["Check Icon and Positive Text"]
    Display -->|"False"| Negative["X Icon and Negative Text"]
```

## Test Environment Support

### Vitest Setup

The shared Vitest setup prepares the browser-like environment used by frontend component tests. It increases Testing Library's asynchronous timeout to 30 seconds and installs inert shims only where the test environment lacks browser APIs.

The setup provides:

- A no-op `matchMedia` implementation with `matches` set to `false` by default.
- An inert `ResizeObserver` implementation that records no measurements and never fires callbacks.
- A spec-shaped in-memory `localStorage` fallback for Node versions where the global storage object is missing or unusable.
- Navigation mocks registered through the library navigation shim rather than through a direct framework-navigation mock.
- A mocked `window.location` with callable `assign`, `replace`, and `reload` methods.
- Per-test clearing of router mock calls and search parameters.

### Navigation And Search Parameters

`mockReplace` and `mockPush` are Vitest mock functions exposed for URL assertions. `setMockSearchParams` changes the search-parameter object returned by the registered navigation implementation. `mockSearchParams` is a proxy that always reads from the current object, so direct property access remains synchronized after a test changes the parameters.

The registered navigation implementation supplies `useRouter`, `useSearchParams`, `usePathname`, `useParams`, `redirect`, `permanentRedirect`, and `notFound`. Redirect and not-found operations throw descriptive test errors instead of changing the browser location.

```mermaid
sequenceDiagram
    participant Test as "Component Test"
    participant Setup as "Vitest Setup"
    participant Shim as "Navigation Shim"
    participant Component as "Rendered Component"

    Test->>Setup: Set mock search parameters
    Setup->>Shim: Register router and search parameter hooks
    Shim->>Component: Return deterministic navigation state
    Component->>Shim: Call replace or push
    Shim-->>Test: Record mock call for assertion
    Setup->>Setup: Clear calls and URL state before next test
```

### Why The Setup Matters

The setup avoids per-test duplication and keeps components that depend on responsive layout, collapsible measurement, local persistence, or navigation hooks from failing during mount in jsdom. The shims intentionally provide the smallest stable behavior needed by tests. A test that needs a real media-query transition, resize measurement, or browser navigation must override the relevant mock explicitly.

## Runtime And Dependency Boundaries

At runtime, the module's UI is delivered by the OpenFrame OSS Library artifact and composed by the consuming web application. The module does not define a backend API, persistence store, ticket mutation, or authentication flow. It presents already-resolved user and feature data and relies on host applications to supply values and handle any future editing workflow.

The principal runtime boundaries are:

1. The host application supplies identity, provider, and MSP preview data.
2. `UserSummary` resolves image URLs through the shared proxied-image hook.
3. The image shim renders local provider assets and remote avatar or MSP images.
4. `YesNoDisplay` renders normalized feature states with shared icons.
5. Vitest setup replaces browser and navigation dependencies only during tests.

## Maintenance Guidance

When extending the module, preserve the distinction between supported behavior and stubbed API surface. In particular, implementing profile editing should add an actual interaction and define its navigation, loading, failure, and analytics behavior rather than silently changing the meaning of the existing label. Similarly, implementing photo editing should define ownership of upload state and the expected semantics for a `null` callback value.

Changes to `evaluateFeatureValue` should be treated as display-contract changes because values such as `0`, `false`, empty strings, and textual markers are intentionally normalized differently by data type. Changes to the Vitest setup should remain conservative because its global shims affect unrelated component suites.
