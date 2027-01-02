# Layout Steps

Layout Steps is the dependency-free responsive breakpoint contract for OpenFrame frontend core. It is consumed by Tailwind configuration and runtime responsive utilities.

Source: [layout-steps.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/styles/layout-steps.ts)

## Breakpoint Table

`LAYOUT_STEPS` keeps a viewport threshold and a content-area threshold together:

| Step | Viewport | Content |
| --- | ---: | ---: |
| `sm` | 640 px | 640 px |
| `md` | 800 px | 720 px |
| `lg` | 1280 px | 1024 px |
| `xl` | 1440 px | 1216 px |
| `2xl` | 1536 px | 1312 px |

Viewport widths describe the browser window. Content widths account for navigation or other persistent chrome. This prevents CSS and JavaScript consumers from maintaining separate breakpoint tables.

## Drag-and-Drop Policy

`DRAG_AND_DROP_MEDIA` requires a fine pointer, hover support, and a viewport of at least the `md` viewport threshold. The current query is `(pointer: fine) and (hover: hover) and (min-width: 800px)`. It is used by drag capability hooks and the `can-drag:` and `no-drag:` variants.

```mermaid
flowchart TD
    Request["Drag Reordering"] --> Pointer{{"Fine Pointer?"}}
    Pointer -->|"No"| Disabled["Disable Drag"]
    Pointer -->|"Yes"| Hover{{"Hover Supported?"}}
    Hover -->|"No"| Disabled
    Hover -->|"Yes"| Width{{"At Least md?"}}
    Width -->|"No"| Disabled
    Width -->|"Yes"| Enabled["Enable Drag"]
```

## Maintenance Guidance

Keep the module import-free because Tailwind configuration reads it directly. Change named values here instead of duplicating pixel literals in consuming code. When changing a step, review generated CSS, content-area layouts, runtime hooks, and drag behavior at the boundary around 800 pixels.
