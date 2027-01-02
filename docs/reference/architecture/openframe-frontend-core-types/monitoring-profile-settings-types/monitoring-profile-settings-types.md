# Monitoring Profile Settings Types

The Monitoring Profile Settings Types module defines the XML parsing contract used to inspect Windows monitoring configuration profiles. It validates a profile document, extracts settings from supported SyncML operations, and derives a short setting name from each setting's `LocURI`.

The module is intentionally small and function-oriented. It does not persist settings, contact an API, or decide whether a setting is supported. The API remains responsible for determining which settings exist; this module only determines whether the XML is well formed and exposes settings that are structurally readable.

## Module Overview

The module is implemented in [`profile-settings.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/monitoring/profiles/profile-settings.ts) and exports one interface and three functions:

| Export | Role |
| --- | --- |
| `ProfileSetting` | Represents one extracted setting as a `LocURI` and its raw value. |
| `isWellFormedProfileXml` | Reports whether a payload can be parsed as a well-formed XML profile. |
| `readProfileSettings` | Extracts readable settings from `Add` and `Replace` SyncML commands. |
| `settingName` | Returns the final path segment of a setting `LocURI`. |

The module imports `stripXmlDeclaration` from the adjacent `profile-contract` module. That helper is applied before the payload is wrapped in the synthetic `profile` root used for parsing.

## Architectural Role

Monitoring profile content is represented as a sequence of SyncML commands rather than as a standalone XML document with one guaranteed root element. The module normalizes that fragment into a temporary root, validates the resulting XML with the browser's `DOMParser`, and then traverses only the command and item shapes needed by the monitoring profile UI.

```mermaid
flowchart TD
    Payload["XML Profile Payload"] --> Strip["Strip XML Declaration"]
    Strip --> Wrap["Wrap Fragment in profile Root"]
    Wrap --> Parse["Browser DOMParser"]
    Parse --> Valid{{"Well Formed?"}}
    Valid -->|"No"| Invalid["Invalid Profile or Empty Settings"]
    Valid -->|"Yes"| Commands["Inspect Child Commands"]
    Commands --> Operations["Keep Add and Replace"]
    Operations --> Items["Keep Item Elements"]
    Items --> Target["Read Target LocURI"]
    Items --> Data["Read Data Text"]
    Target --> Result["ProfileSetting Records"]
    Data --> Result
```

## Data Contract

### ProfileSetting

`ProfileSetting` is the normalized output record:

```typescript
interface ProfileSetting {
  locUri: string;
  value: string;
}
```

- `locUri` is the trimmed text content of an item's `Target/LocURI` element.
- `value` is the text content of the item's `Data` element. The value is preserved as text and is not converted to a number, boolean, or nested XML value.
- A record is emitted only when both a non-empty `LocURI` and a non-null `Data` text value are available.

The contract deliberately permits an empty string as `value`, because `Data` text is tested for `null` rather than truthiness. An empty `Data` element therefore remains distinguishable from a missing `Data` element.

## XML Parsing Model

### Synthetic Root

`parseProfile` removes the XML declaration and parses the remaining fragment inside a generated `profile` element:

```text
<profile> ...payload fragment... </profile>
```

This allows a profile containing multiple top-level SyncML commands to be treated as one document. The generated root is an implementation detail and is not returned to callers.

### Well-Formedness Checks

Parsing is considered unsuccessful when any of the following conditions is true:

1. The parsed document has a doctype.
2. The document element is not the generated `profile` element.
3. The parser reports a `parsererror` element.

The parser-error check accounts for browser differences. Firefox can return an error document, while Chromium and WebKit can insert an XHTML `parsererror` element into the partially parsed document. The implementation checks by element name across namespaces so both behaviors result in rejection.

### Browser Dependency

The parser uses the browser-provided `DOMParser` with the `application/xml` MIME type. The module therefore assumes a DOM environment. It does not provide a server-side parser fallback or perform schema validation beyond the well-formedness checks described above.

## Exported Functions

### `isWellFormedProfileXml`

```typescript
export function isWellFormedProfileXml(payload: string): boolean
```

This function delegates to the internal parser and returns `true` only when parsing produces a valid synthetic profile root. It does not require the profile to contain any supported commands, items, targets, or values. Consequently, valid XML with no extractable settings can still return `true`.

Typical uses include form validation and deciding whether an XML profile can be submitted for API processing.

### `readProfileSettings`

```typescript
export function readProfileSettings(payload: string): ProfileSetting[]
```

The extraction algorithm is:

1. Parse the payload with the same validation path used by `isWellFormedProfileXml`.
2. Return an empty array if parsing fails.
3. Inspect each direct child of the synthetic `profile` root.
4. Ignore commands other than `Add` and `Replace`.
5. Inspect each direct `Item` child of a supported command.
6. Read `Target/LocURI` and `Data` from the item.
7. Trim `LocURI` and preserve `Data` text as-is.
8. Emit a `ProfileSetting` only when the URI is non-empty and the data value is not null.

```mermaid
flowchart LR
    Start["Profile Payload"] --> Parsed["parseProfile"]
    Parsed -->|"null"| Empty["Return []"]
    Parsed -->|"profile root"| Operation["For Each Direct Child"]
    Operation --> Supported{{"Add or Replace?"}}
    Supported -->|"No"| NextOperation["Skip Command"]
    Supported -->|"Yes"| Item["For Each Direct Item"]
    Item --> Fields["Read Target/LocURI and Data"]
    Fields --> Complete{{"URI Non Empty and Data Present?"}}
    Complete -->|"No"| NextItem["Skip Item"]
    Complete -->|"Yes"| Setting["Append ProfileSetting"]
    NextOperation --> Finish["Return Settings"]
    NextItem --> Finish
    Setting --> Finish
```

Only direct element children are considered. Nested commands or items outside the expected command structure are not searched recursively. This keeps extraction aligned with the profile's expected SyncML command shape and prevents unrelated XML content from becoming a setting.

### `settingName`

```typescript
export function settingName(locUri: string): string
```

The function splits a `LocURI` on `/` and returns its final segment. For example:

```typescript
settingName('Vendor/MSFT/Policy/Experience/AllowWindowsSpotlight');
// 'AllowWindowsSpotlight'
```

If the URI ends in a slash, the final segment is empty and the original URI is returned. The same fallback applies to an empty URI. This function is a display-oriented name helper; it does not normalize URI separators, decode escaping, or validate the URI structure.

## Component Interaction

The internal helpers have clear, separate responsibilities:

```mermaid
classDiagram
    class ProfileSetting {
        +string locUri
        +string value
    }
    class ProfileSettingsModule {
        +isWellFormedProfileXml(payload) boolean
        +readProfileSettings(payload) ProfileSetting[]
        +settingName(locUri) string
        -child(element, name) Element
        -parseProfile(payload) Element|null
    }
    class ProfileContract {
        +stripXmlDeclaration(payload) string
    }
    ProfileSettingsModule ..> ProfileContract : uses
    ProfileSettingsModule ..> ProfileSetting : produces
```

- `stripXmlDeclaration` prepares the payload for fragment parsing.
- `parseProfile` is the single validation and parsing boundary.
- `child` performs a direct-child lookup by exact tag name.
- `readProfileSettings` performs structural extraction.
- `settingName` provides a presentation-friendly label independently of parsing.

## Supported and Ignored XML Shapes

The following conceptual shape produces a setting:

```xml
<Add>
  <Item>
    <Target>
      <LocURI>Vendor/MSFT/Policy/Experience/AllowWindowsSpotlight</LocURI>
    </Target>
    <Data>0</Data>
  </Item>
</Add>
```

A `Replace` command follows the same extraction rules. The following content is ignored by design:

- Commands other than `Add` and `Replace`.
- Direct children other than `Item` within a supported command.
- Items without a direct `Target` element.
- Targets without a direct `LocURI` element.
- Items whose trimmed `LocURI` is empty.
- Items without a direct `Data` element.
- Content that cannot be parsed as well-formed XML.

Element names are matched exactly, including capitalization. The implementation does not use namespace-aware selectors, so callers should provide the command and element names expected by the profile contract.

## Failure and Edge-Case Behavior

| Input condition | `isWellFormedProfileXml` | `readProfileSettings` |
| --- | --- | --- |
| Malformed XML | `false` | `[]` |
| XML containing a doctype | `false` | `[]` |
| Valid XML fragment with no settings | `true` | `[]` |
| Unsupported command only | `true` | `[]` |
| Missing `LocURI` or `Data` | `true` | Omits the incomplete item |
| Whitespace around `LocURI` | `true` | Trims the URI before emitting it |
| Empty `Data` element | `true` | Emits a setting with `value: ''` |
| Multiple supported commands or items | `true` | Emits settings in document order |

The two public functions intentionally distinguish document validity from setting availability. A valid profile can have no readable settings, and an invalid profile never produces partial results.

## Data Flow Through Monitoring Profile Handling

```mermaid
sequenceDiagram
    participant Form as Profile Form
    participant Types as Monitoring Profile Settings Types
    participant Parser as Browser XML Parser
    participant API as Profile API
    Form->>Types: Validate XML payload
    Types->>Parser: Parse synthetic profile document
    Parser-->>Types: Parsed document or parser error
    Types-->>Form: Validity result
    Form->>Types: Read settings for display or comparison
    Types->>Parser: Parse payload again
    Parser-->>Types: Parsed profile
    Types-->>Form: Ordered ProfileSetting records
    Form->>API: Submit XML profile
    API-->>Form: Determine available settings
```

The final API step is intentionally outside this module. The module's source comment states that the API decides whether settings exist; the client-side extraction is limited to reading structurally present values from the XML held by the form.

## Maintenance Guidance

When changing this module:

- Preserve the shared parsing path so validation and extraction cannot disagree about well-formedness.
- Keep `LocURI` trimming behavior stable because it affects both emitted records and derived names.
- Treat empty `Data` text as a present value unless the profile contract explicitly changes.
- Add support for a new command type only when the profile contract requires it; currently only `Add` and `Replace` are supported.
- Keep browser parser compatibility checks when modifying XML error handling.
- Avoid turning extraction into recursive traversal without documenting the resulting change in profile semantics.

The indexed code graph identifies `ProfileSetting` as a private interface in the frontend repository. The available snapshot reports no indexed callers or tests for that interface, and its repository coverage is partial; those results should not be interpreted as proof that the module has no runtime consumers.
