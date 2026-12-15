'use client';

import type { ActionsMenuGroup } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useState } from 'react';
import { useFeatureFlag } from '@/app/hooks/use-feature-flag';
import { INCIDENT_INSURANCE_PDF_FLAG } from '@/lib/feature-flags';
import { isMobileShell } from '@/lib/platform';
import { IncidentInsuranceReportDialog } from '../components/incident-insurance-report-dialog';

export function useInsuranceReportMenu(groupId: string | null, onDownloaded: (groupId: string) => void) {
  const reportEnabled = useFeatureFlag(INCIDENT_INSURANCE_PDF_FLAG);
  const [open, setOpen] = useState(false);
  const canCreateReport = reportEnabled && !!groupId && !isMobileShell();
  // Turning the flag off closes the dialog, and its unmount cancels a download under way.
  if (!reportEnabled && open) setOpen(false);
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
