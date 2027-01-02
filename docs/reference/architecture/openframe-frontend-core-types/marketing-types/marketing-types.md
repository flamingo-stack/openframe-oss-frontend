# Marketing Types

The Marketing Types module defines the shared TypeScript contracts for campaign planning, AI-generated copy, AI-generated media, and the content records from which campaigns are created. It is supplied by the OpenFrame Frontend Core library and consumed by this repository's web application through the pinned `@flamingo-stack/openframe-frontend-core` artifact.

The module is intentionally data-oriented: its interfaces mirror the marketing database rows and its unions mirror database check-constraint vocabularies. It does not implement generation, publishing, persistence, or media classification.

## Source And Ownership

The definitions are maintained in [`marketing.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/marketing.ts) in the OpenFrame OSS Library. The frontend consumes them from the `@flamingo-stack/openframe-frontend-core` package.

```mermaid
flowchart LR
    Library["OpenFrame OSS Library"] -->|"publishes marketing.ts types"| Artifact["Frontend Core Artifact"]
    Artifact -->|"shared TypeScript contracts"| Frontend["OpenFrame OSS Frontend"]
    Frontend --> Campaigns["Campaign workflows"]
    Frontend --> Content["AI content workflows"]
    Frontend --> Media["AI media workflows"]
```

## Responsibilities

Marketing Types provides four related layers:

- **Campaign records** — campaign identity, lifecycle, goals, source context, generation settings, feedback, and audit timestamps.
- **Content records** — generated text and publication metadata for blogs, channel posts, advertisements, email, and video scripts.
- **Media records** — generated or manually supplied images, videos, and Figma exports, including provider, storage, dimensions, and publication state.
- **Source and vocabulary types** — source-picker options and the finite values used for campaign state, content type, media type, provider, status, and URL placement.

The contracts deliberately preserve nullable database fields. A consumer should not treat a missing source, title, publication URL, generation provider, or storage URL as an exceptional condition without applying product-specific rules.

## Architecture Overview

The module models a campaign-centered graph. A campaign can reference a source and selected destination accounts; generated content and media can point back to the campaign. Media is associated with publishable content externally rather than through a selection flag on `AIMedia`.

```mermaid
flowchart TD
    Source["Content source"] --> Campaign["Marketing campaign"]
    Campaign --> Settings["Generation settings"]
    Campaign --> Text["AI content"]
    Campaign --> Artwork["AI media"]
    Text --> Publication["Publication metadata"]
    Artwork --> Storage["Stored media and thumbnail"]
    Artwork --> Dimensions["Media dimensions"]
    Text --> Channel["Distribution channel"]
    Artwork --> Channel
```

## Campaign Model

### `MarketingCampaign`

`MarketingCampaign` represents a row from `marketing_campaigns`.

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `number` | Persistent campaign identifier. |
| `name` | `string` | Human-readable campaign name. |
| `description` | `string \| null` | Optional campaign description. |
| `start_date` | `string \| null` | Optional campaign start date. The type preserves the serialized database value. |
| `goals` | `string[] \| null` | Optional list of campaign goals. |
| `status` | `CampaignStatus` | Campaign lifecycle state: `draft`, `active`, or `completed`. |
| `content_source` | `CampaignContentSource \| null` | Optional source record or source strategy. |
| `selected_accounts` | `unknown[] \| null` | Accounts and generation selections owned by the marketing hub shape. |
| `settings` | `Record<string, unknown> \| null` | General campaign settings. |
| `strategy_settings` | `Record<string, unknown> \| null` | Strategy-generation settings. |
| `copy_settings` | `Record<string, unknown> \| null` | Copy-generation settings. |
| `image_settings` | `Record<string, unknown> \| null` | Image-generation settings. |
| `video_settings` | `Record<string, unknown> \| null` | Video-generation settings. |
| `details_feedback` | `unknown` | Feedback attached to campaign details. |
| `copy_feedback` | `unknown` | Feedback attached to copy generation. |
| `image_feedback` | `unknown` | Feedback attached to image generation. |
| `video_feedback` | `unknown` | Feedback attached to video generation. |
| `designer_feedback` | `unknown` | Designer feedback. |
| `strategy_feedback` | `unknown` | Strategy feedback. |
| `custom_instructions` | `string \| null` | Editor instructions used to steer copy, image, video, and workflow generation. |
| `ai_effort_score` | `number \| null` | Optional score representing AI effort. |
| `created_by` | `string` | Creating user identifier. |
| `created_at` | `string` | Creation timestamp. |
| `updated_at` | `string` | Last-update timestamp. |

`CampaignContentSource` separates the source kind from the source record. `id` supports both numeric and string identifiers because source entities do not all use the same identifier format. `blog_account_id` is specific to seed-blog campaigns, while `url` supports sources represented by a route or external location.

### Campaign State

`CampaignStatus` is the campaign-level lifecycle union:

- `draft` — campaign preparation is incomplete or not yet running.
- `active` — campaign work is in progress.
- `completed` — campaign work has finished.

This lifecycle is independent of the more detailed `ContentStatus` used by generated content and media.

## AI Content Model

### `AIContent`

`AIContent` represents a row from `ai_content`. It covers generated copy and the information needed to review, select, distribute, and trace that copy.

The `content_type` union identifies the intended output:

- `blog_post`
- `channel_post`
- `ad_copy`
- `email`
- `video_script`

The record can retain both generation provenance and publication provenance. `prompt_used`, `ai_provider`, and `ai_model` describe how the content was generated. `workflow_id` links it to a larger workflow when available. `blog_post_id` supports blog-specific publication. `external_post_id` and `external_post_url` identify a destination outside the frontend.

`selected_for_publish` is the explicit content-selection flag. `distribution_channel_id` identifies the intended channel, while `published_at` records publication time when the record reaches a published state.

### URL Placement

`URLInjectionPreference` describes how a destination URL is handled:

- `none` — no URL is added.
- `in_post` — the URL is written into the generated post.
- `as_comment` — the URL is published as a comment; `external_comment_id` can identify that comment.
- `as_link` — the destination is opened by the post or notification behavior rather than inserted as body copy.

The preference is optional on `AIContent`, preserving compatibility with records that predate URL placement or do not use it.

## AI Media Model

### `AIMedia`

`AIMedia` represents a row from `ai_media`. It supports generated and manually supplied visual assets.

`media_type` distinguishes `image`, `video`, and `figma_export`. Consumers should use the shared media classification utilities rather than comparing the string literal directly. The source comments specifically direct consumers to the `media-type` utility and its `isVideoMedia`, `isImageMedia`, and `MEDIA_TYPE` exports.

`provider` identifies the production system or manual source. Supported provider values include image systems such as `dalle`, `sdxl`, `midjourney`, `flux-*`, `ideogram-*`, `recraft-v3`, and `imagen-4`; video systems such as `veo-*`, `kling-v2.5`, `luma-ray2`, `pixverse-v5`, `mochi-1`, `hailuo`, `wan-2.5`, and `ltx-video`; plus `figma` and `manual`.

The record separates the original asset location (`storage_url`) from the optional preview (`thumbnail_url`). `model_version` and `prompt_used` retain generation provenance. `file_size_bytes` and `dimensions` support display and delivery decisions.

Unlike `AIContent`, `AIMedia` has no `selected_for_publish` field. A media item is selected by being attached to content that is selected, through the external content-media association represented by the marketing system. This distinction prevents consumers from inventing a media-level selection state.

### `MediaDimensions`

`MediaDimensions` stores optional `width`, `height`, and `aspectRatio`. The aspect-ratio value is a display-oriented string such as `16:9`, `9:16`, or `1:1`; it is not modeled as a numeric ratio.

### Shared Media Status

`MediaStatus` is an alias of `ContentStatus`. Consequently, content and media use the same review and publication vocabulary, even though their records have different fields and selection behavior.

## Content Sources

### `ContentSourceType`

`ContentSourceType` identifies where campaign material originates. The supported values cover:

- Product and editorial sources: `product_release`, `blog_post_seed`, `blog_post_existing`, `case_study`, and `faq`.
- Customer and event sources: `customer_interview`, `event`, `podcast`, and `webinar`.
- Company and people sources: `investor_update`, `onboarding_guide`, `what_i_shipped`, `how_i_work`, and `ai_prompt`.
- Product and security sources: `walkthrough_video`, `design_doc`, and `security_advisory`.
- No-source campaigns: `from_scratch`.

The inline descriptions in the source contract are important operational context. For example, event, podcast, and webinar identifiers may be UUID strings; walkthrough videos are platform-level floating demos without a detail page; and security advisories represent published OpenSec stories.

### `ContentSourceOption`

`ContentSourceOption` is the normalized shape used by a content picker. It supports heterogeneous source entities through `id: number | string` and provides a common presentation surface:

- `type` identifies the source kind.
- `title` is the required display title.
- `summary`, `url`, `published_at`, and `image_url` are optional presentation and navigation data.
- `platform_display_name` identifies the platform that owns the source row.

The platform display name is significant because the picker is intentionally unscoped. Two per-platform walkthrough videos can share a title and summary, and development URLs may resolve to the same local origin; the owning platform can therefore be the only reliable differentiator.

## Lifecycle And Data Flow

The following flow shows how the contracts relate to a typical campaign lifecycle. The module does not perform these transitions; it provides the types used to represent their inputs and outputs.

```mermaid
flowchart TD
    Create["Create campaign"] --> Source["Choose or omit content source"]
    Source --> Configure["Configure strategy, copy, image, and video settings"]
    Configure --> Generate["Generate content or media"]
    Generate --> Review{{"Review status"}}
    Review -->|"revision_requested"| Generate
    Review -->|"approved"| Select["Select content for publishing"]
    Select --> Publish["Publish to distribution channel"]
    Publish --> Complete["Record publication identifiers and timestamps"]
    Review -->|"rejected"| Reject["Keep rejected artifact"]
```

`ContentStatus` supports the artifact-level states `generating`, `draft`, `pending_review`, `pending_approval`, `approved`, `rejected`, `revision_requested`, and `published`. The sequence is not enforced by the type system, so workflow code must enforce valid transitions and determine which states are available for a particular content or media flow.

## Integration Guidance

### Nullability And Unknown Fields

- Check nullable fields before rendering or sending them to an external API.
- Treat `Record<string, unknown>` and `unknown` fields as extension points, not as known schemas.
- Avoid narrowing `selected_accounts` or feedback fields without consulting the owning marketing workflow shape.
- Preserve serialized timestamp strings unless the consuming layer explicitly converts them to date objects.

### Content And Media Association

- Use `AIContent.selected_for_publish` for content selection.
- Do not add or infer a media selection flag from `AIMedia`.
- Use `campaign_id` to group artifacts with a campaign when it is non-null.
- Use `distribution_channel_id` to distinguish intended destinations from the campaign itself.

### Provider And Type Handling

- Handle provider values as an allowlisted union and provide a safe fallback for newly added providers.
- Use media classification utilities for image/video decisions as directed by the source contract.
- Treat `figma_export` as a distinct media type even when its output is eventually rendered as an image.
- Keep `MediaDimensions` optional because not every asset has dimensions at the time it is first recorded.

### Source Picker Handling

- Keep `ContentSourceOption.id` as `number | string`; coercing all IDs to numbers can corrupt UUID-based sources.
- Display `platform_display_name` wherever source rows from multiple platforms can collide.
- Do not assume every source has a public detail page. Some source types are route-only, platform-home links, previews, or internal records.

## Contract Summary

| Area | Primary contracts | Key invariant |
| --- | --- | --- |
| Campaigns | `MarketingCampaign`, `CampaignContentSource`, `CampaignStatus` | Campaign state is separate from artifact review state. |
| Text generation | `AIContent`, `ContentType`, `ContentStatus` | Content can be selected for publishing independently of media. |
| Media generation | `AIMedia`, `MediaDimensions`, `MediaProvider`, `MediaStatus` | Media selection is represented by attachment to selected content, not a media flag. |
| Source selection | `ContentSourceType`, `ContentSourceOption` | Source IDs may be numeric or UUID strings, and platform ownership matters. |
| Link placement | `URLInjectionPreference` | URL handling can be absent, inline, comment-based, or link-based. |

## Maintenance Notes

The module is a schema-facing contract. When the marketing tables add or remove a check-constraint value, the corresponding union should be updated in the same change. When a column changes nullability or representation, update the interface rather than hiding the change behind a broad type. Changes to the source vocabulary should also be reflected in picker and routing behavior, especially for sources whose links are platform-specific or preview-only.

For the authoritative field comments and current union members, refer to the [Marketing Types source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/marketing.ts).
