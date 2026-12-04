# Utils Ai Providers

The Utils Ai Providers module is the shared provider identity registry for AI-related surfaces in OpenFrame. It gives the application one server-safe source of truth for provider labels and monochrome icon names, while allowing a host application or server response to override either value when a record supplies it.

The module is implemented in the OpenFrame Frontend Core library and consumed by this repository through the pinned `@flamingo-stack/openframe-frontend-core` artifact. Its core API consists of the `AiProvider` interface, the `AI_PROVIDERS` registry, and the `aiProvider` resolver.

## Purpose and Scope

Utils Ai Providers solves three related problems:

- It standardizes the human-readable names shown for supported AI providers.
- It standardizes the icon-set names used to render provider marks.
- It provides a forward-compatible fallback for provider keys that were not present when the library was built.

The registry is intentionally server-safe. It stores names and icon identifiers rather than importing React components or image assets. A consuming surface can resolve the returned icon name through its own icon-set lookup, such as `findIcon`, without coupling the provider utility to a particular rendering framework.

## Architecture Overview

The module is a small, pure utility layer. A provider key enters the resolver together with optional server-stated metadata. The resolver applies override, known-registry, and derived-fallback rules, then returns a normalized `AiProvider` value.

```mermaid
flowchart TD
    Caller["Model picker or token-rate surface"] --> Resolver["aiProvider"]
    Resolver --> Stated["Server-stated label or icon"]
    Resolver --> Registry["AI_PROVIDERS"]
    Resolver --> Derived["Key-derived fallback"]
    Resolver --> Result["AiProvider result"]
    Result --> Label["Provider label"]
    Result --> Icon["Icon-set name"]
    Icon --> IconSet["Host icon-set lookup"]
```

## Core Components

### AiProvider

`AiProvider` is the public result shape used throughout provider-aware UI code:

- `label: string` is the name displayed to people.
- `icon: string` is the monochrome mark name expected by the icon set.

The interface deliberately contains presentation identifiers rather than rendering logic. This keeps the utility usable in browser and server contexts and allows each host surface to decide how to render the mark.

### AI_PROVIDERS

`AI_PROVIDERS` is a readonly record keyed by the provider key sent by billing or another backend service. The current built-in entries are:

| Provider key | Display label | Icon-set name |
| --- | --- | --- |
| `ANTHROPIC` | Anthropic | `anthropic-logo-grey` |
| `OPENAI` | OpenAI | `openai-logo-grey` |
| `GOOGLE_GEMINI` | Google Gemini | `gemini-logo-grey` |

The registry is the ownership boundary for the known provider label and mark pairing. Surfaces such as model pickers and token-rate displays should resolve provider identity through this utility rather than maintaining separate provider maps.

### aiProvider

`aiProvider(key, stated?)` resolves one provider identity. The optional `stated` value may contain a nullable `label` and `icon`, representing metadata supplied by a host or server record.

Its behavior is field-specific:

1. A truthy stated value wins.
2. If no stated value exists, a known entry in `AI_PROVIDERS` is used.
3. If the key is unknown, the label is derived from the key and the icon follows the icon-set naming convention.

Because the precedence is evaluated independently for `label` and `icon`, a host may override only one field while retaining the registry or fallback value for the other.

## Resolution Rules

The resolver first tokenizes the key with the `words` helper. It lowercases the key, splits it on non-alphanumeric characters, and removes empty segments. For example, `GOOGLE_GEMINI` becomes the words `google` and `gemini`.

The derived values are then constructed as follows:

- **Derived label:** each word is title-cased and joined with spaces.
- **Derived icon:** the normalized words are joined with hyphens and suffixed with `-logo-grey`.
- **Empty-key label fallback:** if no words are available, the original key is returned as the label.

```mermaid
flowchart TD
    Input["Provider key and optional stated metadata"] --> Split["Lowercase and split key"]
    Split --> Known{"Known registry entry?"}
    Known -->|"Yes"| KnownValues["Use registry label and icon"]
    Known -->|"No"| Fallback["Build label and icon from key"]
    Input --> Override["Check stated label and icon"]
    KnownValues --> Merge["Resolve each field independently"]
    Fallback --> Merge
    Override --> Merge
    Merge --> Output["Return AiProvider"]
```

### Precedence Matrix

| Field | First choice | Second choice | Final fallback |
| --- | --- | --- | --- |
| `label` | `stated.label` when truthy | `AI_PROVIDERS[key].label` | Title-cased words from `key`, or `key` when empty |
| `icon` | `stated.icon` when truthy | `AI_PROVIDERS[key].icon` | `<normalized-key>-logo-grey` |

A null or empty stated field does not block the next fallback. This is useful when an API includes a partial provider record.

## Data Flow

The normal runtime flow begins with a provider key associated with a billing or model record. A host can pass metadata already known by the server. Utils Ai Providers resolves the identity, and the caller sends the label to text-oriented UI and the icon identifier to the icon system.

```mermaid
sequenceDiagram
    participant Record as Billing or model record
    participant Resolver as aiProvider
    participant Surface as Provider-aware surface
    participant Icons as Icon set
    Record->>Resolver: Provider key and optional metadata
    Resolver->>Resolver: Apply stated, known, and fallback precedence
    Resolver-->>Surface: AiProvider label and icon
    Surface->>Icons: Resolve icon name
    Icons-->>Surface: Monochrome provider mark
    Surface-->>Record: Display provider identity
```

## Unknown Provider Behavior

Unknown providers are supported without requiring an immediate library change. Given a key that is absent from `AI_PROVIDERS`, the resolver:

- Converts the key into a readable label.
- Produces an icon name using the `<provider>-logo-grey` convention.
- Allows a newly added icon with that name to become visible without changing the utility.

For example, an unknown key such as `COHERE_COMMAND` produces the derived label `Cohere Command` and the derived icon name `cohere-command-logo-grey`. This behavior is a naming convention, not a guarantee that the icon set already contains the mark. Hosts should provide a stated icon when the server has an authoritative icon identifier or when the icon-set naming convention does not apply.

## Component Interaction

The module has no mutable state, network calls, storage, or side effects. Its only internal dependency is the private `words` helper used to normalize unknown keys.

```mermaid
flowchart LR
    Registry["AI_PROVIDERS"] --> Resolver["aiProvider"]
    Words["words helper"] --> Resolver
    Types["AiProvider interface"] --> Resolver
    Resolver --> Consumers["Provider-aware consumers"]
    Consumers --> Labels["Text presentation"]
    Consumers --> Marks["Icon presentation"]
```

## Integration Guidance

### Use the Resolver at Presentation Boundaries

Call `aiProvider` when converting a backend provider key into data for a model picker, token-rate row, usage summary, or similar provider surface. This prevents each surface from inventing its own capitalization and icon mapping rules.

### Preserve Server-Stated Metadata

Pass server-stated metadata when it is available. The resolver treats a truthy stated label or icon as authoritative for that field. This permits backend-controlled branding or provider aliases while retaining safe defaults for missing fields.

### Resolve Icons in the Host Icon System

Treat `AiProvider.icon` as an icon-set name, not as a component or asset URL. The host should pass that name to its icon lookup and render the result using the host's normal icon component.

### Handle Missing Icons Gracefully

The resolver can derive a valid-looking icon name for an unknown provider, but the icon set may not contain it. Consumers should retain their standard missing-icon behavior, such as a neutral provider glyph or text-only presentation.

## Examples

### Known Provider

```typescript
const provider = aiProvider('OPENAI')

// provider.label === 'OpenAI'
// provider.icon === 'openai-logo-grey'
```

### Partial Server Override

```typescript
const provider = aiProvider('ANTHROPIC', { label: 'Claude' })

// provider.label === 'Claude'
// provider.icon === 'anthropic-logo-grey'
```

### Unknown Provider

```typescript
const provider = aiProvider('COHERE_COMMAND')

// provider.label === 'Cohere Command'
// provider.icon === 'cohere-command-logo-grey'
```

### Explicit Icon Override

```typescript
const provider = aiProvider('OPENAI', { icon: 'custom-openai-mark' })

// provider.label === 'OpenAI'
// provider.icon === 'custom-openai-mark'
```

## Operational Characteristics

| Characteristic | Behavior |
| --- | --- |
| Mutation | None; the registry is readonly and the resolver returns a new object |
| I/O | None |
| Runtime state | None |
| Network dependency | None |
| Rendering dependency | None; icon names are resolved by the caller |
| Unknown-key support | Yes, through key-derived label and icon values |
| Override support | Yes, independently for label and icon |
| Server safety | Yes; the module stores strings and types only |

## Testing Considerations

Tests for Utils Ai Providers should focus on the precedence contract and normalization behavior:

- Each built-in key returns its configured label and icon.
- A stated label overrides only the label.
- A stated icon overrides only the icon.
- Null or empty stated fields fall back to known or derived values.
- Unknown keys produce readable labels.
- Unknown keys produce the expected hyphenated `-logo-grey` icon name.
- An empty key does not produce an empty label.

These cases validate the public behavior without coupling tests to a particular UI implementation or icon component.

## Dependency and Ownership Context

Utils Ai Providers is defined in the `@flamingo-stack/openframe-frontend-core` library rather than in an application-specific feature. The OpenFrame Frontend application consumes that library artifact at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

The authoritative implementation source is [`ai-providers.ts` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/ai-providers.ts). Changes to provider mappings, fallback naming, or the result contract should be made and reviewed in that library, then consumed by application surfaces through the published artifact.

## Summary

Utils Ai Providers centralizes provider identity without centralizing rendering. `AI_PROVIDERS` defines known provider metadata, `AiProvider` describes the portable result, and `aiProvider` combines host overrides, known mappings, and deterministic fallbacks. This keeps provider-aware surfaces consistent while allowing new providers and server-controlled metadata to be introduced with minimal application changes.
