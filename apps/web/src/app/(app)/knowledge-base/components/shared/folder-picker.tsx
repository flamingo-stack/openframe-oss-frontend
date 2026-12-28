'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { Chevron02DownIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  ActionsMenuDropdown,
  type ActionsMenuItem,
  InputTrigger,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ComponentProps } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { folderPickerQuery as FolderPickerQueryType } from '@/__generated__/folderPickerQuery.graphql';
import { ContentErrorBoundary, SectionLoadError, useRetryKey } from '@/app/components/shared';
import { loadErrorProps } from '@/lib/query-state';
import { findFolderName, type FolderTarget, folderMenuItems, ROOT_FOLDER, readFolderTree } from './folder-tree';

/**
 * Every folder of the knowledge base, unpaged — a picker has to offer all of
 * them, at every depth, which the paged listing of one level cannot.
 */
const folderPickerQuery = graphql`
  query folderPickerQuery {
    knowledgeBaseFolderTree {
      ...folderTree_folder
    }
  }
`;

const ROOT_ITEM_ID = '__kb_root__';

interface FolderPickerProps {
  /** The picked folder: its id, null for the root, undefined while nothing is picked. */
  value: string | null | undefined;
  onSelect: (target: FolderTarget) => void;
  placeholder?: string;
  /** Drawn in the trigger in place of a folder's name — for a pick that is not a folder. */
  label?: string;
  /** Options listed above the folders — the picks that are not a folder. */
  leadingItems?: ActionsMenuItem[];
  /** A folder that cannot be picked, with everything under it. */
  excludeFolderId?: string | null;
  disabled?: boolean;
}

/**
 * The one folder picker of the knowledge base: the root, then the folder tree as
 * nested menus. It holds its own boundary on the tree: while the tree loads (or
 * in any loading scope) it draws its own loading state, the same control locked. A
 * tree that could not be read is that control with the reason and a Retry under it:
 * the dialog or the form around it stays.
 */
export function FolderPicker(props: FolderPickerProps) {
  return (
    <ContentErrorBoundary
      label="FolderPicker"
      fallback={(retry, { isOffline }) => (
        <div className="flex flex-col gap-[var(--spacing-system-xs)]">
          <FolderPickerTrigger selectedLabel={props.label} placeholder={props.placeholder} disabled />
          <SectionLoadError {...loadErrorProps(isOffline, "Couldn't load the folders.", retry)} />
        </div>
      )}
    >
      <FolderPickerBoundary {...props} />
    </ContentErrorBoundary>
  );
}

function FolderPickerBoundary(props: FolderPickerProps) {
  return (
    <LoadingSuspense label="Loading folders">
      <FolderPickerBody {...props} />
    </LoadingSuspense>
  );
}

function FolderPickerBody(props: FolderPickerProps) {
  // Before the tree is in: the same trigger, locked; in the loading scope it draws its value as a bar.
  if (useLoadingScope()) {
    return <FolderPickerTrigger selectedLabel={props.label} placeholder={props.placeholder} disabled />;
  }
  return <FolderPickerMenu {...props} />;
}

/**
 * The picker's field, the same while the tree loads and once it is in. As the menu's
 * trigger it is the `asChild` child Radix hands its open handlers, `aria-*` state and
 * ref to: all of it goes on to the button, or the menu never opens.
 */
function FolderPickerTrigger({ placeholder = 'Select Folder', ...props }: ComponentProps<typeof InputTrigger>) {
  return <InputTrigger {...props} placeholder={placeholder} endIcon={<Chevron02DownIcon className="size-6" />} />;
}

function FolderPickerMenu({
  value,
  onSelect,
  placeholder,
  label,
  leadingItems = [],
  excludeFolderId,
  disabled,
}: FolderPickerProps) {
  const retryKey = useRetryKey();
  const data = useLazyLoadQuery<FolderPickerQueryType>(
    folderPickerQuery,
    {},
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );
  const tree = readFolderTree(data.knowledgeBaseFolderTree);

  const pickedName =
    value === undefined ? undefined : value === null ? ROOT_FOLDER.name : (findFolderName(tree, value) ?? undefined);

  return (
    <ActionsMenuDropdown
      groups={[
        {
          items: [
            ...leadingItems,
            { id: ROOT_ITEM_ID, label: ROOT_FOLDER.name, onClick: () => onSelect(ROOT_FOLDER) },
            ...folderMenuItems(tree, onSelect, excludeFolderId),
          ],
        },
      ]}
      align="start"
      side="bottom"
      sideOffset={4}
      customTrigger={
        <FolderPickerTrigger selectedLabel={label ?? pickedName} placeholder={placeholder} disabled={disabled} />
      }
    />
  );
}
