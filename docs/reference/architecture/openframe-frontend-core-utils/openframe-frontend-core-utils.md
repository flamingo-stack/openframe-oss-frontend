# Openframe Frontend Core Utils

## Purpose

Openframe Frontend Core Utils is the shared utility layer for OpenFrame frontend applications. It centralizes reusable, mostly pure logic for:

- Chat processing, navigation, attachments, citations, tools, and ticket interactions.
- Device, customer, incident, settings, software, and user workflows.
- URL construction, routing, search parameters, storage, and browser behavior.
- Date, formatting, validation, media, platform, accessibility, and design-system concerns.
- Shared frontend-core functionality supplied through `@flamingo-stack/openframe-frontend-core`.

The module is primarily located at `openframe-oss-lib/openframe-frontend-core/src/utils` and is represented in the broader application structure by utility modules under `apps/web`. It contains 865 indexed components, making it the main cross-cutting utility boundary for the frontend.

## Architecture Overview

Openframe Frontend Core Utils sits between application features, shared frontend-core contracts, browser APIs, and backend-facing data models. Most utilities transform plain values and return normalized data, display metadata, URLs, or behavioral decisions without owning network requests or page rendering.

```mermaid
flowchart TD
    AppFeatures["OpenFrame Application Features"] --> DomainUtils["Domain Utilities"]
    AppFeatures --> ChatUtils["Chat Utilities"]
    AppFeatures --> CoreUtils["Frontend Core Utilities"]
    DomainUtils --> NormalizedData["Normalized Data and UI Decisions"]
    ChatUtils --> ChatState["Chat State and Message Processing"]
    CoreUtils --> SharedContracts["Shared Types and Contracts"]
    CoreUtils --> Browser["Browser and Platform APIs"]
    NormalizedData --> AppFeatures
    ChatState --> AppFeatures
    SharedContracts --> CoreUtils
    Browser --> CoreUtils
```

## Module Structure

The indexed structure is organized into several functional areas:

- **`chat-utils`** — the largest area, covering activity layout, attachments, citations, conversation storage, navigation, message processing, tool calls, turns, tickets, and chat-specific UI helpers.
- **Application domain utilities** — utilities for customers, devices, incidents, logs, settings, software actions, tickets, users, and setup flows.
- **Frontend-core utilities** — reusable helpers for application configuration, dates, formatting, Markdown, media, platform identity, storage, URLs, validation, and accessibility.
- **Supporting packages** — related scripts, assets, configuration, hooks, contexts, schemas, styles, types, NATS integration, and chat-protocol contracts.

```mermaid
flowchart LR
    Domain["Domain Utilities"] --> Customers["Customers and Users"]
    Domain --> Devices["Devices and Software"]
    Domain --> Incidents["Incidents and Logs"]
    Domain --> Settings["Settings and Tickets"]
    Chat["Chat Utilities"] --> ChatProtocol["Chat Protocol"]
    Chat --> ChatHooks["Chat Hooks and State"]
    Chat --> ChatPresentation["Chat Presentation"]
    Core["Frontend Core Utilities"] --> Formatting["Formatting and Dates"]
    Core --> Navigation["Navigation and URL Safety"]
    Core --> Storage["Storage and Persistence"]
    Core --> Media["Media and Platform Helpers"]
    Customers --> Consumers["Frontend Consumers"]
    Devices --> Consumers
    Incidents --> Consumers
    Settings --> Consumers
    ChatPresentation --> Consumers
    Formatting --> Consumers
    Navigation --> Consumers
    Storage --> Consumers
    Media --> Consumers
```

## Core Components Documentation

The following component documentation provides detailed references for the principal utility areas:

### Application Utility Components

- [Devices Utils Core](devices-utils-core/devices-utils-core.md)
  - [Action and Tool Availability](devices-utils-core/action_and_tool_availability/action_and_tool_availability.md)
  - [Command and Installer Construction](devices-utils-core/command_and_installer_construction/command_and_installer_construction.md)
  - [Menu and Search Presentation](devices-utils-core/menu_and_search_presentation/menu_and_search_presentation.md)
  - [Device Metadata and List Presentation](devices-utils-core/device_metadata_and_list_presentation/device_metadata_and_list_presentation.md)
  - [Installer-Link Delivery](devices-utils-core/installer_link_delivery/installer_link_delivery.md)
- **Customers Utils** — customer view-model normalization, form mapping, and write-payload construction.
- **Incidents Utils** — Relay incident normalization, detail mapping, and status-transition helpers.
- **Settings Utils** — access grants, API-key scope, default access, customer labels, and lifecycle presentation.
- **Tickets Utils** — query keys, filter mapping, GraphQL response handling, optimistic board updates, and ticket statistics.
- **Users Utils** — device presentation, primary-user labels, mutation refusal copy, and phone-field projection.

### Chat and Interaction Components

- **Chat Utils** — message processing, conversation history, attachments, citations, navigation, entity cards, tool calls, ticket receipts, and thread presentation.
- **Chat Hooks** — attachment workflows, navigation, NATS and SSE adapters, composer state, storage, and unified chat behavior.
- **Chat Types** — API, message, processing, network, entity, component, and unified-chat-state contracts.
- **Chat Protocol** — wire-level chat messages and streaming contracts.
- **Same Page Hash Nav** — hash resolution, history synchronization, and offset-aware scrolling.
- **Search Params** — typed URL parsing, serialization, defaults, omission rules, and pagination helpers.

### Shared Frontend-Core Components

- **Common Utils** — asynchronous control flow, string and object helpers, numeric normalization, error messages, JSON-LD serialization, and class composition.
- **Format Utils** — dates, times, durations, numbers, currencies, names, URLs, and text presentation.
- **Date Utils and Date Formatters** — consistent relative-time and calendar-date rendering.
- **Markdown Heading ID, Markdown Fences, Markdown Link, and Markdown To Plain** — Markdown analysis, stable anchors, link editing, and reader-facing text extraction.
- **Platform Identity and Platform Config** — platform names, descriptions, colors, themes, icons, and selector metadata.
- **Image Proxy and Media Type** — image URL policy, SVG detection, media classification, and responsive image behavior.
- **Local Storage Adapter and Storage Event** — guarded browser storage access and local-storage update contracts.
- **URL Safety, URL Fix, Query String, and Path Pattern** — safe URL handling, path joining, query serialization, and pathname matching.
- **Validation Utils and Humanity Signals** — domain validation and shared public-form bot-detection signals.
- **Accessibility and Browser Interaction Utilities** — focus return, menu keyboard navigation, tab traversal, drag behavior, scroll-parent discovery, and fullscreen control.

## Design Principles

Openframe Frontend Core Utils follows several consistent architectural principles:

1. **Pure transformation boundaries:** Most utilities accept plain values and return normalized values, display data, or decisions.
2. **Shared contracts:** URL, chat, ticket, platform, media, and storage behavior is defined once and reused by multiple features.
3. **Defensive handling:** Unknown enum values, malformed URLs, missing records, unavailable browser APIs, and partial backend responses are handled explicitly.
4. **Framework separation:** Server-safe utilities avoid React and browser dependencies where possible, while browser-specific helpers isolate DOM and Web API behavior.
5. **Presentation consistency:** Formatting, labels, status colors, icons, and accessibility behavior are centralized rather than reimplemented in individual pages.