# Authors

## Purpose

The Authors module provides reusable author-profile and authorship presentation components for OpenFrame content surfaces. It is implemented in the `@flamingo-stack/openframe-frontend-core` artifact and consumed by OpenFrame OSS Frontend.

The module contains two core components:

- **Author Detail View** — presents an author's profile, including identity, role, biography, avatar, social links, and host-supplied published content.
- **Article Author Byline** — presents authorship metadata on article-shaped pages, including the author's avatar, name, optional link, publication date, job title, and biography.

Both components are presentation-focused. Their host supplies author data, routing, and content, while the components handle consistent layout, formatting, loading states, and shared UI composition.

## Architecture Overview

```mermaid
flowchart TD
    HostApplication["OpenFrame OSS Frontend"] --> Authors["Authors Module"]
    Authors --> AuthorDetail["Author Detail View"]
    Authors --> ArticleByline["Article Author Byline"]
    HostApplication --> AuthorProfile["AuthorProfile Data"]
    AuthorProfile --> AuthorDetail
    HostApplication --> ArticleData["Article and Author Data"]
    ArticleData --> ArticleByline
    AuthorDetail --> SharedPrimitives["Shared Layout, Avatar, Links, and Social Primitives"]
    ArticleByline --> SharedPrimitives
```

The module does not fetch author records or persist author information. The consuming application owns data loading and navigation, while the shared frontend-core components provide the presentation boundary.

## Component Responsibilities

### Author Detail View

Author Detail View is a reusable profile shell for an author's page. It provides:

- Breadcrumb context and page identity.
- Author name, role, company, and biography presentation.
- Avatar rendering through the shared image-proxy behavior.
- Accessible social-link buttons.
- A content slot for published material or other host-defined sections.

The host supplies an `AuthorProfile`; the view does not perform author lookup, routing, or content loading.

### Article Author Byline

Article Author Byline standardizes authorship metadata on article detail pages. It provides:

- Author avatar and name.
- Optional navigation to the author's page.
- Publication date.
- Job title and biography.
- Responsive card presentation.
- A loading skeleton for unresolved author data.

The component does not fetch author data or own application configuration. Host-specific fallback content and navigation targets remain caller-controlled.

## Core Components Documentation

| Component | Role | Core Artifact |
| --- | --- | --- |
| Author Detail View | Author profile shell and published-content slot | `@flamingo-stack/openframe-frontend-core` |
| Article Author Byline | Article authorship metadata and loading presentation | `@flamingo-stack/openframe-frontend-core` |

For detailed behavior, contracts, and implementation notes, refer to the component documentation for **Author Detail View** and **Article Author Byline** in the OpenFrame Frontend Core documentation set.

## Repository Context

The Authors module is part of the shared components area:

```text
openframe-oss-lib/openframe-frontend-core/src/components/authors
```

Its two components are consumed by this repository through the pinned `@flamingo-stack/openframe-frontend-core` dependency.