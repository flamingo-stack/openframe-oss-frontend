'use client';

import { AgentMark } from '@flamingo-stack/openframe-frontend-core/components';
import {
  ClockIcon,
  KeyIcon,
  LaptopIcon,
  MonitorIcon,
  UserCheckIcon,
  UserIcon,
  UserSettingsIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import type { ReactNode } from 'react';
import { AuditActorType } from '@/generated/schema-enums';

const ICON_CLASS = 'size-5';

/** The actor's icon, by type: Mingo's and Fae's marks, a person, a key, a device, a schedule, staff, a tool's account. */
export function auditActorIcon(actorType: AuditActorType | null | undefined): ReactNode {
  switch (actorType) {
    case AuditActorType.MINGO:
      return <AgentMark agent="mingo" className={ICON_CLASS} />;
    case AuditActorType.FAE:
      return <AgentMark agent="fae" className={ICON_CLASS} />;
    case AuditActorType.API_KEY:
      return <KeyIcon className={ICON_CLASS} />;
    case AuditActorType.END_USER:
      return <LaptopIcon className={ICON_CLASS} />;
    case AuditActorType.DEVICE:
      return <MonitorIcon className={ICON_CLASS} />;
    case AuditActorType.SYSTEM:
      return <ClockIcon className={ICON_CLASS} />;
    case AuditActorType.STAFF:
      return <UserCheckIcon className={ICON_CLASS} />;
    case AuditActorType.TOOL_ACCOUNT:
      return <UserSettingsIcon className={ICON_CLASS} />;
    case AuditActorType.USER:
      return <UserIcon className={ICON_CLASS} />;
    default:
      return null;
  }
}
