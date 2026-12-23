import { type DeviceStatusDisplay, isManagedStatus } from '@flamingo-stack/openframe-frontend-core/components/features';
import { MdmStatus } from '@/generated/schema-enums';

/**
 * How the device page's header states the device's lifecycle (Figma 5108:198472, "Devices - Status tag + Outdated").
 * In the lifecycle display a managed device carries no tag beside its title: the subtitle says "Managed · Updated …",
 * as its grid card says "Managed · Last seen …". Every other status keeps its tag, and so does the legacy display,
 * whose tag (ONLINE / OFFLINE) is its only connectivity signal. `updated` is the subtitle without the lifecycle
 * ("Updated 3 days ago"), or nothing. A PC wiped through MDM says "Wiped" in Managed's place (Figma 6158:257187):
 * only `mdmStatus` tells, since the backend leaves its `Machine.status` managed.
 */
export function deviceHeaderStatus(
  status: string | null | undefined,
  display: DeviceStatusDisplay,
  updated: string | undefined,
  mdmStatus?: string | null,
): { tag: boolean; subtitle: string | undefined } {
  if (display !== 'lifecycle' || !isManagedStatus(status)) return { tag: true, subtitle: updated };
  const lifecycle = mdmStatus === MdmStatus.WIPED ? 'Wiped' : 'Managed';
  return { tag: false, subtitle: updated ? `${lifecycle} · ${updated}` : lifecycle };
}
