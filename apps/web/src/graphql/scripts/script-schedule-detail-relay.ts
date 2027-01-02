/* oxlint-disable openframe/no-graphql-folder -- Older than the rule. The folder is frozen: this module leaves it when
 * its operations move to the files that read them. */
import { graphql } from 'react-relay';

/**
 * Single schedule query (v2). Resolves the schedule itself and the scripts it
 * runs (in run order) — everything the detail and edit pages need EXCEPT the
 * assigned machines. `assignedDevices` deliberately lives in its own query
 * (`scheduleDevicesTabQuery` in `schedule-devices-tab.tsx`): the per-machine resolution is heavy
 * enough to 504 on real fleets, so only the views that actually render devices
 * pay for it.
 *
 * The "Edit Devices" page reads `script-schedule-devices-settings-relay.ts`
 * instead — it renders no scripts, and this query would make the mode it
 * branches on wait behind every `scriptBody` in the schedule.
 */
export const scriptScheduleDetailRelayQuery = graphql`
  query scriptScheduleDetailRelayQuery($id: ID!) {
    scriptSchedule(id: $id) {
      id
      name
      description
      supportedPlatforms
      status
      # "Added by" in the details info bar. Resolved through the user
      # DataLoader, so it is one lookup for the schedule — not per row.
      author {
        id
        firstName
        lastName
        email
      }
      deviceCount
      # How the schedule targets devices. SPECIFIC reads the assignment as a
      # stored list; CRITERIA resolves it live from this rule, so devices
      # registered later that match are picked up without anyone editing it.
      selectionMode
      deviceCriteria {
        organizationIds
        deviceTypes
        osTypes
      }
      trigger
      # What happens to a device that is offline when the schedule fires. Never
      # null on the read side — a schedule stored before the field existed reads
      # as SKIP. reconnectWindowSeconds is the deadline a queued run is abandoned
      # at, and is null for SKIP.
      offlineBehavior
      reconnectWindowSeconds
      # Which clock startAt is in: SERVER is one absolute instant, DEVICE_LOCAL
      # is a wall clock re-based into each device's own timezone. Never null on
      # the read side — a schedule stored before the field existed reads as
      # SERVER — and it is what tells the display whether to convert.
      timeReference
      startAt
      repeat
      nextRunAt
      lastRunAt
      scripts {
        id
        name
        shell
        supportedPlatforms
        defaultTimeoutSeconds
        defaultArgs
        # The source shown when a script card is expanded (design 1:49182).
        # It rides this query rather than a per-card fetch: a schedule holds a
        # handful of scripts, and the card is expanded from a list where a
        # request per toggle would be the worse trade.
        scriptBody
        envVars {
          name
          value
          secret
        }
      }
      # Per-script overrides ("custom scripts"): SPARSE — only the scripts whose
      # args / env the user changed appear here, and each field is null when that
      # half still inherits the script's own defaults. Keyed by scriptId, which
      # matches scripts[].id, so a schedule that runs the same script twice gives
      # BOTH entries the same override — the schema has no per-position id.
      scriptCustomParams {
        scriptId
        args
        envVars {
          name
          value
          secret
        }
      }
    }
  }
`;
