# Types Marketing

The Types Marketing module defines the shared TypeScript contract for marketing campaigns, AI-generated copy, AI-generated media, and the records used to select and describe campaign content sources. It is implemented by the OpenFrame Frontend Core library and consumed by applications that read or write marketing data.

The module is deliberately data-oriented: its interfaces mirror the marketing database rows and its union types mirror database check-constraint vocabularies. It does not implement generation, publishing, persistence, or user-interface behavior.

## Source And Ownership

The Types Marketing module is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend. The canonical implementation is [`marketing.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/marketing.ts) in the OpenFrame OSS Library.

## Responsibilities

The module provides five related contracts:

- Campaign lifecycle and configuration through `MarketingCampaign` and `CampaignStatus`.
- Campaign origin and editorial context through `CampaignContentSource` and `ContentSourceType`.
- Generated textual content through `AIContent` and `ContentType`.
- Generated or uploaded media through `AIMedia`, `MediaType`, `MediaProvider`, `MediaStatus`, and `MediaDimensions`.
- Picker-friendly source summaries through `ContentSourceOption`.

These contracts keep the application layer aligned with the persisted shape of `marketing_campaigns`, `ai_content`, and `ai_media`.

## Architecture Overview

The module separates campaign-level orchestration from generated assets. A campaign may reference a source record, contain text assets, and contain media assets. The assets retain their campaign relationship, generation metadata, workflow identifiers, distribution-channel information, and publication state.

```mermaid
flowchart TD
    Source["Content Source"] --> Campaign["Marketing Campaign"]
    Campaign --> Content["AI Content"]
    Campaign --> Media["AI Media"]
    Content --> Distribution["Distribution Channel"]
    Media --> Distribution
    Content --> Publication["Publication Metadata"]
    Media --> Publication
```

### Persisted Record Boundaries

`MarketingCampaign` represents the campaign row and owns planning information, generation settings, feedback, and audit fields. `AIContent` and `AIMedia` represent generated assets. Both asset types can be independent of a campaign because their `campaign_id` fields are nullable.

```mermaid
classDiagram
    class MarketingCampaign {
        +number id
        +string name
        +string description
        +string start_date
        +CampaignStatus status
        +CampaignContentSource content_source
        +unknown[] selected_accounts
        +Record settings
        +string custom_instructions
    }
    class AIContent {
        +number id
        +number campaign_id
        +ContentType content_type
        +string content
        +ContentStatus status
        +boolean selected_for_publish
        +number distribution_channel_id
    }
    class AIMedia {
        +number id
        +number campaign_id
        +MediaType media_type
        +MediaProvider provider
        +MediaStatus status
        +MediaDimensions dimensions
        +number distribution_channel_id
    }
    MarketingCampaign "1" --> "0..*" AIContent : generates
    MarketingCampaign "1" --> "0..*" AIMedia : generates
```

## Campaign Contracts

### CampaignStatus

`CampaignStatus` restricts campaign lifecycle state to:

- `draft`: campaign planning or configuration is still in progress.
- `active`: campaign work is currently underway.
- `completed`: campaign execution is finished.

The type is documented as the vocabulary allowed by `marketing_campaigns.status`.

### MarketingCampaign

`MarketingCampaign` models a row from `marketing_campaigns` column for column. Its fields fall into four groups:

| Group | Fields | Purpose |
| --- | --- | --- |
| Identity and audit | `id`, `name`, `created_by`, `created_at`, `updated_at` | Identifies the campaign and records ownership and timestamps. |
| Planning | `description`, `start_date`, `goals`, `status` | Describes intent, timing, goals, and lifecycle. |
| Source and scope | `content_source`, `selected_accounts` | Identifies campaign inspiration and the accounts that receive generated work. |
| Generation and review | `settings`, `strategy_settings`, `copy_settings`, `image_settings`, `video_settings`, feedback fields, `custom_instructions`, `ai_effort_score` | Stores generation configuration, editor feedback, custom prompts, and effort information. |

The settings and feedback fields intentionally use `Record<string, unknown>` or `unknown` because their detailed shapes are owned by the marketing workflows rather than this shared row contract. Consumers should validate workflow-specific payloads at their boundaries instead of assuming a universal settings schema.

`selected_accounts` is also intentionally `unknown[]`. The comment identifies it as the hub's account-selection shape, so this module preserves the persisted value without duplicating a separate account model.

### CampaignContentSource

`CampaignContentSource` identifies what a campaign is about:

- `type` is a `ContentSourceType` or `null`.
- `id` optionally identifies the source record and may be numeric or a string UUID.
- `url` optionally points to the source.
- `blog_account_id` optionally identifies the blog used by a seed-blog campaign.

A `null` or absent source is valid for a campaign written from scratch. The optional fields also accommodate source types whose records use different identifier systems or whose URL is resolved later.

## AI Content Contracts

### ContentType

`ContentType` identifies the kind of text asset being generated:

- `blog_post`
- `channel_post`
- `ad_copy`
- `email`
- `video_script`

### ContentStatus

`ContentStatus` is shared by text and media assets. Its values describe the generation and editorial pipeline:

```mermaid
stateDiagram-v2
    [*] --> generating
    generating --> draft
    draft --> pending_review
    pending_review --> pending_approval
    pending_review --> revision_requested
    revision_requested --> draft
    pending_approval --> approved
    pending_approval --> rejected
    approved --> published
    rejected --> draft
    published --> [*]
```

The union does not enforce which transitions are legal in a particular workflow; it provides the common vocabulary. Workflow code remains responsible for transition rules.

### AIContent

`AIContent` models a row from `ai_content`.

| Area | Fields | Notes |
| --- | --- | --- |
| Identity | `id`, `campaign_id`, `content_type` | Associates text with an optional campaign and classifies its output. |
| Text | `title`, `content` | Stores the generated or edited material. `content` is required, while `title` is nullable. |
| Generation provenance | `prompt_used`, `ai_provider`, `ai_model`, `metadata`, `workflow_id` | Records how the output was produced. The provider is either `anthropic`, `openai`, or `null`. |
| Editorial state | `status`, `selected_for_publish` | Tracks review state and whether this text is selected for publication. |
| Publishing | `blog_post_id`, `distribution_channel_id`, `published_at`, `external_post_id`, `external_post_url`, `external_comment_id`, `url_injection_preference` | Connects output to internal or external publication destinations. |
| Audit | `created_at`, `updated_at` | Records lifecycle timestamps. |

`url_injection_preference` controls how a source link is handled: `none`, `in_post`, `as_comment`, or `as_link`. When the preference is `as_comment`, `external_comment_id` can identify the comment carrying the link.

## AI Media Contracts

### MediaType

`MediaType` identifies the persisted media row shape:

- `image`
- `video`
- `figma_export`

The implementation explicitly instructs consumers to compare media through the shared media-type utilities, such as `isVideoMedia`, `isImageMedia`, and `MEDIA_TYPE`, rather than comparing a literal directly. This keeps media classification behavior centralized.

### MediaProvider

`MediaProvider` records the provider or production method used to create media. It includes manual and Figma sources as well as image and video model identifiers, including:

- Image-oriented values such as `dalle`, `dalle-3`, `sdxl`, `flux-2-pro`, `flux-pro`, `flux-dev`, `flux-schnell`, `ideogram-v2`, `ideogram-v3-turbo`, `recraft-v3`, `imagen-4`, `nano-banana-pro`, `seedream-4.5`, and `sd-3.5-large`.
- Video-oriented values such as `veo-3-fast`, `veo-3`, `kling-v2.5`, `luma-ray2`, `pixverse-v5`, `mochi-1`, `cogvideox-t2v`, `cogvideox-i2v`, `hailuo`, `wan-2.5`, `ltx-video`, and `stable-video-diffusion`.
- General or externally produced values such as `replicate`, `figma`, `manual`, and `midjourney`.

This union is a compatibility boundary for the provider check constraint. Adding a provider requires coordinated changes to the persistence constraint and all provider-facing workflows.

### MediaStatus

`MediaStatus` is an alias of `ContentStatus`, ensuring that generated media follows the same generation, review, approval, revision, rejection, and publication vocabulary as generated text.

### MediaDimensions

`MediaDimensions` carries optional `width`, `height`, and `aspectRatio` values. `aspectRatio` is represented as a string, with examples such as `16:9`, `9:16`, and `1:1`. All fields are optional because dimensions may be unavailable before generation completes or when a source is manually attached.

### AIMedia

`AIMedia` models a row from `ai_media`.

| Area | Fields | Notes |
| --- | --- | --- |
| Identity | `id`, `campaign_id`, `media_type`, `title`, `description` | Describes an optional campaign asset and its media classification. |
| Generation provenance | `prompt_used`, `provider`, `model_version`, `workflow_id`, `metadata` | Records the prompt, provider, model version, workflow, and provider-specific data. |
| Storage and presentation | `storage_url`, `thumbnail_url`, `dimensions`, `file_size_bytes` | Locates the asset and describes how it can be displayed or downloaded. |
| Editorial and distribution | `status`, `distribution_channel_id`, `published_at` | Reuses the shared status vocabulary and records intended channel and publication time. |
| Audit | `created_at`, `updated_at` | Records lifecycle timestamps. |

Unlike `AIContent`, `AIMedia` has no `selected_for_publish` field. Media is selected by being attached through the `ai_content_media` relationship to a post that is itself selected. Consumers must not infer media selection from a missing boolean.

## Content Source Vocabulary

`ContentSourceType` defines the kinds of records that can seed or contextualize a campaign:

| Type | Meaning |
| --- | --- |
| `product_release` | Product release content. |
| `blog_post_seed` | A seed-blog workflow that generates a new blog post. |
| `blog_post_existing` | An existing blog post. |
| `case_study` | A customer or business case study. |
| `customer_interview` | A customer interview. |
| `event` | A Luma event. |
| `podcast` | A podcast episode. |
| `webinar` | A webinar. |
| `investor_update` | An investor update. |
| `onboarding_guide` | An onboarding guide hosted on the OpenFrame platform. |
| `walkthrough_video` | A per-platform floating demonstration video without a slug or detail page. |
| `what_i_shipped` | An employee check-in hosted on people-hub. |
| `how_i_work` | An employee AI-workflow session hosted on people-hub. |
| `ai_prompt` | A Squawkbox prompt-library entry hosted on people-hub. |
| `faq` | An FAQ question-and-answer pair linked from the FAQ index by category anchor. |
| `design_doc` | An internal design document available through an administrative preview route. |
| `from_scratch` | Campaign content with no source record. |

The comments embedded in the type are operationally significant. They explain whether a source has a public detail page, whether it uses a UUID, and which platform owns the record. Source consumers should use `ContentSourceOption` rather than reconstructing these assumptions from URLs.

### URLInjectionPreference

`URLInjectionPreference` defines how a source URL is exposed by a generated post:

- `none`: do not include or publish a source link.
- `in_post`: write the link into the post body.
- `as_comment`: publish the link as a comment.
- `as_link`: let the post's own link or notification destination open the source.

The preference is currently used by `AIContent`; it is not part of `AIMedia`.

### ContentSourceOption

`ContentSourceOption` is a normalized, picker-friendly representation of a source. It requires an `id`, `type`, and display `title`, while allowing optional `summary`, `url`, `published_at`, `image_url`, and `platform_display_name`.

The identifier accepts `number | string` because events, podcasts, and webinars can use UUID strings. `platform_display_name` is especially important: the content picker is intentionally unscoped, and different platforms can expose records with the same title and summary. A URL cannot reliably distinguish them in development because multiple platforms may resolve to the same local origin.

## End-To-End Data Flow

The following flow shows how the contracts fit together without implying implementation details about the generation service.

```mermaid
flowchart LR
    Picker["Content Source Picker"] --> Option["ContentSourceOption"]
    Option --> Source["CampaignContentSource"]
    Source --> Campaign["MarketingCampaign"]
    Campaign --> Prompt["Generation Settings"]
    Prompt --> Text["AIContent"]
    Prompt --> Asset["AIMedia"]
    Text --> Review["Review and Approval"]
    Asset --> Review
    Review --> Publish["Publication"]
```

## Integration Guidance

### Preserve Nullability

Nullable fields represent valid database states, not necessarily errors. In particular, campaigns may have no source, assets may have no campaign, generation provenance may be unavailable, and publication metadata may be absent before approval.

### Treat Unknown Payloads as Boundary Data

The campaign settings, feedback, selected-account entries, and asset metadata fields intentionally allow unknown values. Consumers should narrow these values in the workflow or feature that owns them and should avoid treating them as stable global schemas.

### Keep Text And Media Selection Semantics Separate

Use `AIContent.selected_for_publish` for text selection. For media, follow the attachment relationship described by `AIMedia`; do not add a local interpretation based on a nonexistent media selection flag.

### Use Shared Media Classification

For media behavior, use the shared media-type utilities named by the source implementation. This avoids duplicating checks for image, video, and Figma export values and keeps classification consistent across features.

### Coordinate Vocabulary Changes

Changes to any union type should be treated as schema changes. Update the corresponding database check constraint, API serializers, generation providers, UI labels, filters, and tests together. This is particularly important for `ContentStatus`, `ContentSourceType`, `MediaProvider`, and `MediaType`.

## Limitations And Non-Responsibilities

The Types Marketing module does not define:

- Generation prompts or provider clients.
- Campaign scheduling or workflow orchestration.
- Validation of provider-specific metadata.
- Persistence queries or database migrations.
- Publication APIs or external platform adapters.
- The detailed shape of selected accounts, settings, strategy data, copy data, image data, video data, or feedback.

Those concerns should remain in their owning feature or service while using these types as the shared persistence boundary.

## Summary

Types Marketing is the canonical type layer for marketing campaign and AI asset records. It aligns TypeScript consumers with the database vocabulary, preserves the distinction between campaign, content, media, and source records, and carries enough provenance and publication metadata for downstream workflows. Its most important invariants are the shared content-status lifecycle, nullable campaign relationships, source-type portability across platforms, and the different publication-selection semantics for text and media.
