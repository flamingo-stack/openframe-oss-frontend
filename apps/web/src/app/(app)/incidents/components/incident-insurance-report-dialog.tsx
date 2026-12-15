'use client';

import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { SimpleModal } from '@/app/components/shared/simple-modal';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/handle-api-error';
import { saveBlobToDevice } from '@/lib/native-files';
import { incidentQueryKeys } from '../utils/query-keys';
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

interface IncidentInsuranceReportDialogProps {
  groupId: string;
  onClose: () => void;
  onDownloaded: () => void;
}

export function IncidentInsuranceReportDialog({ groupId, onClose, onDownloaded }: IncidentInsuranceReportDialogProps) {
  const { toast } = useToast();
  const downloadController = useRef<AbortController | null>(null);
  const path = `/api/v1/incidents/${encodeURIComponent(groupId)}/insurance-report`;
  useEffect(() => () => downloadController.current?.abort(), []);

  const preview = useQuery({
    queryKey: incidentQueryKeys.insuranceReport(groupId),
    queryFn: ({ signal }) => requestReport(path, 'GET', signal),
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
    gcTime: 0,
    retry: false,
  });
  const download = useMutation({
    mutationFn: async (snapshotId: string) => {
      if (downloadController.current) return false;
      const controller = new AbortController();
      downloadController.current = controller;
      try {
        const file = await requestReport(`${path}/${snapshotId}/download`, 'POST', controller.signal);
        if (controller.signal.aborted) return false;
        if (file.snapshotId !== snapshotId) throw new Error('The server returned a different report snapshot.');
        saveBlobToDevice(file.blob, file.filename);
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
      if (!downloaded) return;
      toast({ title: 'Report downloaded', description: REPORT_TITLE, variant: 'success' });
      onDownloaded();
    },
    onError: error => {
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
      {!preview.isFetching && preview.isError ? (
        <p role="alert" className="text-ods-text-primary">
          {getErrorMessage(preview.error)}
        </p>
      ) : (
        // While the snapshot is read the preview draws its own loading form, in the frame the PDF lands in.
        <IncidentReportPreview
          key={preview.isFetching ? 'loading' : preview.data?.snapshotId}
          blob={preview.isFetching ? undefined : preview.data?.blob}
        />
      )}
    </SimpleModal>
  );
}
