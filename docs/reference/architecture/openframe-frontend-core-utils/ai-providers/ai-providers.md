# Ai Providers

The Ai Providers module is a small, server-safe provider registry in the OpenFrame frontend core library. It gives every provider-facing surface one consistent source for display names and monochrome icon identifiers, while allowing host-provided metadata to override the defaults.

The module is implemented in [`ai-providers.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/ai-providers.ts) from the `@flamingo-stack/openframe-frontend-core` artifact. The OpenFrame OSS Frontend consumes that artifact at version `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

## Purpose And Scope

Ai Providers centralizes two pieces of presentation metadata:

- The human-readable provider label, such as `Anthropic` or `Google Gemini`.
- The icon-set identifier for the provider's monochrome mark, such as `anthropic-logo-grey`.

It does not perform model discovery, API calls, credential management, billing, icon rendering, or provider capability negotiation. It only resolves provider identity metadata for consumers such as model pickers and token-rate displays.

## Architecture Overview

The module sits between provider keys supplied by billing or another host and UI surfaces that render provider identity. The icon is represented by a string rather than imported directly, keeping the utility server-safe and preventing individual surfaces from owning provider-specific icon imports.

```mermaid
flowchart LR
    Billing["Billing Or Host Provider Key"] --> Resolver["aiProvider Resolver"]
    Registry["AI_PROVIDERS Registry"] --> Resolver
    Resolver --> Metadata["AiProvider Metadata"]
    Metadata --> LabelSurface["Provider Label Surface"]
    Metadata --> IconLookup["Icon Set Lookup"]
    IconLookup --> IconSurface["Provider Mark Surface"]
```

## Core Components

### AiProvider

`AiProvider` is the shared metadata shape:

```typescript
export interface AiProvider {
  label: string;
  icon: string;
}
```

Its fields are deliberately presentation-oriented:

| Field | Type | Meaning |
| --- | --- | --- |
| `label` | `string` | The name shown to people. |
| `icon` | `string` | The icon set's name for the provider's monochrome mark. |

The interface contains no provider key, model list, credentials, pricing, or runtime client. Consumers that need those concerns should use their relevant domain contracts and use this module only for provider identity presentation.

### AI_PROVIDERS

`AI_PROVIDERS` is the default, read-only registry keyed by the provider key sent by billing:

| Provider Key | Default Label | Default Icon |
| --- | --- | --- |
| `ANTHROPIC` | `Anthropic` | `anthropic-logo-grey` |
| `OPENAI` | `OpenAI` | `openai-logo-grey` |
| `GOOGLE_GEMINI` | `Google Gemini` | `gemini-logo-grey` |

Its declared type is `Readonly<Record<string, AiProvider>>`. The broad string key makes lookup straightforward for host-supplied values, while the read-only contract prevents consumers from mutating the shared defaults.

### aiProvider

`aiProvider` resolves one provider key into an `AiProvider` value:

```typescript
export function aiProvider(
  key: string,
  stated?: { label?: string | null; icon?: string | null } | null,
): AiProvider;
```

The optional `stated` object represents metadata supplied by the host or server. Each field is resolved independently, so a stated label can be combined with a registry icon, or a stated icon can be combined with a registry label.

## Resolution Rules

Resolution follows a field-by-field precedence order:

1. Use a non-empty stated label or icon when the host supplies one.
2. Otherwise use the matching entry in `AI_PROVIDERS`.
3. Otherwise derive a fallback from the provider key.

The fallback derives the label by lowercasing the key, splitting on non-alphanumeric characters, capitalizing each remaining word, and joining the words with spaces. The fallback icon joins the normalized words with hyphens and appends `-logo-grey`.

```mermaid
flowchart TD
    Start["Receive Provider Key And Optional Metadata"] --> Stated["Is Stated Field Non-Empty?"]
    Stated -->|"Yes"| UseStated["Use Stated Field"]
    Stated -->|"No"| Known["Is Provider Key In Registry?"]
    Known -->|"Yes"| UseKnown["Use Registry Field"]
    Known -->|"No"| Normalize["Normalize Key Words"]
    Normalize --> Derived["Create Label Or Icon Fallback"]
    UseStated --> Result["Return AiProvider"]
    UseKnown --> Result
    Derived --> Result
```

### Known Provider Example

```typescript
aiProvider('ANTHROPIC');
// { label: 'Anthropic', icon: 'anthropic-logo-grey' }
```

### Host Override Example

```typescript
aiProvider('OPENAI', {
  label: 'OpenAI Enterprise',
  icon: 'openai-enterprise-logo-grey',
});
// { label: 'OpenAI Enterprise', icon: 'openai-enterprise-logo-grey' }
```

### Unknown Provider Example

```typescript
aiProvider('ACME_LABS');
// { label: 'Acme Labs', icon: 'acme-labs-logo-grey' }
```

This fallback allows a newly introduced provider to receive a useful label immediately. If the icon set contains a mark using the corresponding naming convention, the derived icon identifier can resolve without a change to this registry.

## Provider Metadata Flow

The normal runtime flow begins with a provider key, usually originating in billing or host state. The resolver combines that key with optional stated metadata and returns a stable object for downstream presentation.

```mermaid
sequenceDiagram
    participant Host as Host Or Billing
    participant Resolver as aiProvider
    participant Registry as AI_PROVIDERS
    participant Surface as Provider Surface
    participant Icons as Icon Set
    Host->>Resolver: Provide key and optional label or icon
    Resolver->>Registry: Look up key defaults
    Registry-->>Resolver: Return known metadata or no entry
    Resolver-->>Surface: Return resolved AiProvider
    Surface->>Icons: Resolve icon by returned name
    Icons-->>Surface: Return provider mark
```

## Unknown And Partial Metadata

The resolver is intentionally tolerant of incomplete integration data:

- `stated` may be omitted or `null`.
- `stated.label` and `stated.icon` may independently be `null`.
- A known key can receive one stated field and inherit the other from the registry.
- An unknown key receives a generated label and icon identifier.
- An empty key produces an empty derived label and the icon identifier `-logo-grey`, unless a stated field supplies a value.

The implementation uses truthiness checks for stated fields. Empty strings therefore do not override registry or derived values. This behavior is useful when server payloads contain optional display metadata that has not been populated.

## Integration Guidance

### Import The Shared Utility

Consumers should import the registry, type, or resolver from the frontend core artifact rather than duplicating provider maps in application code.

```typescript
import {
  AI_PROVIDERS,
  aiProvider,
  type AiProvider,
} from '@flamingo-stack/openframe-frontend-core';
```

Use `aiProvider` when the input is a runtime key. Use `AI_PROVIDERS` when a consumer needs to enumerate the built-in provider set. Use `AiProvider` when typing a value passed between presentation layers.

### Render Labels And Icons Separately

The resolver returns an icon name, not an icon component. A UI surface should pass that name to the application's existing icon lookup or rendering mechanism. This keeps the utility usable in server-side contexts and avoids coupling the core library to a particular rendering surface.

```typescript
const provider = aiProvider(providerKey, serverProviderMetadata);

const label = provider.label;
const iconName = provider.icon;
```

Do not import a provider logo directly into a consumer merely to render a known provider. The registry is the ownership point for the provider label and mark name; the icon system remains the ownership point for resolving and drawing the mark.

### Respect Host Metadata

When a host or server supplies a label or icon, pass it to `aiProvider`. Host metadata takes precedence over the local registry by design. This supports branded or tenant-specific provider presentation without requiring every consumer to understand override rules.

## Design Decisions

### One Presentation Source

Provider names and icon identifiers are maintained together so token-rate displays, model pickers, and other surfaces do not drift apart.

### Server-Safe Metadata

The registry stores strings only. It does not import UI components or browser APIs, which allows the resolver to run in server-rendered and non-browser contexts.

### Extensible Unknown-Key Behavior

The fallback convention means the application can display an unfamiliar provider without failing or requiring an immediate registry update. Adding a matching icon to the icon set is sufficient for the derived icon name to become renderable.

### Independent Field Overrides

Labels and icons are resolved independently. This avoids discarding a valid local default when a host supplies only one part of the provider metadata.

## Maintenance And Extension

To add a provider with stable product naming:

1. Add its billing key and default `label` to `AI_PROVIDERS`.
2. Add the icon-set identifier for its monochrome mark.
3. Confirm the icon set contains that identifier.
4. Keep the key aligned with the value sent by billing.
5. Preserve the resolver's fallback behavior for providers not yet added to the registry.

When changing a provider's label or icon, consider the effect on every surface that consumes `aiProvider`, including model pickers and token-rate displays. Prefer host overrides for deployment-specific branding instead of changing shared defaults when the change is not product-wide.

## Testing Considerations

Tests for this module should cover the resolution matrix rather than only the three built-in entries:

| Case | Expected Behavior |
| --- | --- |
| Known key with no stated metadata | Return the registry label and icon. |
| Known key with stated label | Use the stated label and registry icon. |
| Known key with stated icon | Use the registry label and stated icon. |
| Known key with both stated fields | Use both stated fields. |
| Unknown compound key | Generate a title-cased label and hyphenated icon identifier. |
| Null stated metadata | Behave like omitted metadata. |
| Empty stated fields | Fall back to registry or derived values. |
| Empty key | Preserve the implementation's empty-key fallback behavior. |

The source of truth for the implementation is the [`ai-providers.ts` file in OpenFrame OSS Library`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/ai-providers.ts).

## Summary

Ai Providers is the canonical provider identity utility for the frontend core library. `AI_PROVIDERS` supplies known defaults, `AiProvider` defines the transport shape, and `aiProvider` applies host overrides, registry defaults, and deterministic unknown-provider fallbacks. Its string-only design keeps it safe to reuse across server and client presentation paths while leaving actual icon rendering to the consuming icon system.
