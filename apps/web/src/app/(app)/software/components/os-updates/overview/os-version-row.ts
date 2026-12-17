import { graphql, readInlineData } from 'react-relay';
import type { osVersionRow_osVersion$key } from '@/__generated__/osVersionRow_osVersion.graphql';
import type { LocalDate } from '@/lib/graphql-scalars';
import { isEnterpriseEdition } from '../shared/os-update-presentation';

/** One OS version as its row reads it, read by `toOsVersionRow`, a plain function. */
const osVersionRowFragment = graphql`
  fragment osVersionRow_osVersion on OsVersion @inline {
    osVersion
    deviceCount
    osProductNames
    endOfSupportAt
    supportEnded
    enterpriseEndOfSupportAt
    enterpriseSupportEnded
  }
`;

/** A version as its row reads: its edition's end of support (Enterprise and Education keep their own). */
export interface OsVersionRow {
  osVersion: string;
  edition: string | null;
  deviceCount: number;
  endOfSupportAt: LocalDate | null;
  supportEnded: boolean | null;
}

export function toOsVersionRow(ref: osVersionRow_osVersion$key): OsVersionRow {
  const node = readInlineData(osVersionRowFragment, ref);
  const edition = node.osProductNames[0] ?? null;
  const enterprise = isEnterpriseEdition(edition);
  return {
    osVersion: node.osVersion,
    edition: edition && node.osProductNames.length > 1 ? `${edition} +${node.osProductNames.length - 1}` : edition,
    deviceCount: node.deviceCount,
    endOfSupportAt: (enterprise ? node.enterpriseEndOfSupportAt : node.endOfSupportAt) ?? null,
    supportEnded: (enterprise ? node.enterpriseSupportEnded : node.supportEnded) ?? null,
  };
}

/** The newest supported desktop version on the fleet, which the devices modal advises upgrading to. */
export function newestSupportedVersion(rows: readonly OsVersionRow[]): string | null {
  return (
    rows
      .filter(row => row.supportEnded === false && !/^\d{4}\s/.test(row.osVersion))
      .map(row => row.osVersion)
      .sort()
      .at(-1) ?? null
  );
}
