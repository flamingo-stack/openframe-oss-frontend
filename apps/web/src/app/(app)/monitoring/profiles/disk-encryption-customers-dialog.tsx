'use client';
'use no memo';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { graphql, useMutation } from 'react-relay';
import { z } from 'zod';
import type { diskEncryptionCustomersDialogMutation as DiskEncryptionCustomersDialogMutationType } from '@/__generated__/diskEncryptionCustomersDialogMutation.graphql';
import { MdmDialog } from '@/app/(app)/devices/mdm/components/mdm-dialog';
import { MdmDialogText } from '@/app/(app)/devices/mdm/components/mdm-dialog-text';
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

/** Which customers' PCs in MDM must encrypt (Figma 6158:252079): the built-in profile's only setting. */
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
    <MdmDialog
      open
      onClose={onClose}
      title={`${DISK_ENCRYPTION_NAME} · customers`}
      primary={{
        label: 'Save',
        variant: 'accent',
        onClick: () => void form.handleSubmit(save)(),
        disabled: !form.formState.isDirty,
      }}
      pending={saving}
    >
      <MdmDialogText>{DISK_ENCRYPTION_COPY.customersIntro}</MdmDialogText>
      <Controller
        name="organizationIds"
        control={form.control}
        render={({ field }) => (
          <ProfileCustomersField value={field.value} onChange={field.onChange} disabled={saving} />
        )}
      />
      <AttentionAlert variant="info" title={DISK_ENCRYPTION_COPY.keepsKeys} />
    </MdmDialog>
  );
}
