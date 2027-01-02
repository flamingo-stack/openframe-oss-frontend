# Faq Types

The Faq Types module defines the shared data contract for frequently asked questions in OpenFrame frontend applications. It contains one exported interface, `Faq`, supplied by the OpenFrame Frontend Core package and consumed at runtime by applications in this repository.

A FAQ represents a written question-and-answer entry. The contract supports rendering an accordion and producing FAQPage JSON-LD. It deliberately does not model conversational prompts: questions answered through Ask Mingo are chat quick actions and are read from `AssistantRuntime.askPromptsUrl` instead.

## Ownership and Location

- **Defining package:** `@flamingo-stack/openframe-frontend-core`
- **Source module:** `openframe-frontend-core/src/types/faq.ts`
- **Type namespace:** `openframe-oss-lib.openframe-frontend-core.src.types.faq`
- **Exported symbol:** `Faq`
- **Consumed by:** Applications in OpenFrame OSS Frontend
- **Pinned artifact:** `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`

The defining source is available in the [OpenFrame Frontend Core Faq source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/faq.ts).

## Architecture Overview

Faq Types is a leaf type module. It does not fetch data, transform records, render UI, or define a persistence mechanism. Instead, it establishes the shape that application and presentation layers exchange.

```mermaid
flowchart LR
    App["OpenFrame Frontend Application"] --> Core["OpenFrame Frontend Core Package"]
    Core --> Contract["Faq Interface"]
    Contract --> Accordion["FAQ Accordion"]
    Contract --> Structured["FAQPage JSON-LD"]
    Contract --> Content["Written FAQ Content"]
```

The type can therefore sit between multiple delivery and presentation paths while keeping the written FAQ representation consistent.

## Core Contract

`Faq` is a TypeScript interface with required identity, content, ordering, status, and audit fields, plus optional placement metadata.

```typescript
export interface Faq {
  id: number;
  question: string;
  answer: string;
  section?: string | null;
  topics?: string[];
  display_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}
```

The `answer` field is Markdown, as documented by the source contract. Consumers should preserve that format until the presentation layer intentionally renders or serializes it.

## Field Reference

| Field | Type | Required | Meaning |
|---|---|---:|---|
| `id` | `number` | Yes | Stable identifier for the FAQ record. |
| `question` | `string` | Yes | The question shown by the FAQ surface. |
| `answer` | `string` | Yes | The written answer in Markdown. |
| `section` | `string \| null` | No | Optional section label or grouping value. An explicitly empty value is allowed. |
| `topics` | `string[]` | No | Page or page-section topics for which the FAQ is written, such as `/pricing`, `/careers`, `/`, or `/pricing#ai-token-rates`. An empty array means that it is written for no place. |
| `display_order` | `number` | Yes | Ordering value used to arrange FAQs within a surface. |
| `is_active` | `boolean` | Yes | Publication or availability flag for consumers that filter inactive records. |
| `created_at` | `string` | Yes | Creation timestamp represented as a string. |
| `updated_at` | `string` | Yes | Last-update timestamp represented as a string. |

## Content And Placement Model

The contract separates the content of a FAQ from where it is intended to appear:

- `question` and `answer` form the written FAQ itself.
- `section` provides optional grouping metadata for a page or presentation.
- `topics` identifies pages or page sections that the FAQ is written for.
- `display_order` lets a consumer produce a deterministic sequence.
- `is_active` lets a consumer distinguish available entries from inactive ones.

`topics` is optional because a FAQ can be valid without being assigned to a particular location. When present, its values are path-like topic identifiers and may include a fragment for a section of a page.

## Rendering Flow

The interface is designed for a read-and-render flow. The contract does not prescribe the source of the records or the implementation of the renderer.

```mermaid
flowchart TD
    Record["Faq Record"] --> Active{"Active?"}
    Active -->|"Yes"| Topic["Match Page Or Section Topics"]
    Active -->|"No"| Exclude["Exclude From Published Surface"]
    Topic --> Order["Sort By Display Order"]
    Order --> Markdown["Render Markdown Answer"]
    Markdown --> Accordion["Render FAQ Accordion"]
    Order --> JsonLd["Build FAQPage JSON-LD"]
```

A consumer may apply additional validation or filtering, but those behaviors are outside the `Faq` interface itself.

## Presentation Responsibilities

### FAQ Accordion

An accordion consumer typically uses `question` as the collapsed prompt and renders `answer` after Markdown processing. `display_order` supplies the stable presentation order, while `is_active` can prevent inactive entries from appearing in the public surface.

### FAQPage JSON-LD

The source comment explicitly identifies FAQPage JSON-LD as a supported use. A structured-data consumer should map the written question and answer into its schema representation and ensure that the generated structured data reflects the same active, ordered content shown to users.

### Page And Section Targeting

A page-level consumer can use `topics` to select entries for a route. A section-level consumer can match a topic containing a fragment, such as `/pricing#ai-token-rates`, when the FAQ belongs to a specific page section. Because topic matching is not implemented by this type module, applications should centralize matching rules in their own content-selection layer.

## Written FAQs Versus Ask Mingo Prompts

The contract makes an intentional product distinction:

```mermaid
flowchart LR
    Question["User-Facing Question"] --> Written{"Written FAQ?"}
    Written -->|"Yes"| Faq["Faq: Accordion And FAQPage JSON-LD"]
    Written -->|"No, Assistant Prompt"| Ask["Ask Mingo Quick Action"]
    Ask --> Runtime["AssistantRuntime.askPromptsUrl"]
```

Do not use `Faq` as a general-purpose type for assistant prompts. A conversational question belongs to the Ask Mingo quick-action path, whereas `Faq` represents authored written content.

## Integration Guidance

When consuming `Faq` records:

1. Treat `question`, `answer`, `id`, `display_order`, `is_active`, `created_at`, and `updated_at` as required contract fields.
2. Preserve Markdown in `answer` until the designated renderer processes it.
3. Filter inactive records when building a published FAQ surface, unless the screen explicitly manages inactive content.
4. Sort records using `display_order` before rendering or generating structured data.
5. Use `topics` for page or page-section selection and handle its optional nature.
6. Treat `section` as nullable metadata rather than assuming every FAQ has a group.
7. Keep the accordion content and FAQPage JSON-LD synchronized so structured data does not describe hidden or different content.
8. Use the Ask Mingo runtime contract for assistant prompts instead of coercing prompts into `Faq` records.

## Example Record

The following example illustrates the shape without prescribing a storage format or API payload.

```typescript
const faq: Faq = {
  id: 42,
  question: "How are AI token rates calculated?",
  answer: "Rates are described in the **AI token rates** section.",
  section: "Billing",
  topics: ["/pricing#ai-token-rates"],
  display_order: 2,
  is_active: true,
  created_at: "2026-01-15T10:30:00Z",
  updated_at: "2026-02-01T12:00:00Z",
};
```

The example demonstrates that timestamps are strings and that the Markdown answer remains a string at the type boundary.

## Boundaries And Non-Responsibilities

Faq Types intentionally does not define:

- API routes or data-fetching behavior.
- Markdown sanitization or rendering rules.
- Topic matching, route normalization, or fragment resolution.
- Sorting implementation beyond providing `display_order`.
- Database schema or timestamp parsing.
- Accordion state, accessibility behavior, or visual presentation.
- Ask Mingo prompt configuration.

Those concerns belong to the application, content, or presentation layers that consume the contract.

## Maintenance Considerations

Changes to `Faq` can affect every FAQ renderer and structured-data producer that imports the shared type. Before changing a field:

- Check whether the field is used for page targeting, ordering, publication filtering, or SEO output.
- Preserve the distinction between authored FAQ content and assistant quick actions.
- Consider compatibility for consumers compiled against the pinned OpenFrame Frontend Core artifact.
- Keep Markdown and timestamp assumptions explicit when introducing validation or serialization.
- Update consumers together if a required field is renamed, removed, or given a different nullability contract.

Because the module currently contains only the `Faq` interface, its primary architectural value is consistency at the boundary between authored FAQ data and the frontend surfaces that publish it.
