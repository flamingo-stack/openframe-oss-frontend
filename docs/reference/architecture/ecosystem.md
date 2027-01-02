# Ecosystem: OpenFrame OSS Frontend

> Generated from the repository graph by the flamingo documentation pipeline. Do not edit by hand: it is rebuilt from the manifests and sources on every merge.

## Role

OpenFrame OSS Frontend is a **app** (bash, java, javascript, rust, tsx, typescript).

## Published artifacts

| Ecosystem | Artifact | Version |
|---|---|---|
| cargo | `openframe_console` | 0.1.0 |

## Upstream dependencies

| Repository | Artifact | Pinned version | Edge |
|---|---|---|---|
| [NATS Rust Client](https://github.com/flamingo-stack/nats.rs) | `async_nats` | 0.53.1 | cargo |
| [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib) | `@flamingo-stack/openframe-frontend-core` | https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124 | npm |
| [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib) | `openframe_common` | v0.0.77 | cargo |

## Downstream consumers

None recorded.

## Delivery chain

| Kind | Env | From | To | Detail | Source |
|---|---|---|---|---|---|
| ci_image | all | `release` | `ghcr.io/flamingo-stack/openframe-oss-frontend/openframe-oss-frontend` | step Generate metadata | `.github/workflows/release.yml` |
| ci_image | all | `test` | `ghcr.io/flamingo-stack/openframe-oss-frontend/openframe-oss-frontend` | step Generate metadata | `.github/workflows/test.yml` |

## Graph

```mermaid
flowchart LR
  r_c4894568bcce4be89f8df71c["NATS Rust Client (stale)"]
  r_3d64a44c28ad44118397f9a9["OpenFrame OSS Frontend"]
  r_01d21e68fc3743ce874eef90["OpenFrame OSS Library"]
  r_01d21e68fc3743ce874eef90 -->|"cargo 0.53.1"| r_c4894568bcce4be89f8df71c
  r_3d64a44c28ad44118397f9a9 -->|"npm https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124"| r_01d21e68fc3743ce874eef90
  r_3d64a44c28ad44118397f9a9 -->|"cargo 0.53.1"| r_c4894568bcce4be89f8df71c
  class r_c4894568bcce4be89f8df71c stateStale
  class r_3d64a44c28ad44118397f9a9 roleApp
  class r_01d21e68fc3743ce874eef90 roleLibrary
  classDef roleLibrary stroke-width:2px
  classDef roleService stroke-width:2px
  classDef roleApp stroke-width:2px
  classDef roleInfra stroke-dasharray:4 2
  classDef roleFork stroke-dasharray:2 2
  classDef roleUnknown stroke-dasharray:1 3
  classDef stateStale stroke-dasharray:6 3,stroke-width:3px
  classDef stateMissing stroke-dasharray:2 4,stroke-width:1px
```

## Index state

- Snapshot: `6f0e8692d8ff` on `main`, indexed 2027-01-02T04:41:25.116+00:00
- Coverage: partial (some repositories have no fresh graph, so an empty consumer list proves nothing about them)
- Not indexed: CodeWiki, Homebrew Openframe, MeshAgent, MeshCentral, NATS Rust Client, OpenFrame CLI, Registry, osquery
