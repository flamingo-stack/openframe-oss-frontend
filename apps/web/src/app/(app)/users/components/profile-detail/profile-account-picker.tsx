'use client';

import { providerMark } from '@flamingo-stack/openframe-frontend-core/components/features';
import { TabSelector } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type {
  profileAccountPicker_account$data,
  profileAccountPicker_account$key,
} from '@/__generated__/profileAccountPicker_account.graphql';
import { accountAddress } from '../../utils/user-presentation';

const profileAccountPickerFragment = graphql`
  fragment profileAccountPicker_account on DirectoryAccount @relay(plural: true) {
    id
    source
    email
    signInName
  }
`;

/** "Microsoft 365, jane@contoso.com" (Figma IAM, 5.7): one of the person's directory accounts, as the account picker names it. */
function accountLabel(account: profileAccountPicker_account$data[number]): string {
  const address = accountAddress(account);
  const provider = providerMark(account.source).label;
  return address ? `${provider}, ${address}` : provider;
}

/**
 * Which directory account the account tabs and the title's actions are for, when the person has more than one: the
 * `?account=` of the URL, else the first.
 */
export function AccountPicker({
  accounts: accountsKey,
  selectedId,
  onSelect,
}: {
  accounts: profileAccountPicker_account$key;
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const accounts = useFragment(profileAccountPickerFragment, accountsKey);
  if (accounts.length < 2) return null;
  return (
    <TabSelector
      label="Directory account"
      variant="secondary"
      scrollable
      value={selectedId}
      onValueChange={onSelect}
      items={accounts.map(account => {
        const { Logo, label } = providerMark(account.source);
        return {
          id: account.id,
          label: accountLabel(account),
          icon: <Logo size={20} role="img" aria-label={label} />,
        };
      })}
      className="pt-[var(--spacing-system-m)]"
    />
  );
}
