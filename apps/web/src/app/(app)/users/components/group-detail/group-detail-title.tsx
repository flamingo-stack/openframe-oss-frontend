'use client';

import { TitleBlock } from '@flamingo-stack/openframe-frontend-core';
import { FloatingTooltip, Tag } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { graphql, useFragment } from 'react-relay';
import type { groupDetailTitle_group$key } from '@/__generated__/groupDetailTitle_group.graphql';
import { routes } from '@/lib/routes';
import { readOnlyTooltip } from '../../utils/group-presentation';

const groupDetailTitleFragment = graphql`
  fragment groupDetailTitle_group on DirectoryGroup {
    readOnlyReasons
  }
`;

export const GROUP_DETAIL_TITLE = 'Group Details';

/** Where the way out of a missing group leads: the customer's Groups tab it came from, else the Users list. */
export function groupPageBackRoute(customerId?: string): string {
  return customerId ? routes.customers.details(customerId, { tab: 'user-groups' }) : routes.users.list;
}

/** The page's title. */
export function GroupTitle({ adornment }: { adornment?: ReactNode }) {
  return <TitleBlock title={GROUP_DETAIL_TITLE} titleAdornment={adornment} breadcrumbs={[]} />;
}

/** "Group Details" and its READ ONLY tag (Figma 733:99325): OpenFrame never edits a group from these pages. */
export function GroupDetailTitle({ group: groupKey }: { group: groupDetailTitle_group$key }) {
  const { readOnlyReasons } = useFragment(groupDetailTitleFragment, groupKey);
  return (
    <GroupTitle
      adornment={
        <FloatingTooltip content={readOnlyTooltip(readOnlyReasons)} as="span">
          <Tag label="Read only" variant="grey" />
        </FloatingTooltip>
      }
    />
  );
}
