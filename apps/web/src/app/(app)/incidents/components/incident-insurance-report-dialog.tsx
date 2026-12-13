'use client';

import { UnifiedSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import { type ActionsMenuGroup, Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { SimpleModal } from '@/app/components/shared/simple-modal';
import { useFeatureFlag } from '@/app/hooks/use-feature-flag';
import { apiClient } from '@/lib/api-client';
import { featureFlags, INCIDENT_INSURANCE_PDF_FLAG } from '@/lib/feature-flags';
import { getErrorMessage } from '@/lib/handle-api-error';
import { isMobileShell } from '@/lib/platform';
import { IncidentReportPreview } from './incident-report-preview';

const REPORT_TITLE = 'Cyber Insurance Incident Report';

class MissingReportSnapshotError extends Error {}

async function requestReport(path: string, method: 'GET' | 'POST', signal?: AbortSignal) {
  const response = await apiClient.requestBlob(path, {
    method,
    signal,
    timeoutMs: 0,
    headers: { Accept: 'application/pdf' },
  });
  const snapshotMissing = method === 'POST' && response.status === 404;
  if (snapshotMissing) {
    throw new MissingReportSnapshotError('This snapshot is no longer available. Reload the preview to continue.');
  }
  if (!response.ok) throw new Error(response.error || 'Could not load the incident report.');

  const blob = response.data;
  const snapshotId = response.headers?.get('X-Incident-Report-Id');
  const reportIsValid =
    blob?.type === 'application/pdf' && blob.size !== 0 && !!snapshotId && /^[a-f0-9]{64}$/.test(snapshotId);
  if (!reportIsValid) {
    throw new Error('The server did not return a valid PDF report.');
  }
  const disposition = response.headers?.get('Content-Disposition') ?? '';
  const filename = /filename="([^"]+)"/i.exec(disposition)?.[1] ?? 'cyber-insurance-incident-report.pdf';
  return { blob, snapshotId, filename };
}

/** Keeps the object URL available long enough for the browser to start the download. */
function savePdf(blob: Blob, filename: string) {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

interface IncidentInsuranceReportDialogProps {
  groupId: string;
  onClose: () => void;
  onDownloaded: () => void;
}

function IncidentInsuranceReportDialog({ groupId, onClose, onDownloaded }: IncidentInsuranceReportDialogProps) {
  const { toast } = useToast();
  const downloadController = useRef<AbortController | null>(null);
  const path = `/api/v1/incidents/${encodeURIComponent(groupId)}/insurance-report`;
  useEffect(() => () => downloadController.current?.abort(), []);

  const preview = useQuery({
    queryKey: ['incident-insurance-report', groupId],
    queryFn: ({ signal }) => requestReport(path, 'GET', signal),
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
    gcTime: 0,
    retry: false,
  });
  const download = useMutation({
    mutationFn: async (snapshotId: string) => {
      if (downloadController.current || !featureFlags.incidentInsurancePdf.enabled()) return false;
      const controller = new AbortController();
      downloadController.current = controller;
      try {
        const file = await requestReport(`${path}/${snapshotId}/download`, 'POST', controller.signal);
        if (controller.signal.aborted || !featureFlags.incidentInsurancePdf.enabled()) return false;
        if (file.snapshotId !== snapshotId) throw new Error('The server returned a different report snapshot.');
        savePdf(file.blob, file.filename);
        return true;
      } catch (error) {
        if (controller.signal.aborted) return false;
        throw error;
      } finally {
        downloadController.current = null;
      }
    },
    retry: false,
    onSuccess: downloaded => {
      if (downloaded) onDownloaded();
    },
    onError: error => {
      if (!featureFlags.incidentInsurancePdf.enabled()) return;
      toast({ title: "Couldn't download the report", description: getErrorMessage(error), variant: 'destructive' });
    },
  });
  const snapshotId = preview.data?.snapshotId;
  const canRetryPreview = preview.isError || download.error instanceof MissingReportSnapshotError;

  const reload = () => {
    download.reset();
    void preview.refetch();
  };

  return (
    <SimpleModal
      isOpen
      onClose={onClose}
      title={REPORT_TITLE}
      className="md:max-w-[920px]"
      contentClassName="w-full"
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose}>
            Close
          </Button>
          {canRetryPreview ? (
            <Button type="button" variant="accent" onClick={reload}>
              Reload preview
            </Button>
          ) : (
            <Button
              type="button"
              variant="accent"
              loading={download.isPending}
              disabled={!snapshotId || preview.isFetching || download.isPending}
              onClick={() => snapshotId && download.mutate(snapshotId)}
            >
              Download PDF
            </Button>
          )}
        </>
      }
    >
      {preview.isFetching && (
        <div role="status" aria-label="Loading report preview">
          <UnifiedSkeleton className="h-[55vh] w-full" />
        </div>
      )}
      {!preview.isFetching && preview.isError && (
        <p role="alert" className="text-ods-text-primary">
          {getErrorMessage(preview.error)}
        </p>
      )}
      {!preview.isFetching && !preview.isError && preview.data && (
        <IncidentReportPreview key={preview.data.snapshotId} blob={preview.data.blob} />
      )}
    </SimpleModal>
  );
}

export function useInsuranceReportMenu(groupId: string | null, onDownloaded: (groupId: string) => void) {
  const reportEnabled = useFeatureFlag(INCIDENT_INSURANCE_PDF_FLAG);
  const [open, setOpen] = useState(false);
  const canCreateReport = reportEnabled && !!groupId && !isMobileShell();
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
