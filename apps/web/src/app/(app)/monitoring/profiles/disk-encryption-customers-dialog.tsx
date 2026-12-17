'use client';
'use no memo';

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { graphql, useMutation } from 'react-relay';
import { z } from 'zod';
import type { diskEncryptionCustomersDialogMutation as DiskEncryptionCustomersDialogMutationType } from '@/__generated__/diskEncryptionCustomersDialogMutation.graphql';
import { AttentionAlert } from '@/app/components/shared/attention-alert';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { markListChanged } from '@/lib/list-refresh';
import { DISK_ENCRYPTION_COPY, DISK_ENCRYPTION_NAME } from './disk-encryption-contract';
import { ProfileCustomersField } from './profile-customers-field';
import { commitAsync } from './use-profile-mutations';

// The answer carries what every reader of `windowsDiskEncryption` reads: the updater puts it in that field's place.
const diskEncryptionCustomersDialogMutation = graphql`
  mutation diskEncryptionCustomersDialogMutation($input: UpdateWindowsDiskEncryptionInput!) {
    updateWindowsDiskEncryption(input: $input) {
      ...diskEncryptionSummary_counts
    }
  }
`;

const customersSchema = z.object({ organizationIds: z.array(z.string()) });

type CustomersForm = z.infer<typeof customersSchema>;

/** Which customers' PCs in MDM must encrypt: the built-in profile's only setting. */
export function DiskEncryptionCustomersDialog({
  organizationIds,
  onClose,
}: {
  organizationIds: readonly string[];
  onClose: () => void;
}) {
  const [commit, saving] = useMutation<DiskEncryptionCustomersDialogMutationType>(
    diskEncryptionCustomersDialogMutation,
  );
  const { toast } = useToast();
  const form = useForm<CustomersForm>({
    resolver: zodResolver(customersSchema),
    defaultValues: { organizationIds: [...organizationIds] },
  });

  async function save(values: CustomersForm) {
    try {
      await commitAsync(commit, { input: { organizationIds: values.organizationIds } }, store => {
        // `windowsDiskEncryption` has no id: the saved answer replaces it by hand, so the page and the list redraw.
        const saved = store.getRootField('updateWindowsDiskEncryption');
        if (saved) store.getRoot().setLinkedRecord(saved, 'windowsDiskEncryption');
      });
      markListChanged('mdmProfiles');
      toast({ title: `${DISK_ENCRYPTION_NAME} customers saved`, variant: 'success' });
      onClose();
    } catch (error) {
      toast({
        title: 'Could not save the customers',
        description: getRelayErrorMessage(error, 'Try saving the customers again.'),
        variant: 'destructive',
      });
    }
  }

  return (
    <Dialog open onOpenChange={open => !open && !saving && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{`${DISK_ENCRYPTION_NAME} · customers`}</DialogTitle>
          <DialogDescription>{DISK_ENCRYPTION_COPY.customersIntro}</DialogDescription>
        </DialogHeader>
        <form className="flex flex-col gap-[var(--spacing-system-m)]" onSubmit={form.handleSubmit(save)}>
          <Controller
            name="organizationIds"
            control={form.control}
            render={({ field }) => (
              <ProfileCustomersField value={field.value} onChange={field.onChange} disabled={saving} />
            )}
          />
          <AttentionAlert variant="info" title={DISK_ENCRYPTION_COPY.keepsKeys} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" variant="accent" disabled={!form.formState.isDirty || saving} loading={saving}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
