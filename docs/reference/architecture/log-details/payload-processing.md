# Payload Processing

The Payload Processing module prepares log payloads for the Log Details page. Its single exported function, `splitLogDetails`, parses the serialized `details` field of a log entry, identifies script-run input when it is present, and returns a stable presentation model for the page's Input and Output panels.

The module is intentionally narrow: it does not fetch logs, mutate the source log entry, rename backend fields, or render JSON. It converts backend-shaped data into the smallest structure needed by the surrounding Log Details UI.

For the broader page flow, see [Log Details](log-details.md). The upstream retrieval step is documented in [Data Retrieval](data-retrieval.md).

## Module Location

- **Source file:** `apps/web/src/app/(app)/log-details/utils/split-log-details.ts`
- **Primary export:** `splitLogDetails`
- **Primary result type:** `LogPayloadSections`
- **Consumed domain type:** `LogEntry`, imported from the Logs Page types

[View the source file on GitHub](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/log-details/utils/split-log-details.ts).

## Responsibilities

Payload Processing has four responsibilities:

1. **Provide a presentation contract.** `LogPayloadSections` describes an optional `input`, an `output`, and the title to use for the output section.
2. **Parse serialized details.** A non-empty `log.details` value is parsed as JSON.
3. **Separate script input.** When `details.result.input` exists, that value becomes the `input` section and the remaining result fields stay under `output.result`.
4. **Guarantee visible content.** Missing details, malformed JSON, and non-object payloads still produce an output value suitable for the details panel.

It deliberately leaves backend key names and nesting intact. In particular, it does not flatten `error`, `additional_info`, or other fields that accompany `result`.

## Architecture Overview

Payload Processing sits between log retrieval and JSON presentation. Retrieval supplies a `LogEntry`; this module normalizes the payload shape; the presentation layer can then decide how to display the returned values.

```mermaid
flowchart LR
    Retrieval["Data Retrieval"] --> LogEntry["LogEntry"]
    LogEntry --> Splitter["splitLogDetails"]
    Splitter --> Sections["LogPayloadSections"]
    Sections --> InputPanel["Input Panel"]
    Sections --> OutputPanel["Output or Details Panel"]
    Sections --> JsonView["JSON Presentation"]
```

The module has no network, storage, or framework dependency. Its only application-level dependency is the `LogEntry` type used to read identifying fields and the serialized `details` value.

## Public Contract

### `LogPayloadSections`

`LogPayloadSections` is the output contract:

| Property | Type | Meaning |
| --- | --- | --- |
| `input` | `unknown` and optional | The value from `details.result.input` when the payload represents a script run with an input. |
| `output` | `unknown` | The remaining payload, parsed payload, or fallback identifying object. |
| `outputTitle` | `Output` or `Details` | Selects the label for the secondary panel. |

The use of `unknown` is deliberate. Log payloads originate outside this utility and can contain arbitrary JSON values, including primitives, arrays, nested objects, and null values. Downstream presentation code must inspect or render the value without assuming a particular schema.

### `LogOutputTitle`

`LogOutputTitle` restricts the output heading to two supported states:

- `Output`: used when a separate input value was extracted.
- `Details`: used when the payload remains a single generic details block.

## Processing Flow

The function evaluates inputs in a fixed order. The first matching condition determines the result.

```mermaid
flowchart TD
    Start["Receive LogEntry"] --> HasDetails{{"Has details string?"}}
    HasDetails -->|"No"| Missing["Build fallback details"]
    HasDetails -->|"Yes"| Parse["Parse JSON"]
    Parse --> Parseable{{"JSON parses?"}}
    Parseable -->|"No"| Malformed["Build fallback with rawDetails"]
    Parseable -->|"Yes"| ObjectShape{{"Is result.input present?"}}
    ObjectShape -->|"No"| Generic["Return parsed value as Details"]
    ObjectShape -->|"Yes"| Extract["Extract input and preserve remaining payload"]
    Missing --> Details["Return Details section"]
    Malformed --> Details
    Generic --> Details
    Extract --> Output["Return Input and Output sections"]
```

## Detailed Behavior

### Missing Details

When `log.details` is absent or an empty string, the function does not attempt to parse it. It returns:

- no `input` property,
- `outputTitle: 'Details'`, and
- a fallback object containing identifying fields from the log entry.

The fallback includes `toolEventId`, `eventType`, `toolType`, `severity`, `userId`, `deviceId`, `timestamp`, `ingestDay`, and `message`. This ensures the details view has meaningful content instead of an empty panel.

### Malformed JSON

If `log.details` is present but `JSON.parse` throws, the function returns the same identifying fallback and adds the original serialized value as `rawDetails`. This preserves the data for inspection while keeping malformed input from escaping as an exception.

### Valid JSON Without Script Input

A successfully parsed value is returned unchanged when any of the following applies:

- the parsed value is not a non-null object,
- the parsed value is an array,
- `result` is missing,
- `result` is not a non-null object, or
- the `input` key is not present in `result`.

The output title remains `Details`. This path supports generic events, Fleet audit records, MeshCentral records, and older script records that do not contain the newer nested input field.

### Script Input Extraction

When the parsed payload has an object-valued `result` with an `input` key, the function uses object destructuring to remove `input` from the result. It then:

1. returns the extracted value as `input`,
2. copies the original top-level payload into a new output object,
3. replaces `output.result` with the result object that no longer contains `input`, and
4. deletes `output.result` if no result fields remain.

All other top-level fields remain in place. Fields such as `error` and `additional_info` are not renamed, flattened, or discarded. The output title becomes `Output`.

## Data Transformation Examples

The following examples describe the shape transformation without depending on a specific backend event.

### Script Run With Input

```json
{
  "result": {
    "input": {
      "command": "hostname"
    },
    "stdout": "device-01"
  },
  "additional_info": {
    "durationMs": 42
  }
}
```

The returned sections are conceptually:

```json
{
  "input": {
    "command": "hostname"
  },
  "output": {
    "result": {
      "stdout": "device-01"
    },
    "additional_info": {
      "durationMs": 42
    }
  },
  "outputTitle": "Output"
}
```

### Generic Details Payload

```json
{
  "event": "device_connected",
  "metadata": {
    "transport": "meshcentral"
  }
}
```

Because there is no `result.input`, the complete parsed object is returned as `output` and the title is `Details`.

### Invalid Serialized Details

For a raw value such as `not-json`, the output is a fallback object containing the log identity fields and:

```json
{
  "rawDetails": "not-json"
}
```

This behavior makes parsing failures visible without making the Log Details page fail.

## Component Interaction

The module is a pure transformation boundary in the page's data path. The following sequence shows the expected interaction between neighboring concerns.

```mermaid
sequenceDiagram
    participant Query as "Data Retrieval"
    participant Page as "Log Details Page"
    participant Payload as "Payload Processing"
    participant View as "JSON Presentation"
    Query->>Page: "Provide LogEntry"
    Page->>Payload: "Call splitLogDetails(log)"
    Payload-->>Page: "Return LogPayloadSections"
    Page->>View: "Render input and output values"
    View-->>Page: "Display structured or fallback content"
```

The utility does not call the retrieval layer or the presentation layer. The page composes those concerns by passing the retrieved log into `splitLogDetails` and forwarding the returned values to its view components.

## Invariants And Design Decisions

### Original Payload Shape Is Preserved

Except for removing `result.input` in the split case, the backend payload stays structurally intact. This is important for diagnostics because operators can see backend fields in the same nesting used by the service that produced the log.

### Input Presence Is Key-Based

The split decision checks whether `input` is an own-level key in an object-valued `result`. It does not require the value to be a string or object. Values such as `null`, `false`, or an array are still valid inputs because the contract intentionally accepts `unknown`.

### Empty Result Objects Are Removed

If `result` contains only `input`, the output object omits `result` rather than displaying an empty object. This avoids presenting a redundant empty result block while preserving all other top-level fields.

### Fallback Data Is Identifying, Not Synthetic Payload Data

The fallback object is assembled from fields already present on the `LogEntry`. It does not invent a parsed payload or infer missing values. The optional `rawDetails` field is included only when parsing was attempted and failed.

### The Source Log Is Not Mutated

The function creates a new output object before removing the extracted input from the result representation. Consumers can continue to use the original `LogEntry` without observing changes made by payload preparation.

## Complexity And Runtime Characteristics

- **Time complexity:** `O(n)` in the size of the serialized details and copied object fields. JSON parsing dominates the normal path.
- **Space complexity:** `O(n)` for the parsed value and the copied output object in the split path.
- **Failure mode:** malformed JSON is converted into a fallback result rather than thrown.
- **Side effects:** none. The function performs no I/O and does not modify its argument.

## Maintenance Guidance

When extending this module:

1. Keep `LogPayloadSections` compatible with the presentation layer unless the page contract changes intentionally.
2. Preserve unknown backend fields rather than introducing field-specific flattening.
3. Add a fallback path for new parsing or shape assumptions so a single malformed event cannot blank the details panel.
4. Treat `details.result.input` as an optional compatibility feature because older and non-script events do not contain it.
5. Keep rendering concerns in the JSON presentation layer. Payload Processing should return data and section metadata, not formatted markup or highlighted tokens.

## Related Module Context

Payload Processing is the middle stage of the Log Details feature:

1. [Data Retrieval](data-retrieval.md) obtains the log response and exposes log records.
2. **Payload Processing** separates script input from the remaining details and provides fallbacks.
3. JSON presentation renders the resulting values for operators. Its documentation is not present in the generated documentation set, so this page describes the integration boundary without linking to an unverified file.

For page-level composition and navigation, refer to [Log Details](log-details.md).
