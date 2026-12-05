'use client';

import {
  OPENFRAME_RECORD_KIND,
  OPENFRAME_RECORD_TYPE,
  type OpenFrameRecordKind,
} from '@flamingo-stack/openframe-frontend-core/chat-protocol';
/**
 * Mingo entity-context types — the picker's first-level list (Figma 31:28708).
 * `type` is the backend discriminator (also stamped onto each `ChatContextItem.
 * type`); `icon` is the lead glyph. The DATA for each type is fetched by its
 * per-type component (`relay-items` / `rest-items`), dispatched
 * by `renderMingoContextItems`.
 */
import type { ChatContextEntityType } from '@flamingo-stack/openframe-frontend-core/components/chat';
import {
  AlertTriangleIcon,
  BracketCurlyEllipsisVrIcon,
  BracketCurlyIcon,
  BracketSquareCheckIcon,
  FolderShieldIcon,
  IdCardIcon,
  LayersIcon,
  MonitorIcon,
  Parcel02Icon,
  TagIcon,
  TimerIcon,
  UserIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { KB_ITEM_ICON } from '@/app/(app)/knowledge-base/components/shared/knowledge-base-item-icon';
import { useFeatureFlag } from '@/app/hooks/use-feature-flag';
import { KnowledgeBaseItemType } from '@/generated/schema-enums';
import { isSaasTenantMode } from '@/lib/app-mode';
import type { FeatureFlagName } from '@/lib/feature-flags';
import { MDM_PROFILE_CONTEXT_KIND, MDM_PROFILE_RECORD_TYPE } from './context-types';

const KbArticleIcon = KB_ITEM_ICON[KnowledgeBaseItemType.ARTICLE];
const KbFolderIcon = KB_ITEM_ICON[KnowledgeBaseItemType.FOLDER];

/**
 * Entity types in picker display order. `marker` is the backend's record type
 * (from `OPENFRAME_RECORD_TYPE`): the lib commits a picked record as a record
 * link of that type, which the backend's `MentionParser` reads. Every kind
 * offered here resolves server-side.
 */
export const MINGO_CONTEXT_ENTITY_TYPES: ChatContextEntityType[] = [
  {
    type: OPENFRAME_RECORD_KIND.DEVICE,
    label: 'Device',
    marker: OPENFRAME_RECORD_TYPE.DEVICE,
    icon: <MonitorIcon size={24} />,
  },
  {
    type: OPENFRAME_RECORD_KIND.SCRIPT,
    label: 'Script',
    marker: OPENFRAME_RECORD_TYPE.SCRIPT,
    icon: <BracketCurlyIcon size={24} />,
  },
  {
    // Sits next to Script on purpose — a schedule is "when these scripts run",
    // so the two read as one pair in the picker.
    type: OPENFRAME_RECORD_KIND.SCHEDULED_SCRIPT,
    label: 'Script Schedule',
    marker: OPENFRAME_RECORD_TYPE.SCHEDULED_SCRIPT,
    icon: <TimerIcon size={24} />,
  },
  {
    type: OPENFRAME_RECORD_KIND.TICKET,
    label: 'Ticket',
    marker: OPENFRAME_RECORD_TYPE.TICKET,
    icon: <TagIcon size={24} />,
  },
  {
    type: OPENFRAME_RECORD_KIND.ORGANIZATION,
    label: 'Customer',
    marker: OPENFRAME_RECORD_TYPE.ORGANIZATION,
    icon: <IdCardIcon size={24} />,
  },
  { type: OPENFRAME_RECORD_KIND.USER, label: 'User', marker: OPENFRAME_RECORD_TYPE.USER, icon: <UserIcon size={24} /> },
  {
    type: OPENFRAME_RECORD_KIND.KB_ARTICLE,
    label: 'Knowledge Article',
    marker: OPENFRAME_RECORD_TYPE.KB_ARTICLE,
    icon: <KbArticleIcon size={24} />,
  },
  {
    // Next to Knowledge Article on purpose — a folder is "every article on this
    // topic", so the two read as one pair. The glyph is the Knowledge Base
    // table's folder icon, the same the `@kbFolder` chip wears.
    type: OPENFRAME_RECORD_KIND.KB_FOLDER,
    label: 'Knowledge Folder',
    marker: OPENFRAME_RECORD_TYPE.KB_FOLDER,
    icon: <KbFolderIcon size={24} />,
  },
  {
    type: OPENFRAME_RECORD_KIND.POLICY,
    label: 'Policy',
    marker: OPENFRAME_RECORD_TYPE.POLICY,
    icon: <FolderShieldIcon size={24} />,
  },
  {
    type: MDM_PROFILE_CONTEXT_KIND,
    label: 'Configuration Profile',
    marker: MDM_PROFILE_RECORD_TYPE,
    icon: <LayersIcon size={24} />,
  },
  {
    type: OPENFRAME_RECORD_KIND.QUERY,
    label: 'Query',
    marker: OPENFRAME_RECORD_TYPE.QUERY,
    icon: <BracketCurlyEllipsisVrIcon size={24} />,
  },
  {
    type: OPENFRAME_RECORD_KIND.INSIGHT,
    label: 'Incident',
    marker: OPENFRAME_RECORD_TYPE.INSIGHT,
    icon: <AlertTriangleIcon size={24} />,
  },
  {
    // The same glyph as the Software sidebar item and section tab.
    type: OPENFRAME_RECORD_KIND.SOFTWARE,
    label: 'Software',
    marker: OPENFRAME_RECORD_TYPE.SOFTWARE,
    icon: <Parcel02Icon size={24} />,
  },
  {
    // Next to Software on purpose — a CVE is "what is wrong with this title",
    // so the two read as one pair. The glyph is the Vulnerabilities tab's,
    // on the device page and the Software section alike.
    type: OPENFRAME_RECORD_KIND.VULNERABILITY,
    label: 'Vulnerability',
    marker: OPENFRAME_RECORD_TYPE.VULNERABILITY,
    icon: <BracketSquareCheckIcon size={24} />,
  },
];

/**
 * The flag that turns on the module a kind belongs to. A kind listed here is
 * offered only while its flag holds; the rest are always on. The type is the
 * closed set of those flags, so a new entry cannot compile until the hook
 * below reads its flag too.
 */
type ModuleFlag = Extract<FeatureFlagName, 'insights' | 'software-management'>;

const KIND_FLAG: Partial<Record<OpenFrameRecordKind, ModuleFlag>> = {
  // The Incidents module — the same flag as its sidebar entry and its pages.
  [OPENFRAME_RECORD_KIND.INSIGHT]: 'insights',
  [OPENFRAME_RECORD_KIND.SOFTWARE]: 'software-management',
  [OPENFRAME_RECORD_KIND.VULNERABILITY]: 'software-management',
};

/**
 * The picker's list, shaped by the flags. The compiler memoizes the filter on
 * the flag booleans, so the picker config that memoizes on the result stays
 * put while the flags hold still. Appearing late is fine here: an entry absent
 * until its flag answers changes nothing else, and a mention already in a chat
 * renders as a chip regardless (`renderMingoRecordChip` dispatches by type, not
 * by this list).
 */
export function useMingoContextEntityTypes(): ChatContextEntityType[] {
  const enabled: Record<ModuleFlag, boolean> = {
    insights: useFeatureFlag('insights'),
    'software-management': useFeatureFlag('software-management'),
  };
  const windowsMdmProfiles = useFeatureFlag('windows-mdm-profiles');
  return MINGO_CONTEXT_ENTITY_TYPES.filter(t => {
    if (t.type === MDM_PROFILE_CONTEXT_KIND) return isSaasTenantMode() && windowsMdmProfiles;
    const flag = KIND_FLAG[t.type as OpenFrameRecordKind];
    return flag === undefined || enabled[flag];
  });
}
