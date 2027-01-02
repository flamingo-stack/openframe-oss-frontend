# Ai Settings Display Types

The Ai Settings Display Types module centralizes the presentation metadata used by the AI settings experience. It translates provider and answer-style enum values into human-readable labels, associates providers with lazily resolved icon references, and describes the selectable answer-style options shown to users.

The module is implemented in `apps/web/src/app/(app)/settings/ai-settings/utils/ai-settings-display.tsx`. Although the file uses the TSX extension, it does not render a component. It exports constants and the `AnswerStyleOption` interface for settings views, forms, and selectors.

## Purpose And Scope

The module provides a stable display layer between AI settings domain values and the user interface:

- AI provider values such as `ANTHROPIC`, `OPENAI`, and `GOOGLE_GEMINI` become display labels and icon references.
- Answer-style values such as `SHORT`, `STANDARD`, `DETAILED`, and `CUSTOM` become labels and explanatory option descriptions.
- The provider option list defines the supported provider ordering for selectors.
- Default model field labels provide consistent wording for provider and model settings.

The module does not fetch configuration, persist settings, validate form submissions, choose a model, or invoke an AI provider. Those responsibilities remain with the surrounding AI settings types, hooks, and UI components.

## Location And Primary Export

| Item | Details |
| --- | --- |
| Source file | `apps/web/src/app/(app)/settings/ai-settings/utils/ai-settings-display.tsx` |
| Core documented component | `AnswerStyleOption` |
| Domain type dependency | `AIProvider` and `AnswerStyle` from `../types/ai-settings` |
| UI dependency | `IconRef` from `@flamingo-stack/openframe-frontend-core/components` |
| Runtime role | Static display metadata and option definitions |

## Architecture Overview

The module sits between AI settings domain types and presentation controls. Domain values remain the source of truth; this module supplies the labels, icons, ordering, and descriptions required to render those values consistently.

```mermaid
flowchart LR
    DomainTypes["AI Settings Domain Types"] --> DisplayMaps["Provider And Answer Style Maps"]
    IconLibrary["Frontend Core Icon References"] --> ProviderIcons["Provider Icon Map"]
    DisplayMaps --> SettingsViews["AI Settings Views And Forms"]
    ProviderIcons --> SettingsViews
    AnswerOptions["Answer Style Options"] --> SettingsViews
    SettingsViews --> User["Settings User"]
```

### Architectural Boundaries

| Boundary | Responsibility |
| --- | --- |
| `../types/ai-settings` | Defines the valid `AIProvider` and `AnswerStyle` values consumed by this module. |
| Ai Settings Display Types | Defines presentation labels, icon references, provider ordering, and answer-style descriptions. |
| `@flamingo-stack/openframe-frontend-core/components` | Supplies the `IconRef` contract used to identify provider marks. |
| AI settings views and forms | Consume these values to render controls and summaries. |
| AI settings hooks and services | Load or update configuration; they are outside this module's implementation. |

## Display Metadata Model

### Provider Display Metadata

The provider metadata is split into three coordinated exports:

- `LLM_PROVIDER_LABEL` maps every `AIProvider` value to a visible name.
- `LLM_PROVIDER_ICON` maps every `AIProvider` value to an `IconRef` used by the icon system.
- `LLM_PROVIDER_OPTIONS` lists the supported providers in selector order.

The maps are typed as `Record<AIProvider, ...>`, which requires each provider in the domain union to have a corresponding label and icon. The option array is explicitly typed as `AIProvider[]`, preventing unsupported provider values from entering the selection list at compile time.

| Provider value | Display label | Icon reference set |
| --- | --- | --- |
| `ANTHROPIC` | Anthropic | `ClaudeIcon` |
| `OPENAI` | OpenAI | `OpenaiIcon` |
| `GOOGLE_GEMINI` | Google Gemini | `GoogleGeminiIcon` |

The icon map stores references rather than rendered icons. This keeps the utility independent of a specific view and allows the consuming icon component to resolve or load the mark when it is displayed.

### Default Model Labels

`MINGO_DEFAULT_MODEL_LABELS` exposes the standard labels for model configuration fields:

| Property | Value | Intended use |
| --- | --- | --- |
| `providerLabel` | `Default Model Provider` | Label for the selected default provider. |
| `modelLabel` | `Default Model` | Label for the selected default model. |

The object uses `as const`, preserving literal property values and preventing accidental mutation of the shared wording.

### Answer Style Metadata

`ANSWER_STYLE_LABEL` supplies concise labels for all `AnswerStyle` values. `ANSWER_STYLE_OPTIONS` supplies the richer selector model consumed when the UI needs both a label and explanatory copy.

| Value | Label | Intended behavior |
| --- | --- | --- |
| `SHORT` | Short | Quick responses with minimal explanation and context. |
| `STANDARD` | Standard | Balanced responses with clear explanations; the recommended default for most interactions. |
| `DETAILED` | Detailed | Comprehensive responses with examples, background, context, and practical applications. |
| `CUSTOM` | Custom | User-defined communication rules, including tone, format, expertise level, and style. |

## Core Type: AnswerStyleOption

`AnswerStyleOption` is the module's core interface. It describes one selectable answer-style entry:

| Field | Type | Meaning |
| --- | --- | --- |
| `value` | `AnswerStyle` | Stable domain value submitted or stored by settings controls. |
| `label` | `string` | Short user-facing name shown in a selector or summary. |
| `description` | `string` | Longer explanatory copy used to help the user choose an option. |

The interface deliberately separates `value` from presentation text. Consumers can display `label` and `description` without using user-facing strings as persisted identifiers.

```typescript
interface AnswerStyleOption {
  value: AnswerStyle;
  label: string;
  description: string;
}
```

## Data Flow

The module participates in a one-way transformation from typed settings values to display-ready metadata. It does not transform the selected value back into a domain value; a consuming form retains the `value` field for that purpose.

```mermaid
flowchart TD
    SettingsType["AIProvider Or AnswerStyle Value"] --> Lookup["Typed Display Lookup"]
    Lookup --> ProviderLabel["Provider Label"]
    Lookup --> ProviderIcon["Provider Icon Reference"]
    Lookup --> StyleOption["Answer Style Option"]
    StyleOption --> Label["Short Label"]
    StyleOption --> Description["Selection Description"]
    ProviderLabel --> Control["Rendered Settings Control"]
    ProviderIcon --> Control
    Label --> Control
    Description --> Control
    Control --> SelectedValue["Selected Domain Value"]
```

### Provider Lookup Flow

1. A settings view receives or holds an `AIProvider` value.
2. The view uses `LLM_PROVIDER_LABEL` to obtain the visible provider name.
3. The view uses `LLM_PROVIDER_ICON` to obtain the provider's `IconRef`.
4. A provider selector can use `LLM_PROVIDER_OPTIONS` to render the supported choices in the module's declared order.
5. The selected `AIProvider` remains the value used by the settings form or update hook.

### Answer Style Lookup Flow

1. A settings view receives or holds an `AnswerStyle` value.
2. A compact display uses `ANSWER_STYLE_LABEL` when only a name is needed.
3. A selector uses `ANSWER_STYLE_OPTIONS` to render the label and description together.
4. The selector submits the option's `value`, not its label or description.
5. The surrounding settings workflow persists or applies the selected answer style.

## Component Interaction

The following interaction separates static metadata lookup from UI rendering and configuration persistence.

```mermaid
sequenceDiagram
    participant View as AI Settings View
    participant Display as Ai Settings Display Types
    participant Icons as Frontend Core Icon System
    participant Form as Settings Form Or Hook
    View->>Display: Read provider options or answer-style options
    Display-->>View: Return labels, descriptions, values, and icon references
    View->>Icons: Resolve selected provider icon reference
    Icons-->>View: Return rendered provider mark
    View->>Form: Submit selected domain value
    Form-->>View: Return configuration state or mutation result
```

## Process Flow For Rendering A Selector

```mermaid
flowchart TD
    Start["Start Rendering Settings Selector"] --> Kind{{"Provider Or Answer Style?"}}
    Kind -->|"Provider"| ProviderOptions["Read LLM_PROVIDER_OPTIONS"]
    ProviderOptions --> ProviderValue["Read Provider Label And Icon"]
    Kind -->|"Answer Style"| StyleOptions["Read ANSWER_STYLE_OPTIONS"]
    StyleOptions --> StyleValue["Read Label And Description"]
    ProviderValue --> Render["Render Selectable Options"]
    StyleValue --> Render
    Render --> KeepValue["Keep Typed Value For Form State"]
    KeepValue --> End["Selector Ready"]
```

## Usage Patterns

### Provider Selector

A provider selector should iterate over `LLM_PROVIDER_OPTIONS`, use the option value as its stable identity, and look up the corresponding label and icon.

```typescript
LLM_PROVIDER_OPTIONS.map((provider) => ({
  value: provider,
  label: LLM_PROVIDER_LABEL[provider],
  icon: LLM_PROVIDER_ICON[provider],
}));
```

### Answer Style Selector

An answer-style selector should use `ANSWER_STYLE_OPTIONS` when it needs explanatory copy.

```typescript
ANSWER_STYLE_OPTIONS.map((option) => ({
  value: option.value,
  label: option.label,
  description: option.description,
}));
```

### Compact Answer Style Display

When a summary, table, or read-only field only needs a concise name, use `ANSWER_STYLE_LABEL` rather than duplicating the label text.

```typescript
const visibleStyle = ANSWER_STYLE_LABEL[selectedAnswerStyle];
```

## Invariants And Maintenance Rules

- Every `AIProvider` value must have a label and icon entry.
- Every supported provider should appear in `LLM_PROVIDER_OPTIONS` if it is selectable in the UI.
- Every `AnswerStyle` value must have a label entry and a corresponding `ANSWER_STYLE_OPTIONS` entry when it is selectable.
- Persisted and submitted values should remain enum values such as `SHORT` or `OPENAI`; labels are presentation text and may change.
- Provider icon references should remain valid `IconRef` values understood by the frontend core icon system.
- Shared labels and descriptions should be changed here rather than copied into individual settings components.
- Changes to the `AIProvider` or `AnswerStyle` unions should be accompanied by updates to the typed maps and option arrays.

## Testing Considerations

The module is static, so tests should focus on completeness and consistency rather than network behavior:

1. Verify that each provider option has a label and icon.
2. Verify that each answer-style option has a valid `AnswerStyle` value, a non-empty label, and a useful description.
3. Verify that option values are unique and preserve the expected selector order.
4. Verify that compact labels agree with the labels in `ANSWER_STYLE_OPTIONS`.
5. Verify that consumer code submits domain values instead of display strings.

## Runtime And Dependency Notes

The module has no asynchronous operations, side effects, storage access, or direct API calls. Its runtime behavior is limited to exporting immutable-style constants and returning object lookups.

Its meaningful dependencies are:

- The local AI settings type definitions for `AIProvider` and `AnswerStyle`.
- The OpenFrame frontend core component package for the `IconRef` type and the named icon sets referenced by provider metadata.

The repository consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library artifact. This module uses only its component-level icon reference contract; it does not depend on a particular icon-rendering component implementation.

## Summary

Ai Settings Display Types is the presentation contract for AI provider and answer-style settings. Its typed maps keep provider names and icons aligned with domain values, while `AnswerStyleOption` and `ANSWER_STYLE_OPTIONS` provide user guidance without coupling UI copy to persisted configuration. Keeping this metadata centralized allows AI settings views and forms to remain focused on state, interaction, and persistence.
