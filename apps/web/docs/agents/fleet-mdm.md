# Fleet MDM integration

> Moved verbatim from `apps/web/CLAUDE.md`; not loaded automatically. Paths and commands are relative to
> `apps/web/`. A rule here that also has a short form in `apps/web/CLAUDE.md` ("Rules every change follows")
> changes together with it.
>
> Sections: "Fleet MDM Integration", "Multi-Source Data Architecture", "Key Types", "Key Files".

## Fleet MDM Integration

OpenFrame integrates device monitoring data from multiple sources with normalization.

### Multi-Source Data Architecture

**Data Sources:**
1. **GraphQL** — Primary device registry and agent information
2. **Fleet MDM** — Accurate hardware specs, battery health, users
3. **MeshCentral** — Status and last-seen of its own agent (its row among the device's tools)

> **Tactical RMM has been fully removed** from the frontend — no `tactical-api-client.ts`,
> no Tactical types, and no Tactical fields in the device merge. What remains is a
> `TODO(openframe-rmm)` in `src/app/(app)/devices/utils/device-action-utils.ts` and mention-chip
> id-shape handling in Mingo. `runScript` now means a GraphQL mutation via the Scripts module
> (`src/graphql/scripts/run-script-mutation.ts`), not Tactical REST.

**Merge logic locations** (there is no `normalize-device.ts`):
- Detail page: `createDevice()` in `src/app/(app)/devices/hooks/use-device-details.ts` — raw-POST GraphQL node + fan-out to Fleet host and MeshCentral deviceStatus (no Tactical)
- Lists: `machineRowToDevice()`, `machineSelectorToDevice()` and `machineToDevice()` in `src/app/(app)/devices/utils/device-transform.ts`, one per step of the fragment ladder (`relay.md`) — GraphQL node only, no external fan-out

**Priority rules** (in `createDevice()`):
```
Hardware (CPU/RAM/storage/battery/users):  Fleet only
Software:                      Fleet; with `software-management` on, the tabs' own GraphQL queries
Serial/manufacturer/model/OS:  Fleet -> GraphQL node
Status:                        GraphQL node -> Fleet
Online now (connectivity):     GraphQL node only
Last seen:                     Fleet -> GraphQL node
Agent version:                 GraphQL node only
Public IP:                     filtered by isPrivateIp (10/172.16-31/192.168/127/169.254/fe80/fc00/fd00/::1)
Local IPs:                     dedup [fleet.primary_ip, fleet.public_ip-if-public, node.ip]
```

### Key Types

**Fleet types** — `src/app/(app)/devices/types/fleet.types.ts`:
```typescript
export interface FleetHost {
  cpu_brand: string;
  cpu_physical_cores: number;
  cpu_logical_cores: number;
  memory: number;           // bytes
  primary_ip: string;
  public_ip: string;        // May be private — filter it!
  users: FleetUser[];
  batteries: FleetBattery[];
  software?: FleetSoftware[];
  mdm: FleetMdmInfo;
}
```

**Unified types** — `src/app/(app)/devices/types/device.types.ts`: flat `Device` with all fields at
root (no nesting). Fleet is the only external source that populates hardware/users/software, so
there is no multi-source `source` discriminator on the user/hardware types anymore.

### Key Files
- `src/app/(app)/devices/types/fleet.types.ts` — Complete Fleet MDM types
- `src/app/(app)/devices/types/device.types.ts` — Unified device types (flat `Device`, all fields at root)
- `src/app/(app)/devices/hooks/use-device-details.ts` — Multi-source merge (`createDevice()`)
- `src/app/(app)/devices/utils/device-transform.ts` — List-item transform
- `src/app/(app)/devices/components/tabs/` — hardware/network/users/os/software/… tabs
- `src/lib/fleet-api-client.ts` — Fleet API integration
- `src/lib/meshcentral/meshcentral-api.ts` — MeshCentral live status / last-seen
