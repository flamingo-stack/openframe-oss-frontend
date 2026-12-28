'use client';

import type { ActionsMenuGroup } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useState } from 'react';
import { PENDING_PAGE_MENU } from '@/app/components/shared/row-menu-pending';
import { useFeatureFlag } from '@/app/hooks/use-feature-flag';
import { useIsMobileShell } from '@/app/hooks/use-is-mobile-shell';
import { INCIDENT_INSURANCE_PDF_FLAG } from '@/lib/feature-flags';
import { IncidentInsuranceReportDialog } from '../components/incident-insurance-report-dialog';

/** Whether the report is offered here at all, which no incident has to answer. */
function useInsuranceReportOffered(): boolean {
  const mobileShell = useIsMobileShell();
  return useFeatureFlag(INCIDENT_INSURANCE_PDF_FLAG) && !mobileShell;
}

/** The menu while the incident is read: its "…" is in its place, inert, where the report is offered. */
export function useInsuranceReportMenuPending(): ActionsMenuGroup[] | undefined {
  return useInsuranceReportOffered() ? PENDING_PAGE_MENU : undefined;
}

export function useInsuranceReportMenu(groupId: string | null, onDownloaded: (groupId: string) => void) {
  const reportOffered = useInsuranceReportOffered();
  const [open, setOpen] = useState(false);
  const canCreateReport = reportOffered && !!groupId;
  // Turning the flag off closes the dialog, and its unmount cancels a download under way.
  if (!reportOffered && open) setOpen(false);
  if (!canCreateReport) return { menuActions: undefined, dialog: null };

  const menuActions: ActionsMenuGroup[] = [
    {
      items: [
        { id: 'insurance-report', label: 'Create Cyber Insurance Incident Report', onClick: () => setOpen(true) },
      ],
    },
  ];
  const dialog = open && (
    <IncidentInsuranceReportDialog
      key={groupId}
      groupId={groupId}
      onClose={() => setOpen(false)}
      onDownloaded={() => onDownloaded(groupId)}
    />
  );
  return { menuActions, dialog };
}
