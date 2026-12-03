# Ui Markdown Record Links Inline Only

## Overview

The Ui Markdown Record Links Inline Only module provides a remark transformation for Markdown abstract syntax trees. Its single exported transformer, `remarkRecordLinksInlineOnly`, ensures that record links receive record-aware treatment only when they use the explicit inline form:

```typescript
[Record label](record://type/id)
```

Reference-style record links are reduced to their visible label, while raw HTML containing a `record://` address is neutralized before later sanitization. This keeps rendered record chips aligned with the record-link forms recognized by the answer parser, hub extraction logic, and link sanitizer.

The implementation is supplied by the OpenFrame Frontend Core library and consumed by this repository's web application. [View the source implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/markdown/record-links-inline-only.ts).

## Purpose and Scope

The module establishes a narrow trust boundary for record links in rendered Markdown:

- Explicit inline links remain intact so downstream renderers can display them as record links or chips.
- Reference-style links do not create record chips, even when their definitions point to a `record://` address.
- Raw HTML cannot preserve an admitted `record://` scheme through this transformation.
- Ordinary Markdown links, ordinary reference links, and HTML without the record scheme are left unchanged.

The transformer operates on the MDAST tree. It does not render React components, resolve record destinations, fetch record data, or perform final HTML sanitization.

## Architecture Overview

```mermaid
flowchart LR
    Markdown["Markdown source"] --> Parser["MDAST parser"]
    Parser --> Transformer["remarkRecordLinksInlineOnly"]
    Transformer --> Renderer["Markdown renderer"]
    Renderer --> Output["Rendered content"]
    Protocol["Record-link scheme definition"] --> Transformer
    Sanitizer["Later URL and HTML sanitization"] --> Output
```

The module sits between Markdown parsing and rendering. It imports the canonical `RECORD_LINK_SCHEME` value from the chat protocol rather than duplicating the scheme string as application policy.

## Core Component

### remarkRecordLinksInlineOnly

`remarkRecordLinksInlineOnly` is a remark plugin factory. Calling it returns a tree transformer that receives a `Root` MDAST node and mutates its descendants in place.

Its behavior is driven by three MDAST node categories:

| Node category | Record-aware behavior |
| --- | --- |
| `definition` | A definition whose URL starts with `record://` is indexed by a normalized identifier. |
| `linkReference` | If its identifier matches an indexed record definition, the reference node is replaced by its child nodes. |
| `html` | Every occurrence of `record://` in the HTML value is replaced with `blocked-record://`. |

The function returns no application data. Its output is the transformed Markdown tree passed to the next pipeline stage.

## Transformation Flow

```mermaid
flowchart TD
    Start["Receive MDAST root"] --> Collect["Collect record reference definitions"]
    Collect --> Walk["Visit descendant nodes"]
    Walk --> Inline{"Is an inline record link?"}
    Inline -->|"Yes"| Preserve["Preserve the link node"]
    Inline -->|"No"| Reference{"Is a record link reference?"}
    Reference -->|"Yes"| Flatten["Replace reference with child label nodes"]
    Reference -->|"No"| RawHtml{"Does raw HTML contain record://?"}
    RawHtml -->|"Yes"| Neutralize["Replace scheme with blocked-record://"]
    RawHtml -->|"No"| Unchanged["Leave node unchanged"]
    Preserve --> Finish["Apply replacements"]
    Flatten --> Finish
    Neutralize --> Finish
    Unchanged --> Finish
```

### Definition Collection

The first tree walk finds `definition` nodes whose URLs start with the canonical record-link scheme. Their identifiers are lowercased before insertion into a `Set`. This makes matching case-insensitive for reference identifiers while retaining the original definition URL only as a matching signal.

For example, a definition such as the following is indexed:

```markdown
[r]: record://ticket/123
```

The definition itself is not removed. The later `linkReference` walk uses the indexed identifier to decide whether the visible reference should be flattened.

### Reference-Link Flattening

When a `linkReference` points to an indexed record definition, the transformer replaces the entire reference node with `node.children`. The visible label remains in the tree, but the reference semantics and destination are removed.

```markdown
[Ticket 123][r]

[r]: record://ticket/123
```

After transformation, the meaningful result is equivalent to the label text `Ticket 123`. This prevents a reference-style address from producing a record chip or otherwise appearing as a record link to later rendering logic.

Non-record reference definitions are not indexed and therefore retain their normal reference-link behavior.

### Raw HTML Neutralization

For each `html` node whose value contains `record://`, the transformer creates a shallow copy of the node and replaces every occurrence of the admitted scheme with `blocked-record://`.

The neutralized value is intentionally not a usable record address. The comment in the implementation documents the expected downstream behavior: the sanitizer does not admit the neutralized scheme, so the HTML attribute cannot preserve a record destination.

This branch does not remove all HTML, and it does not replace HTML that lacks the record-link scheme. Those responsibilities belong to the later sanitization stage.

## Replacement Strategy

The transformer records changes before applying them. Each pending change stores:

- The parent MDAST node.
- The child index to replace.
- The replacement node list.

After traversal, replacements are applied in reverse order. Reverse application prevents an earlier splice from shifting the index of a later replacement within the same parent.

```mermaid
sequenceDiagram
    participant P as "MDAST parent"
    participant V as "Tree visitor"
    participant R as "Replacement list"
    participant A as "Applier"
    V->>P: "Inspect child node"
    V->>R: "Record index and replacement nodes"
    V->>P: "Continue traversal"
    R->>A: "Return replacements"
    A->>P: "Apply replacements from last to first"
```

## Detailed Processing Rules

### Inline Record Links

An inline link is represented as a `link` node with a URL beginning with `record://`. The plugin does not target this node type. It remains available to the renderer and to later record-link handling.

This is the only record-link form intentionally preserved by the module.

### Reference-Style Record Links

A `linkReference` is transformed only when its identifier matches a previously collected record definition. Identifier comparison uses lowercase normalization on both sides.

The plugin preserves the reference's child nodes, including formatted label content, rather than reconstructing text. This avoids discarding inline emphasis or other child-level formatting in the label.

### Raw HTML Record Addresses

An HTML node is transformed when its serialized value contains the exact canonical record-link scheme. Replacement uses a global string split and join, so multiple occurrences in one HTML node are neutralized.

The plugin does not attempt to parse HTML attributes. It treats the node as serialized HTML and delegates structural safety and attribute filtering to subsequent sanitization.

### Other Content

The following content is outside this module's transformation scope:

- Non-record inline links.
- Non-record reference links.
- Plain text containing the characters `record://`.
- HTML without `record://`.
- Record destination resolution or authorization.
- Visual chip rendering.

## Data Flow and Integration Boundaries

```mermaid
flowchart TD
    Source["Markdown input"] --> Parse["Parse into MDAST"]
    Parse --> Definitions["Index record definitions"]
    Definitions --> Visit["Visit links and HTML nodes"]
    Visit --> InlineLink["Inline record link remains a link"]
    Visit --> ReferenceLink["Record reference becomes label nodes"]
    Visit --> HtmlAddress["Raw HTML scheme is neutralized"]
    InlineLink --> Downstream["Record-aware rendering and extraction"]
    ReferenceLink --> DownstreamText["Plain label rendering"]
    HtmlAddress --> Sanitization["HTML and URL sanitization"]
```

The module's main integration contract is positional in the Markdown pipeline: it must run after parsing, while nodes are still available as MDAST, and before rendering or downstream extraction interprets record links. It complements, rather than replaces, the chat protocol's record-link definitions and the renderer's record-link presentation logic.

## Security and Consistency Rationale

The inline-only policy prevents a visual record chip from representing a record form that other parts of the system did not recognize. Keeping all record-aware behavior tied to explicit inline links provides a consistent contract across:

1. Markdown parsing.
2. Record-link extraction.
3. Agent-side link sanitization.
4. UI rendering.

Raw HTML is handled defensively because HTML can encode an address outside the normal Markdown link node model. Rewriting the scheme ensures that a later sanitizer cannot accidentally treat that address as an approved record destination.

## Complexity and Mutation Characteristics

Let `N` be the number of nodes in the MDAST and `R` the number of recorded replacements:

- Definition collection is linear in the number of visited definition nodes.
- Node inspection is linear in `N`.
- Applying replacements is linear in `R`, excluding the cost of array splicing.
- Memory usage is linear in the number of indexed definitions and pending replacements.

The transformer mutates the root tree through parent-child array splices. HTML nodes selected for neutralization are copied before their value changes; reference nodes are replaced by their existing child-node arrays.

## Operational Guidance

### Use the Canonical Scheme

The plugin imports `RECORD_LINK_SCHEME` from the chat protocol. Callers and related Markdown stages should use the same protocol constant or the same protocol-defined format rather than introducing another record-link prefix.

### Preserve Plugin Ordering

Run the transformer while the pipeline still contains MDAST `definition`, `linkReference`, and `html` nodes. Running it after Markdown has been rendered into DOM or React elements removes the node types it needs to inspect.

Place final HTML and URL sanitization after this transformation so the neutralized HTML scheme is rejected by the normal safety layer.

### Test Both Record Forms

Tests should cover at least:

- An inline record link that remains a link node.
- A reference-style record link that becomes its label children.
- Case differences in reference identifiers.
- HTML containing one record address.
- HTML containing multiple record addresses.
- Non-record references and HTML that remain unchanged.
- Formatted children inside a reference label.

## Example Pipeline Usage

The plugin is designed to be registered with a remark pipeline that operates on MDAST. A conceptual TypeScript setup is:

```typescript
import { remark } from 'remark';
import { remarkRecordLinksInlineOnly } from '@flamingo-stack/openframe-frontend-core';

const processor = remark().use(remarkRecordLinksInlineOnly);
const tree = processor.parse(markdownSource);
const transformedTree = await processor.run(tree);
```

The exact package export path and surrounding renderer configuration depend on the host application's Markdown pipeline. The essential requirement is that `remarkRecordLinksInlineOnly` runs as a remark plugin before rendering.

## Failure Modes and Diagnostics

| Symptom | Likely cause | Diagnostic focus |
| --- | --- | --- |
| A reference-style record link renders as a chip | The plugin did not run, or ran after reference resolution | Confirm the MDAST still contains the plugin's expected node types and inspect plugin ordering. |
| An inline record link loses record behavior | The link was converted or sanitized before this plugin's downstream consumer saw it | Inspect the renderer and record-link extraction stages. |
| Raw HTML preserves a record address | The transformation was skipped, or sanitization accepted an unexpected scheme | Inspect the HTML node before and after the plugin and verify sanitizer configuration. |
| A reference link is not flattened | The definition URL does not start with the canonical scheme, or identifiers do not match after normalization | Inspect the `definition.url` and normalized identifiers. |

## Source and Ownership

The implementation is part of the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. The source file and commit-specific implementation are available in the [OpenFrame OSS Library repository](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/markdown/record-links-inline-only.ts).

This module publishes no frontend-specific component of its own in the application repository. It contributes a Markdown transformation used by the application's rendering pipeline.
