# Types Faq

The Types Faq module defines the canonical data contract for written frequently asked questions in OpenFrame Frontend Core. It models a question, its written answer, optional placement metadata, publication state, and audit timestamps.

The module contains one core component: `Faq`. The definition is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by applications that render FAQ content, including accordion-style FAQ interfaces and FAQ page structured data.

## Purpose and Scope

The Types Faq module provides a shared TypeScript interface for FAQ records. It standardizes the shape of data exchanged between content sources and presentation features without implementing fetching, rendering, validation, or persistence.

The interface is intentionally limited to written FAQs. An assistant question or prompt is a separate concept: the source documentation explicitly distinguishes assistant quick actions from FAQs and directs assistant prompts through `AssistantRuntime.askPromptsUrl` instead.

## Architecture Overview

`Faq` sits at the boundary between content data and presentation-oriented FAQ features. A content source supplies records that conform to the interface. FAQ presentation components can then use the record to render an accordion or generate FAQ page JSON-LD.

```mermaid
flowchart LR
    Source["FAQ Content Source"] --> Contract["Faq Interface"]
    Contract --> Accordion["FAQ Accordion"]
    Contract --> StructuredData["FAQ Page JSON-LD"]
    Assistant["Assistant Ask Surface"] -.->|"Separate quick-action data"| Runtime["Assistant Runtime"]
```

The interface does not prescribe how a source is implemented or how a consumer displays a record. This separation lets the same contract support multiple page surfaces while keeping assistant interactions outside the written FAQ model.

## Core Component

### Faq

`Faq` is an exported TypeScript interface representing one written FAQ entry.

Source: [`Faq` in OpenFrame Frontend Core](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/faq.ts)

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `id` | `number` | Yes | Stable identifier for the FAQ record. |
| `question` | `string` | Yes | The question shown to a reader. |
| `answer` | `string` | Yes | The written answer associated with the question. |
| `section` | `string \| null` | No | Optional grouping or section label. It may be omitted or explicitly set to `null`. |
| `topics` | `string[]` | No | Optional page or section topics for which the FAQ is written. Examples include a page topic such as `/pricing`, a section topic such as `/pricing#ai-token-rates`, or `/` for a root page. An empty array means the FAQ has no page placement. |
| `display_order` | `number` | Yes | Ordering value used when presenting FAQs within a collection. |
| `is_active` | `boolean` | Yes | Publication or availability flag for the record. |
| `created_at` | `string` | Yes | Creation timestamp in the serialized representation provided by the content source. |
| `updated_at` | `string` | Yes | Last-update timestamp in the serialized representation provided by the content source. |

## Data Model Relationships

The following diagram shows the conceptual relationships represented by the fields. `Faq` is the central record; `section` and `topics` provide optional placement metadata, while the remaining fields support identity, ordering, publication, and change tracking.

```mermaid
flowchart TD
    FaqRecord["Faq Record"] --> Identity["Identity: id"]
    FaqRecord --> Content["Content: question and answer"]
    FaqRecord --> Placement["Placement: section and topics"]
    FaqRecord --> Presentation["Presentation: display_order and is_active"]
    FaqRecord --> Audit["Audit: created_at and updated_at"]
```

## Content And Placement Semantics

### Written Question And Answer

`question` and `answer` are the required content fields. Together they represent the complete written response that a reader encounters in an FAQ surface.

The contract does not constrain the answer to a particular markup format. Consumers should preserve the content format expected by the rendering layer and apply the appropriate escaping or sanitization there.

### Sections

`section` is optional and nullable. Consumers should treat these states distinctly when the distinction matters:

- Omitted: the source did not provide a section value.
- `null`: the source explicitly has no section value.
- A string: the FAQ belongs to the named section.

The interface does not define a separate section entity or enforce a controlled vocabulary.

### Topics

`topics` associates a written FAQ with page-level or section-level locations. Topic values can represent a route, a route with a hash section, or another application-defined topic identifier. The interface does not validate topic syntax; topic matching and URL behavior belong to the consuming application.

An FAQ can have no topic association. Consumers should not infer a page location when `topics` is omitted or empty.

## Rendering And Processing Flow

A typical consumer flow is to obtain FAQ records, retain only active entries, order them for display, and pass the resulting records to a presentation surface. The interface itself does not require this exact pipeline; it describes the data available to such a pipeline.

```mermaid
sequenceDiagram
    participant Source as FAQ Content Source
    participant App as OpenFrame Application
    participant View as FAQ Presentation
    Source-->>App: Faq records
    App->>App: Select active records
    App->>App: Order by display_order
    App->>View: Render question and answer
    View-->>App: Display accordion or structured FAQ output
```

## Publication And Ordering

`is_active` gives consumers a record-level availability signal. Applications should define the behavior for inactive records, such as excluding them from public views while retaining them for administrative or editorial workflows.

`display_order` is a numeric ordering field. When several active records are presented together, consumers can sort by this value. The interface does not define tie-breaking behavior, so applications should choose a deterministic secondary rule if equal values are possible.

## Timestamp Handling

`created_at` and `updated_at` are strings because the interface describes the serialized boundary shared by the library and its applications. The interface does not specify a parser, timezone policy, or display format.

Consumers that compare, sort, or display these values should normalize them according to the timestamp format guaranteed by their content source. Presentation formatting should remain separate from the transport contract.

## Boundary With Assistant Prompts

Written FAQs and assistant prompts may both answer user questions, but they use different data contracts and surfaces:

- A `Faq` is authored written content intended for an FAQ or FAQ page surface.
- An assistant question is a chat quick action intended to initiate an assistant interaction.
- Assistant prompts are read from `AssistantRuntime.askPromptsUrl`, not represented as `Faq` records.

This distinction prevents a renderer from treating an interactive assistant action as static FAQ content and prevents FAQ structured data from accidentally describing chat controls.

```mermaid
flowchart TD
    Written["Written FAQ"] --> FaqContract["Faq"]
    FaqContract --> Reader["Reader-Facing FAQ Surface"]
    AskAction["Assistant Question"] --> PromptSource["AssistantRuntime.askPromptsUrl"]
    PromptSource --> Chat["Assistant Chat Surface"]
```

## Integration Guidance

When integrating this module:

1. Import `Faq` from the published OpenFrame Frontend Core package rather than redefining an equivalent local interface.
2. Treat `question`, `answer`, `id`, `display_order`, `is_active`, `created_at`, and `updated_at` as required contract fields.
3. Handle nullable or omitted `section` values explicitly.
4. Treat omitted and empty `topics` as having no declared page placement.
5. Keep written FAQ rendering separate from assistant quick-action handling.
6. Apply source-specific validation, timestamp parsing, topic matching, and content sanitization at the application boundary.

## Testing Considerations

Tests for consumers of `Faq` should cover the behavior introduced by the consuming feature rather than re-test TypeScript's structural typing. Useful cases include:

- Rendering the question and answer from a valid record.
- Excluding inactive records from a public FAQ surface.
- Preserving the expected `display_order`.
- Handling missing and `null` sections.
- Handling records with no topics and records associated with page or section topics.
- Keeping assistant quick actions out of FAQ rendering and FAQ structured data.
- Handling timestamp values according to the application's source-specific parsing policy.

## Limitations And Non-Responsibilities

The Types Faq module does not provide:

- API calls or content loading.
- Database persistence or migrations.
- Runtime validation of incoming JSON.
- Markdown or HTML rendering.
- URL routing or topic resolution.
- FAQ accordion state management.
- JSON-LD generation.
- Assistant prompt discovery or chat execution.

Those responsibilities belong to the application or to the presentation and runtime features that consume the contract.

## Summary

The Types Faq module is a small but important shared boundary. Its `Faq` interface gives OpenFrame applications one consistent representation for written FAQ content, including placement, publication, ordering, and audit metadata. It supports FAQ presentation features while explicitly remaining separate from assistant quick actions and their runtime prompt source.
