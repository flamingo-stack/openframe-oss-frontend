# Chat Proxy Credentials Panel

The Chat Proxy Credentials Panel is a client-side configuration form for debugging and embedding chat-proxy requests. It lets an operator enter a platform API key, choose the user represented by the request, provide optional identity and visitor context, preview the resulting headers, and persist or clear the configuration.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is used by this repository's web application. The source file is [proxy-credentials-panel.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/proxy-credentials-panel.tsx).

## Purpose and Scope

The panel is the shared form for the chat-proxy credential header contract. It supports the debugging surface and embedding examples without requiring each host application to implement its own credential form.

Its responsibilities are:

- Collect a platform API key and act-as email address.
- Collect optional acting-user identity and visitor-context values.
- Validate optional URL and country fields before saving.
- Display a masked representation of the authorization value.
- Persist credentials through the embed proxy authentication storage utilities.
- Expose a clear operation that returns requests to session authentication.
- Present the headers that the next chat or MCP request is expected to carry.

The panel does not send requests itself. Request code elsewhere reads the persisted credentials and applies them to outgoing requests.

## Module Architecture

The module contains one exported component and one exported props interface, plus an internal form component and presentation helpers.

```mermaid
flowchart TD
    Host["Debug or embedding host"] --> Panel["ProxyCredentialsPanel"]
    Panel --> Hydration["Hydration gate"]
    Hydration --> Form["Proxy credentials form"]
    Form --> Storage["Embed proxy auth storage"]
    Form --> Preview["Masked header preview"]
    Storage --> RequestLayer["Chat or MCP request layer"]
    RequestLayer --> Gateway["Chat proxy gateway"]
```

### Component Responsibilities

| Component or helper | Responsibility |
| --- | --- |
| `ProxyCredentialsPanel` | Public client component. Waits for hydration before reading browser storage and remounts the form with stored values. |
| `ProxyCredentialsPanelProps` | Defines the optional `description` content shown below the panel title. |
| `ProxyCredentialsForm` | Owns field state, validation, save and clear actions, status messages, and header preview construction. |
| `OPTIONAL_FIELD_COPY` | Supplies labels, hints, placeholders, input types, and validators for every optional header field. |
| `EMBED_PROXY_OPTIONAL_HEADERS` | Defines the optional field-to-header mapping and grouping consumed by the form. |
| `maskKey` | Preserves the `fpk_<platform>_` prefix and last four characters while hiding the secret portion. |
| `HeaderName` and `Section` | Keep header names and grouped form sections visually consistent. |

## Exported API

### ProxyCredentialsPanelProps

`ProxyCredentialsPanelProps` has one optional property:

| Property | Type | Description |
| --- | --- | --- |
| `description` | `ReactNode` | One line describing where the credentials apply. It is rendered beneath the `Proxy credentials` title. |

### ProxyCredentialsPanel

`ProxyCredentialsPanel` is a client-side React component. It accepts `ProxyCredentialsPanelProps` and renders the complete card-based form.

```typescript
<ProxyCredentialsPanel description="Credentials for the embedded chat preview" />
```

The example shows the component shape only; the host application must provide its normal React and UI runtime.

## Credential and Header Model

The form has two required credential fields and a dynamic set of optional fields.

### Required Headers

| Form field | Header | Behavior |
| --- | --- | --- |
| Platform API key | `Authorization` | Sent as `Bearer <masked-preview-or-secret>` in the preview. A newly entered key replaces the saved key; leaving the field empty retains the saved key. |
| Act as | `X-Chat-Act-As` | Trimmed and lowercased before persistence and preview. The address identifies the user on whose behalf the request runs. |

The key hint distinguishes key authority: a SERVICE key may act as anyone, while a personal key may act only as its owner. The panel does not itself establish or expand those permissions; the gateway enforces them.

### Optional Header Groups

The optional rows are obtained from `EMBED_PROXY_OPTIONAL_HEADERS`, so the form stays aligned with the shared header contract. The current copy defines these fields:

| Group | Field | Display label | Validation or behavior |
| --- | --- | --- | --- |
| Identity | `firstName` | First name | Free text; displayed as the acting user's name. |
| Identity | `lastName` | Last name | Free text; displayed as the acting user's name. |
| Identity | `avatarUrl` | Avatar URL | Must start with `https://`. |
| Visitor context | `originUrl` | Origin URL | Must start with `https://`, or use `http://localhost` with an optional port and path. |
| Visitor context | `ip` | Visitor IP | Free text representing the visitor IP forwarded by a gateway. |
| Visitor context | `country` | Country | Must contain exactly two alphabetic characters, representing an ISO country code. |
| Visitor context | `visitorId` | Visitor ID | Free text representing a stable anonymous visitor identity. |

Visitor context is described as being honored only when the credential is a SERVICE key. The panel collects and displays these values, but authorization and gateway policy remain server-side concerns.

## State and Hydration

The panel deliberately separates server-renderable initial output from browser-only storage access.

1. `useIsHydrated` reports whether the component is running after client hydration.
2. Before hydration, `ProxyCredentialsPanel` passes `saved={null}`.
3. After hydration, it reads the saved `EmbedProxyAuth` value with `getEmbedProxyAuth()`.
4. The `key` changes from `server` to `stored`, causing the internal form to remount with browser-stored values.
5. The API key itself is not copied into the editable `secret` state when a saved value exists. Instead, only a masked tail is shown until the operator pastes a replacement.

This design avoids reading `localStorage` during server rendering or using an effect-driven state write to repair the hydration boundary.

```mermaid
sequenceDiagram
    participant Host as Host application
    participant Panel as ProxyCredentialsPanel
    participant Hydration as Hydration hook
    participant Storage as Browser storage
    participant Form as ProxyCredentialsForm

    Host->>Panel: Render with optional description
    Panel->>Hydration: Check hydration state
    Hydration-->>Panel: Not hydrated
    Panel->>Form: Mount with no saved credentials
    Hydration-->>Panel: Hydrated
    Panel->>Storage: Read saved proxy credentials
    Storage-->>Panel: Saved credentials or empty result
    Panel->>Form: Remount with saved email and optional values
```

## Form Behavior

### Editing

- The API key uses a password input, disables autocomplete, and disables spell checking.
- The act-as value uses an email input with autocomplete and spell checking disabled.
- Optional fields use URL, email, or text input types according to their field copy.
- Optional values are stored in a partial map keyed by `EmbedProxyOptionalField`.
- Empty optional values are omitted from both validation errors and the preview.

### Validation

Validation runs with `useMemo` whenever optional values change. For each configured optional header, the form trims the value and invokes its field-specific validator when the value is non-empty.

The form currently reports these errors:

- `Avatar URL must start with https://`.
- `Origin URL must start with https:// (or http://localhost)`.
- `Country must be a two-letter ISO code`.

Any validation error disables Save and is also passed to the relevant `Field` as its error message. Required credential presence is checked separately when Save is invoked.

### Save

Save is enabled only when:

- The act-as email is non-empty.
- A newly entered API key is present, or a saved key already exists.
- No optional field has a validation error.

When Save runs, the form:

1. Uses the trimmed newly entered key, or falls back to the saved key from `getEmbedProxyAuth()`.
2. Trims and lowercases the act-as email.
3. Rejects the operation if the key, email, or validation state is invalid.
4. Calls `setEmbedProxyAuth` with the email, key, and optional values.
5. Updates the active email and masked key tail.
6. Clears the editable secret field so the secret is not left visible in the form state.
7. Shows a status message stating that requests now act as the selected email.

```mermaid
flowchart TD
    Edit["Operator edits fields"] --> Validate["Compute optional-field errors"]
    Validate --> Ready{"Credentials valid?"}
    Ready -->|"No"| Disabled["Keep Save disabled or show error"]
    Ready -->|"Yes"| Save["Normalize email and choose key"]
    Save --> Persist["setEmbedProxyAuth"]
    Persist --> Mask["Store only masked key display state"]
    Mask --> Active["Mark act-as email active"]
```

### Clear

Clear calls `clearEmbedProxyAuth()` and resets all local form state:

- Active email becomes empty.
- Saved key display is removed.
- Editable secret is cleared.
- Act-as email is cleared.
- Optional values are cleared.
- The status changes to `Cleared. Requests use the session again.`

The Clear button is disabled when there is no active email, entered secret, or entered email. Optional values alone do not enable Clear in the current implementation.

## Header Preview

The `preview` list is derived during render from the current form values. It is intended to show what the next request will carry, while avoiding disclosure of the API key secret.

The construction order is:

1. `Authorization`, if a newly typed or previously saved key exists.
2. `X-Chat-Act-As`, if the email field is non-empty, normalized to lowercase.
3. Each configured optional header with a non-empty trimmed value.

When no proxy credentials are available, the panel displays `No proxy headers: requests use the session.` The preview reflects unsaved edits, so it is useful for checking header names and values before saving.

```mermaid
flowchart LR
    Required["Required fields"] --> Preview["Header preview"]
    Optional["Non-empty optional fields"] --> Preview
    Preview --> Masked["Masked authorization value"]
    Preview --> Outgoing["Outgoing request configuration"]
```

The preview is not a network trace and does not prove that a request was accepted. It describes the client-side credential configuration that request code can apply.

## Persistence and Request Integration

The panel delegates persistence and request attachment to the shared embed proxy authentication utilities:

- `getEmbedProxyAuth()` reads the saved browser-side credential record.
- `setEmbedProxyAuth(...)` saves the normalized email, API key, and optional values.
- `clearEmbedProxyAuth()` removes the saved record.
- `applyProxyAuth(...)` is the corresponding request-side operation that attaches the saved values to an outgoing request.

This separation keeps the visual form independent from chat transport details. A host can render the panel in a debug or embedding surface while the chat and MCP clients remain responsible for making requests.

```mermaid
flowchart TD
    Panel["Chat Proxy Credentials Panel"] --> Set["setEmbedProxyAuth"]
    Set --> Local["Browser localStorage"]
    Local --> Get["getEmbedProxyAuth"]
    Get --> Apply["applyProxyAuth"]
    Apply --> Chat["Chat request"]
    Apply --> MCP["MCP request"]
    Chat --> Proxy["Chat proxy"]
    MCP --> Proxy
```

The shared library source for the panel and its storage contract is maintained in the [OpenFrame frontend core source](https://github.com/flamingo-stack/openframe-oss-lib/tree/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src).

## Security and Privacy Considerations

- The API key input is a password field and saved keys are represented by a prefix and final four characters rather than the secret itself.
- The editable secret is cleared after a successful save.
- The preview never displays the complete API key.
- Credentials are persisted in browser storage, so the host should treat the browser profile as sensitive and avoid using the panel on shared or untrusted machines.
- The panel does not encrypt or rotate credentials; those guarantees must come from the surrounding application and platform key-management process.
- A SERVICE key has broader act-as authority than a personal key. Operators should use the least-privileged key appropriate for the debugging task.
- Visitor context may include IP address, origin, and stable visitor identifiers. Hosts should collect and persist those values only when their privacy and retention requirements permit it.
- URL validation restricts avatar URLs to HTTPS and allows localhost HTTP only for local development. It does not replace server-side URL safety checks.
- Lowercasing the act-as email provides a stable representation, but authorization must still be checked by the gateway.

## Rendering and Styling Dependencies

The panel uses shared UI primitives from OpenFrame frontend core:

- `Card` and `CardContent` provide the enclosing surface.
- `Field` supplies labels, hints, required markers, and validation presentation.
- `Input` renders credential and optional-value controls.
- `Button` provides Save and Clear actions.
- `StatusBadge` displays the active act-as identity.

The component also uses the shared `useIsHydrated` hook and embed proxy authentication storage module. These dependencies are imported from the same `@flamingo-stack/openframe-frontend-core` artifact consumed by this application.

## Operational Scenarios

### Configure a New Proxy Identity

1. Open the host surface containing the panel.
2. Paste a platform API key.
3. Enter the email to act as.
4. Add optional identity or visitor values when needed.
5. Resolve any highlighted validation errors.
6. Confirm the masked authorization and act-as values in Headers sent.
7. Select Save.

### Replace a Saved API Key

1. Focus Platform API key.
2. Paste the replacement key.
3. Confirm that the preview changes to the new masked key.
4. Select Save.

Leaving the field empty preserves the currently saved key, which supports changing the act-as email or optional context without re-entering the secret.

### Return to Session Authentication

Select Clear. The saved proxy credentials and local form values are removed, and subsequent request code can fall back to the normal session authentication path.

## Failure Modes and Diagnostics

| Symptom | Likely cause | Diagnostic action |
| --- | --- | --- |
| Save is disabled | Missing email, missing new or saved key, or optional validation error | Check required fields and highlighted optional fields. |
| Complete key is not visible after hydration | Intentional masking behavior | Paste the key again only when replacing it. |
| Visitor context has no effect | Gateway policy may honor it only for SERVICE keys | Verify key type and server-side gateway policy. |
| Requests still use the session | No saved proxy record, or Clear was selected | Check the Headers sent section and save again if needed. |
| Origin URL is rejected | URL is not HTTPS and is not a localhost development URL | Use an HTTPS origin or an allowed localhost URL. |
| Country is rejected | Value is not exactly two alphabetic characters | Enter an ISO-style two-letter code such as `US`. |

## Maintenance Guidance

When adding an optional proxy header, update the shared `EMBED_PROXY_OPTIONAL_HEADERS` definition and add a corresponding entry to `OPTIONAL_FIELD_COPY`. The `Record<EmbedProxyOptionalField, OptionalFieldCopy>` declaration intentionally makes missing field copy a compile-time error.

When changing the header contract, review all of the following together:

- Field grouping and display copy.
- Input type and validation rules.
- Preview ordering and masking behavior.
- Storage serialization and request application.
- SERVICE-key and personal-key authorization semantics.
- Tests for hydration, persistence, clearing, validation, and secret redaction.

The panel is a consumer of the shared library contract. Changes to gateway behavior should not be inferred from this component alone; verify the server-side contract and the request application utility before changing operator-facing copy.

## Source and Version Context

This module is provided by the `@flamingo-stack/openframe-frontend-core` package consumed from the OpenFrame OSS Library. The repository ecosystem records the dependency at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.
