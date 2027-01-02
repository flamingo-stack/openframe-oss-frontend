# Branding Types

The Branding Types module defines the tenant-wide branding contract used by the OpenFrame console and the Fae desktop experience. It describes the product name, three platform-specific icons, branding revisions, upload constraints, default presentation values, and the preview shape used while edits are still unsaved.

The module is a type-and-constant boundary rather than a data-fetching layer. It does not upload files, call GraphQL, mutate state, or render UI. Consumers use its contracts to keep branding forms, REST upload controls, device-side branding, and previews aligned.

Source: [`apps/web/src/app/(app)/settings/branding/types/branding.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/(app)/settings/branding/types/branding.ts)

## Purpose and Scope

Branding Types centralizes the values that define how a tenant customizes the Fae desktop app:

- The tenant product name, represented by `Branding.productName`.
- The three supported desktop icon slots, represented by `Branding.icons`.
- The revision token that lets Fae detect stale branding data.
- Upload and validation metadata for each icon slot.
- OpenFrame defaults used when a tenant has not configured a field.
- A derived preview model that overlays unsaved edits on the saved or default brand.

The brand color is intentionally outside the `Branding` record. The source comments identify it as the tenant's default Accent Color, represented by the `ClientView` contract elsewhere in the application. Branding Types supplies the default color used when no tenant-specific value is available, but it does not own the persisted accent-color record.

## Architecture Overview

The module sits between branding settings UI, branding APIs, and Fae's device-side configuration. The arrows below describe contract ownership and data movement, not calls implemented by this file.

```mermaid
flowchart LR
    SettingsUI["Branding Settings UI"] -->|"uses constraints and labels"| BrandingTypes["Branding Types"]
    BrandingTypes -->|"describes saved record"| BrandingRecord["Branding Record"]
    BrandingRecord -->|"persisted through chat GraphQL"| Agent["AI Agent Branding Record"]
    BrandingTypes -->|"describes icon uploads"| IconRoutes["Brand Icon REST Routes"]
    Agent -->|"revision and assets"| Fae["Fae Desktop App"]
    BrandingTypes -->|"preview defaults and edits"| Preview["Brand Preview"]
    Preview --> SettingsUI
```

## Core Data Contracts

### `BrandImage`

`BrandImage` represents a successfully stored icon asset:

```typescript
interface BrandImage {
  imageUrl: string;
  hash: string | null;
}
```

- `imageUrl` is the URL that a consumer can use to retrieve or display the stored image.
- `hash` is an optional content or asset identity value. The type allows `null`, so consumers must not assume that every stored image has a hash.

A missing icon is represented by `null` in the `Branding.icons` record. This is distinct from an image object whose `hash` is `null`.

### `BrandIconKey`

`BrandIconKey` is derived from the `BRAND_ICON_KEYS` tuple and restricts icon records to exactly these keys:

| Key | Intended Surface |
| --- | --- |
| `appIcon` | Main application icon |
| `trayIconWindows` | Windows system tray |
| `menuBarIconMacos` | macOS menu bar |

Because the type is derived from the tuple, adding or removing a supported slot requires changing the tuple and then updating every record keyed by `BrandIconKey`.

### `Branding`

`Branding` is the saved tenant-wide branding record:

```typescript
interface Branding {
  productName: string | null;
  icons: Record<BrandIconKey, BrandImage | null>;
  revision: string;
}
```

#### `productName`

The tenant's custom product name. `null` means the tenant has not configured a name and consumers should fall back to `OPENFRAME_PRODUCT_NAME`.

#### `icons`

A complete record containing one entry for every `BrandIconKey`. Each entry is either a `BrandImage` or `null`. Consumers should prefer the keyed record over optional property access because the contract is intended to be exhaustive.

#### `revision`

A save-version identifier. The source contract states that it changes on every save and that Fae compares it to determine whether its local copy is old. A consumer should treat it as opaque: the type guarantees a string, not a timestamp, UUID format, or ordering scheme.

### `BrandIconSpec`

`BrandIconSpec` describes the settings and validation metadata for an icon slot:

```typescript
interface BrandIconSpec {
  label: string;
  endpoint: string;
  minSize: number;
  rules: string;
}
```

This interface is internal to the module. Consumers normally access the populated `BRAND_ICONS` record rather than constructing specifications directly.

- `label` is the human-readable field label.
- `endpoint` is the REST route used for upload and deletion.
- `minSize` is the minimum pixel length of the icon's smallest side.
- `rules` is display-ready guidance assembled from shared constraints and an icon-specific note.

### `BrandPreview`

`BrandPreview` is the presentation model for the branding editor:

```typescript
interface BrandPreview {
  productName: string;
  color: string;
  icons: Record<BrandIconKey, string | undefined>;
}
```

Its fields differ deliberately from the saved `Branding` shape:

- `productName` is always a string, because the preview resolves `null` to a display fallback.
- `color` is always a string, resolved from the tenant accent color or `OPENFRAME_BRAND_COLOR`.
- `icons` contain display URLs rather than `BrandImage` objects. `undefined` means that the preview should show OpenFrame's own icon.

This shape is suitable for rendering and should not be treated as the persistence payload.

## Supported Icon Configuration

`BRAND_ICONS` is the canonical metadata map for the three supported icon slots.

| Key | Label | Endpoint | Minimum Size | Icon-Specific Guidance |
| --- | --- | --- | ---: | --- |
| `appIcon` | App Icon | `/api/branding/app-icon` | 1024 px | Fill the whole square because macOS adds its own margin. |
| `trayIconWindows` | Tray Icon · Windows | `/api/branding/tray-icon-windows` | 32 px | The icon is shown in full color at a small size. |
| `menuBarIconMacos` | Menu Bar Icon · macOS | `/api/branding/menu-bar-icon-macos` | 36 px | Use a transparent background with details cut out because macOS draws only the shape in its own color. |

Every specification also includes common guidance generated by `brandIcon`:

```text
PNG, square, <minimum size> × <minimum size> px or larger, up to 5 MB. <icon-specific note>
```

The endpoint semantics are documented in the source comments: upload uses `POST` with a multipart `file`, and clearing an icon uses `DELETE` on the corresponding endpoint. Branding Types only describes those routes; it does not execute either operation.

## Validation Constants

### File Size

The module defines the file-size limit in two forms:

- `MAX_ICON_MB` is `5`.
- `MAX_ICON_BYTES` is calculated as `MAX_ICON_MB * 1024 * 1024`, producing the byte limit used by client-side checks.

The calculation uses binary megabytes rather than a decimal million-byte unit. Consumers validating a file locally should use `MAX_ICON_BYTES` to avoid unit mismatches.

### Image Dimensions

`MAX_ICON_SIZE` is `4096`, representing the largest side Fae decodes. The source comments state that larger PNGs are dropped on the device and that the API also refuses them. The console is expected to communicate this constraint before upload.

The effective image constraint therefore has both a lower and upper bound:

```mermaid
flowchart TD
    File["Candidate PNG"] --> TypeCheck{{"PNG and square?"}}
    TypeCheck -->|"No"| Reject["Reject in the editor"]
    TypeCheck -->|"Yes"| SizeCheck{{"Meets slot minimum and is no larger than 4096 px?"}}
    SizeCheck -->|"No"| Reject
    SizeCheck -->|"Yes"| ByteCheck{{"At most 5 MiB?"}}
    ByteCheck -->|"No"| Reject
    ByteCheck -->|"Yes"| Upload["Upload multipart file"]
```

The exact lower bound depends on the selected icon slot. `MAX_ICON_SIZE` is shared by all slots, while `minSize` comes from the selected `BrandIconSpec`.

## Default Branding Values

The module provides the values used when a tenant has not configured branding:

| Constant | Value | Meaning |
| --- | --- | --- |
| `OPENFRAME_PRODUCT_NAME` | `OpenFrame` | Product name fallback. |
| `OPENFRAME_BRAND_COLOR` | `#F357BB` | Brand-color fallback for preview or presentation. |
| `FAE_ASSISTANT_NAME` | `Fae` | Assistant-name fallback until the tenant names it. |

Empty branding fields represent OpenFrame's own identity. A consumer should apply these defaults at the presentation boundary rather than mutating a saved `Branding` record to contain them.

The source comments also note that a color saved before AI settings exist can create the AI settings record, which requires a name. `FAE_ASSISTANT_NAME` preserves the existing assistant identity in that case.

## Data and Interaction Flows

### Loading Saved Branding

```mermaid
sequenceDiagram
    participant UI as Branding Settings UI
    participant API as Chat GraphQL API
    participant Record as Branding Record
    participant Preview as Preview Model

    UI->>API: Request tenant branding
    API-->>UI: Branding with productName, icons, and revision
    UI->>Record: Resolve null fields with OpenFrame defaults
    Record-->>Preview: Build BrandPreview
    Preview-->>UI: Render effective name, color, and icon URLs
```

The module provides the shapes used at each boundary. It does not specify the GraphQL query, response envelope, caching policy, or network error handling.

### Uploading or Clearing an Icon

```mermaid
sequenceDiagram
    participant UI as Branding Settings UI
    participant Spec as BRAND_ICONS
    participant API as Icon REST API
    participant Brand as Saved Branding
    participant Fae as Fae Desktop App

    UI->>Spec: Select icon slot and read endpoint
    UI->>UI: Validate PNG, dimensions, and file size
    UI->>API: POST multipart file
    API-->>UI: Updated icon asset
    UI->>Brand: Save branding record
    Brand-->>Fae: New revision
    Fae->>Fae: Compare revision and refresh stale copy
```

For clearing, the editor uses `DELETE` on the selected specification's endpoint instead of sending an empty image object. The resulting saved record should represent the slot as `null`.

### Building an Unsaved Preview

A preview overlays draft values on top of saved branding and defaults:

```mermaid
flowchart LR
    Saved["Saved Branding"] --> Merge["Overlay Draft Edits"]
    Defaults["OpenFrame Defaults"] --> Merge
    Accent["Tenant Accent Color"] --> Merge
    Merge --> Preview["BrandPreview"]
    Preview --> Surface["Branding Preview Surface"]
```

The contract's `undefined` icon value is important here: it communicates that no tenant icon should be used and that the OpenFrame icon should remain visible. It is not equivalent to a saved `null` image in a persistence payload, although both can lead to the same visual fallback.

## Consumer Guidance

### Selecting an Icon Slot

Use `BRAND_ICON_KEYS` when iterating over slots and `BRAND_ICONS[key]` to obtain the corresponding label, endpoint, minimum size, and rules. This keeps iteration order and metadata lookup consistent.

```typescript
for (const key of BRAND_ICON_KEYS) {
  const spec = BRAND_ICONS[key];
  console.log(spec.label, spec.endpoint, spec.rules);
}
```

### Resolving a Product Name

Resolve the nullable saved value when creating a display model:

```typescript
const productName = branding.productName ?? OPENFRAME_PRODUCT_NAME;
```

Do not use the fallback as a write value unless the product explicitly intends to persist OpenFrame's default as a tenant choice.

### Resolving Icon URLs

A saved icon has an `imageUrl`; an unset slot does not. A preview can therefore be built with an optional URL:

```typescript
const previewIcon = branding.icons.appIcon?.imageUrl;
```

When the result is `undefined`, render the OpenFrame asset. Keep this distinction separate from upload state so a pending upload or failed upload is not silently represented as a cleared icon.

### Handling Revisions

Treat `revision` as an opaque freshness token. After a successful save, retain the returned value and use it for stale-copy detection. Do not derive ordering or compare it lexically unless the API contract explicitly adds that guarantee.

## Invariants and Edge Cases

- `Branding.icons` should contain all three keys. A partial object violates the intended exhaustive record contract even if a runtime source omits a property.
- `productName` can be `null`, while `BrandPreview.productName` cannot. Resolve the fallback before constructing a preview.
- `BrandImage.hash` can be `null`; it is not a substitute for `BrandImage` itself.
- Preview icon values can be `undefined` to indicate the OpenFrame fallback. Do not serialize `BrandPreview` as a branding write payload.
- Icon files must be PNG, square, within the selected slot's minimum dimensions, no larger than 4096 pixels on a side, and no larger than 5 MiB.
- The macOS menu bar icon has special visual requirements: transparency and cut-out detail matter because macOS applies the displayed color.
- The app icon has a substantially larger minimum size than the Windows tray and macOS menu bar icons.
- Clearing an icon is a route operation, not a `BrandImage` with an empty URL.
- `OPENFRAME_BRAND_COLOR` is a fallback constant, not the persisted tenant accent-color contract.
- The module's comments identify external runtime validators and consumers, but the TypeScript module does not import or invoke them. Runtime validation must therefore remain consistent with the documented constants and API behavior.

## Responsibility Boundaries

Branding Types owns:

- Compile-time shapes for saved branding and previews.
- The supported icon-key list.
- Icon route metadata and user-facing validation rules.
- Shared file and dimension limits.
- Default product, color, and assistant-name values.

Branding Types does not own:

- GraphQL queries or mutations.
- REST request execution.
- File decoding or pixel inspection.
- Draft state management.
- Tenant accent-color persistence.
- Fae synchronization or local caching.
- UI rendering and upload progress.

Keeping these responsibilities separate allows settings components and device integrations to share one contract without coupling the type module to a particular transport or state-management implementation.

## Maintenance Considerations

When adding a new icon surface, update `BRAND_ICON_KEYS`, `BrandIconKey`, `BRAND_ICONS`, and every consumer that assumes the current three-slot set. Define the endpoint, minimum size, and platform-specific note together so generated `rules` remain complete.

When changing upload limits, update the exported constants and the icon-rule generation in the same change. The API validator, Fae decoder, and console validation should continue to agree with these values; otherwise the UI may accept files that the service or device rejects.

When changing defaults, review both saved-brand resolution and preview construction. Defaults should remain presentation fallbacks unless the persistence contract explicitly changes.
