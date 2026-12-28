import { Link01Icon, XmarkIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { type ActionRequirement, Tag, TruncateText } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { ProfileActionButton } from '../profile-action-button';
import { LINK_ACCOUNTS_LABEL, type LinkedAccountRow } from './linked-accounts-rows';
import { UNLINK_LABEL, type UnlinkTarget } from './use-unlink-account';

/** The directory; a phone, with no column for it, has the sign-in name under it. */
export function DirectoryCell({ row }: { row: LinkedAccountRow }) {
  return (
    <div className="flex min-w-0 flex-col justify-center">
      <TruncateText>{row.directory ?? ''}</TruncateText>
      <div data-loading-optional className="min-w-0 content-md:hidden">
        <TruncateText variant="h6" tone="secondary">
          {row.signsInAs ?? ''}
        </TruncateText>
      </div>
    </div>
  );
}

export const NotLinkedTag = () => <Tag label="Not linked" variant="grey" className="w-fit" />;

/** The account's status, or that the directory has no account linked. */
export function StatusCell({ row }: { row: LinkedAccountRow }) {
  if (row.status === null) return <NotLinkedTag />;
  return <TruncateText tone="secondary">{row.status ?? ''}</TruncateText>;
}

export interface LinkedAccountActions {
  onUnlink: (target: UnlinkTarget) => void;
  /** An unlink is on its way. */
  unlinking: boolean;
  onLink: () => void;
  /** What both need (Manage on Cloud tenants, RBAC): unmet, the icon is disabled and its tooltip says why. */
  requires: ActionRequirement;
}

/** The row's icon: Unlink on a linked account, Link Accounts on a directory with none. */
export function ActionCell({
  row,
  actions,
  grid,
}: {
  row: LinkedAccountRow;
  actions: LinkedAccountActions;
  grid?: boolean;
}) {
  const { action } = row;
  if (action === null) return null;
  if (action?.kind === 'link') {
    return (
      <ProfileActionButton
        grid={grid}
        label={LINK_ACCOUNTS_LABEL}
        name={row.directory}
        icon={<Link01Icon className="h-5 w-5" />}
        onClick={actions.onLink}
        requires={actions.requires}
      />
    );
  }
  return (
    <ProfileActionButton
      grid={grid}
      label={UNLINK_LABEL}
      name={action?.target.signInName ?? row.directory}
      icon={<XmarkIcon className="h-5 w-5" />}
      onClick={() => {
        if (action) actions.onUnlink(action.target);
      }}
      requires={actions.requires}
      loading={actions.unlinking}
    />
  );
}
