# Renderers

The Renderers module provides the playback boundary for MeshCentral session recordings. It adapts the recording player's protocol payloads to two caller-owned presentation surfaces:

- `DesktopRecordingRenderer` decodes protocol-2 desktop or KVM frames and paints JPEG tiles onto an HTML canvas.
- `TerminalRecordingRenderer` replays protocol-1 terminal bytes into an xterm terminal.

Both classes implement the `RecordingRenderer` contract. The recording player can therefore reset, feed, await, and dispose either renderer without knowing whether it is driving a desktop canvas or a terminal emulator.

Source: [`apps/web/src/lib/meshcentral/recording/renderers.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/meshcentral/recording/renderers.ts).

## Module Position

Renderers is a child of the MeshCentral recording subsystem. It consumes the recording types and seeking data structures, uses the existing MeshDesktop decoder for desktop streams, and receives an xterm `Terminal` instance from its caller for terminal streams. Segment loading and record stitching remain outside this module.

```mermaid
flowchart LR
    Player["Recording Player"] --> Contract["RecordingRenderer Contract"]
    Contract --> Desktop["DesktopRecordingRenderer"]
    Contract --> Terminal["TerminalRecordingRenderer"]
    Desktop --> MeshDesktop["MeshDesktop Render-Only Decoder"]
    Desktop --> Canvas["HTML Canvas"]
    Terminal --> Xterm["Caller-Owned xterm Terminal"]
    Seek["SeekFrame and SeekTile"] --> Desktop
    Bytes["Protocol Payload Bytes"] --> Desktop
    Bytes --> Terminal
```

## Responsibilities And Boundaries

### Responsibilities

- Provide a common lifecycle for replay renderers: `reset`, `feed`, `waitForIdle`, and `dispose`.
- Replay desktop protocol bytes through the same `MeshDesktop` decoder used by the live viewer.
- Support fast desktop seeking by decoding all tiles in a seek frame before replacing the visible canvas image.
- Replay raw terminal bytes without interpreting or transforming them.
- Prevent stale asynchronous desktop work from drawing after a later seek or disposal.
- Keep ownership explicit: the desktop renderer owns its internal `MeshDesktop` instance, while the caller owns the canvas and terminal objects passed to the constructors.

### Non-Responsibilities

- The module does not load recording files, stitch segments, or choose seek positions.
- It does not establish a live relay or send input to a remote machine.
- It does not create or dispose the caller's xterm terminal.
- It does not define the recording wire formats; those are represented by the recording types and decoded by `MeshDesktop` for desktop payloads.

## Core Components

### Desktop Recording Renderer

`DesktopRecordingRenderer` implements the desktop playback path.

#### Construction And Reset

The constructor accepts an `HTMLCanvasElement`, but it does not attach a live interactive viewer. `reset()` performs a complete decoder replacement:

1. Increment the generation counter.
2. Detach the previous `MeshDesktop`, if one exists.
3. Create a fresh `MeshDesktop` instance.
4. Attach it with `attachRenderOnly(canvas)`.

The fresh decoder is important for seeks. It clears accumulated partial protocol data, queued tiles, display state, and other decoder state that could otherwise leak from the previous replay position. Render-only attachment also avoids mouse and keyboard listeners.

#### Incremental Replay

`feed(data)` forwards bytes to `MeshDesktop.onBinaryFrame`. The call is intentionally fire-and-forget because the decoder accepts a stream of binary chunks and performs tile decoding asynchronously.

`waitForIdle()` delegates to `MeshDesktop.waitForIdle()`. That method waits for queued tile decodes and drawing work to drain, while retaining a timeout safeguard in the decoder. If no decoder is active, the renderer resolves immediately.

#### Fast Frame Painting

`paint(frame)` handles a `SeekFrame` directly instead of replaying every preceding tile through the decoder:

1. Verify that `createImageBitmap` is available.
2. Verify that the canvas has a 2D context.
3. Reset the decoder and capture the current generation.
4. Decode the frame's JPEG tiles concurrently, with at most eight workers.
5. Abort silently if another reset started while decoding.
6. Reject the paint if any tile failed to decode.
7. Set the canvas dimensions, which clears the old image.
8. Draw each bitmap at its tile coordinates in source order.
9. Close every successfully created `ImageBitmap` in a `finally` block.

The renderer decodes every tile before clearing the canvas. This preserves the previous complete picture while the replacement frame is being prepared and avoids displaying a partially painted seek result. A failed tile is treated as a failed frame rather than leaving a hole over stale canvas content.

#### Generation-Based Cancellation

The `generation` counter protects against an asynchronous paint racing with a new seek. Every reset and disposal increments it. A `paint()` operation compares its captured generation with the current value after decoding; if they differ, it discards the decoded result. This is cooperative cancellation: the browser decode work may finish, but obsolete pixels are never drawn.

#### Disposal

`dispose()` invalidates all in-flight paints, detaches the decoder, and removes the internal decoder reference. Detaching also stops queued decoder work and releases the render-only association with the canvas.

### Terminal Recording Renderer

`TerminalRecordingRenderer` implements the terminal playback path around a caller-provided xterm `Terminal`.

- `reset()` calls `terminal.reset()` to return the terminal emulator to its initial state.
- `feed(data)` passes raw `Uint8Array` payloads directly to `terminal.write(data)`.
- `waitForIdle()` writes an empty byte array with a completion callback, resolving when xterm has processed all writes queued before that callback.
- `dispose()` does nothing because the page component owns the terminal lifecycle.

The caller is expected to create the terminal with input disabled, so replayed recording bytes cannot become interactive input. The renderer does not add event listeners and does not attempt to interpret terminal escape sequences itself.

## Data Model And Contract

The shared `RecordingRenderer` interface defines the operations expected by the recording player:

| Operation | Purpose | Desktop Behavior | Terminal Behavior |
| --- | --- | --- | --- |
| `reset()` | Start replay from a clean renderer state | Replaces `MeshDesktop` and reattaches it render-only | Resets xterm state |
| `feed(data)` | Supply protocol bytes | Sends bytes to `MeshDesktop.onBinaryFrame` | Writes bytes to xterm |
| `waitForIdle()` | Wait for currently queued rendering work | Waits for decoder queues and draws | Waits for xterm's write callback |
| `paint(frame)` | Optional fast seek rendering | Decodes and paints a complete `SeekFrame` | Not implemented |
| `dispose()` | End renderer use | Detaches and clears decoder | Leaves caller-owned terminal untouched |

A `SeekFrame` contains a canvas width, a canvas height, and an ordered list of `SeekTile` values. Each `SeekTile` supplies an `(x, y)` destination and a JPEG byte view. The desktop renderer preserves that order when placing decoded bitmaps on the canvas.

## Rendering Flows

### Desktop Stream Replay

```mermaid
sequenceDiagram
    participant Player as "Recording Player"
    participant Renderer as "Desktop Renderer"
    participant Decoder as "MeshDesktop"
    participant Canvas as "Canvas"

    Player->>Renderer: "reset()"
    Renderer->>Decoder: "detach previous instance"
    Renderer->>Decoder: "create and attach render-only"
    Player->>Renderer: "feed(binary payload)"
    Renderer->>Decoder: "onBinaryFrame(payload)"
    Decoder-->>Canvas: "decode and draw protocol-2 tiles"
    Player->>Renderer: "waitForIdle()"
    Renderer->>Decoder: "waitForIdle()"
    Decoder-->>Renderer: "queued work drained or timeout"
```

`MeshDesktop` handles protocol framing, including fragmented input and jumbo frames, screen-size commands, JPEG tile queuing, bounded decode concurrency, and drawing. The Renderers module deliberately reuses that decoder rather than duplicating protocol parsing.

### Desktop Fast Seek

```mermaid
flowchart TD
    Start["SeekFrame arrives"] --> Check["Check ImageBitmap and 2D context"]
    Check --> Reset["Reset decoder and capture generation"]
    Reset --> Decode["Decode JPEG tiles with up to eight workers"]
    Decode --> Generation{"Generation still current?"}
    Generation -->|"No"| Discard["Discard obsolete result"]
    Generation -->|"Yes"| Complete{"Every tile decoded?"}
    Complete -->|"No"| Fail["Reject paint and keep old canvas"]
    Complete -->|"Yes"| Resize["Set canvas width and height"]
    Resize --> Draw["Draw tiles in frame order"]
    Draw --> Close["Close ImageBitmap resources"]
    Discard --> Close
```

### Terminal Replay

```mermaid
flowchart LR
    Record["Protocol-1 terminal bytes"] --> Feed["TerminalRecordingRenderer.feed"]
    Feed --> Write["xterm Terminal.write"]
    Write --> Screen["Caller-owned terminal display"]
    Screen --> Idle["Empty write callback signals idle"]
```

## Concurrency And Resource Safety

The desktop renderer has two separate concurrency controls:

1. `decodeTiles` limits direct fast-seek image decoding to eight concurrent workers. Workers claim tile indexes from a shared counter and store results at their original indexes, preserving placement order despite completion order.
2. `MeshDesktop` manages incremental stream decoding separately. Its decoder owns the stream tile queue and its own bounded decode pipeline; `waitForIdle()` observes that pipeline rather than the fast-seek worker pool.

Resource cleanup is explicit. Every non-null bitmap produced by a fast seek is closed after drawing or cancellation. A reset detaches the old `MeshDesktop`, and disposal both invalidates the generation and detaches the decoder. Terminal disposal intentionally does not call an xterm cleanup method because the terminal belongs to the page component.

## Error And Cancellation Behavior

| Condition | Result |
| --- | --- |
| `createImageBitmap` is unavailable | `paint()` rejects immediately |
| Canvas has no 2D context | `paint()` rejects immediately |
| A tile cannot be decoded | `paint()` rejects after decoding completes; the old image is not replaced |
| A newer reset occurs during tile decoding | The older paint returns without drawing |
| Decoder has no active desktop instance | `waitForIdle()` resolves immediately |
| Stream decoder encounters malformed or incomplete input | `MeshDesktop` buffers incomplete data or drops invalid alignment according to its decoder behavior |
| Terminal receives bytes | xterm receives them unchanged |
| Terminal renderer is disposed | No terminal action occurs |

## Integration Guidance

Use `DesktopRecordingRenderer` when the recording contains MeshCentral protocol-2 desktop data and the presentation surface is a canvas. Use `TerminalRecordingRenderer` for protocol-1 terminal data and pass the terminal instance that the surrounding page already created.

A typical player lifecycle is:

1. Construct the renderer with the target canvas or terminal.
2. Call `reset()` when starting a recording or seeking to a new replay origin.
3. Feed recorded payload chunks through `feed()`.
4. Await `waitForIdle()` before treating incremental rendering as caught up.
5. Prefer `paint()` for a complete desktop seek frame when the interface provides one.
6. Call `dispose()` when the player is permanently unmounted.

Do not attach a live `MeshDesktop` input surface through this module. The desktop renderer intentionally uses `attachRenderOnly`, makes no `setSender` call, and therefore cannot send remote input. Likewise, do not dispose the terminal from `TerminalRecordingRenderer`; its caller retains ownership.

## Performance Characteristics

- Fast desktop seeks decode no more than eight JPEG tiles at once.
- Incremental desktop replay uses the decoder's own bounded tile queue and decode pipeline.
- Tile results are indexed by source position, so asynchronous completion does not change visual placement.
- The canvas is cleared only after a complete replacement frame is available.
- Terminal replay forwards `Uint8Array` values directly, avoiding a string conversion or a second byte buffer.
- Desktop idle polling is performed by `MeshDesktop`, which uses timer polling rather than relying on animation frames that may stop in a hidden tab.

## Maintenance Considerations

Changes to the `RecordingRenderer` interface affect both implementations and the recording player. Changes to `SeekFrame` or `SeekTile` must preserve the assumptions in `paint()`: tile coordinates identify canvas destinations and `jpeg` contains image bytes suitable for a JPEG `Blob`.

Desktop protocol changes should normally be implemented in `MeshDesktop`, because both live viewing and recording playback depend on its parser and tile pipeline. Keep the renderer focused on lifecycle orchestration, fast-seek composition, cancellation, and ownership boundaries.

When modifying asynchronous desktop painting, preserve these invariants:

- A stale generation must never draw.
- A failed tile must not produce a partially replaced frame.
- Every created `ImageBitmap` must be closed.
- A reset must detach the old decoder before using the new one.
- Render-only playback must not register input handlers or send commands.

## Related Source Components

The module's direct type and decoder dependencies are defined alongside the recording subsystem:

- `RecordingRenderer` supplies the shared lifecycle contract.
- `SeekFrame` and `SeekTile` describe complete fast-seek frames and their JPEG tiles.
- `MeshDesktop` supplies protocol-2 parsing, buffering, tile decoding, and render-only canvas attachment.
- `Terminal` is supplied by the xterm dependency and remains owned by the caller.

For the authoritative implementation, see the [Renderers source file](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/meshcentral/recording/renderers.ts).
