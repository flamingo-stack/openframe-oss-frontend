import type { InfoCardFooterData } from '@flamingo-stack/openframe-frontend-core';
import { FlamingoMarkIcon, ShieldCheckIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { BRAND_NAME } from '@flamingo-stack/openframe-frontend-core/utils/platform-identity';
import type { PackageManagerType } from '@/generated/schema-enums';
import type { ToolType } from '../types/device.types';

/** External repository links per tool type; agents without an entry get no footer */
const AGENT_REPO_LINKS: Record<ToolType, string> = {
  FLEET_MDM: 'https://github.com/flamingo-stack/fleetmdm',
  MESHCENTRAL: 'https://github.com/flamingo-stack/meshagent',
};

/**
 * Where each package manager's approval is described. Not decided yet (CU-17tkuw6ax7k, the frames hold a placeholder):
 * a manager without an entry gets the footer without a link, and one entry here adds it.
 */
const PACKAGE_MANAGER_APPROVAL_LINKS: Partial<Record<PackageManagerType, string>> = {};

function isLinkedToolType(toolType: string): toolType is ToolType {
  return Object.hasOwn(AGENT_REPO_LINKS, toolType);
}

/**
 * A trust-mark footer: the shield, the label and the Flamingo mark, with its link when there is one. The mark keeps
 * its own default colour, the brand pink, on every platform (not the platform accent).
 */
function trustFooter(text: string, href: string | undefined): InfoCardFooterData {
  return {
    icon: <ShieldCheckIcon size={24} className="text-ods-success" />,
    text,
    logo: <FlamingoMarkIcon size={24} />,
    ...(href ? { link: { href } } : {}),
  };
}

/** toolType stays a string: agents-tab synthesizes values outside ToolType (e.g. OSQUERYD) */
export function getAgentFooter(toolType: string): InfoCardFooterData | undefined {
  if (!isLinkedToolType(toolType)) return undefined;
  return trustFooter(`Signed by ${BRAND_NAME}`, AGENT_REPO_LINKS[toolType]);
}

/** A package manager is not a Flamingo build, but one Flamingo approved: every manager's card says so. */
export function getPackageManagerFooter(type: PackageManagerType): InfoCardFooterData {
  return trustFooter(`Approved by ${BRAND_NAME}`, PACKAGE_MANAGER_APPROVAL_LINKS[type]);
}
