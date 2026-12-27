import { graphql, readInlineData } from 'react-relay';
import type { overviewContactCard_profile$key } from '@/__generated__/overviewContactCard_profile.graphql';
import { InfoCell } from '@/app/components/shared/info-cell';
import { phoneCellLabel } from '../../utils/person-presentation';
import { FirstPlusMore } from './first-plus-more';
import { LinkValue } from './link-value';
import { OverviewCard, type OverviewCell, presentCells } from './overview-card';

const overviewContactCardFragment = graphql`
  fragment overviewContactCard_profile on Profile @inline {
    email
    aliases
    otherNames
    jobTitle
    notes
    phones {
      number
      type
    }
  }
`;

/** The rows most people have, their labels known before the person is. */
const LOADING_CELLS: OverviewCell[] = [
  { key: 'email', node: <InfoCell label="Email" value={null} skeletonWidth="w-40" /> },
  { key: 'title', node: <InfoCell label="Job Title" value={null} /> },
];

function contactCells(ref: overviewContactCard_profile$key): OverviewCell[] {
  const { email, aliases, phones, jobTitle, otherNames, notes } = readInlineData(overviewContactCardFragment, ref);
  return presentCells([
    email && {
      key: 'email',
      node: <InfoCell label="Email" value={<LinkValue href={`mailto:${email}`}>{email}</LinkValue>} />,
    },
    aliases.length > 0 && {
      key: 'aliases',
      node: <InfoCell label="Also Known As" value={<FirstPlusMore values={aliases} />} />,
    },
    ...phones.map(({ number, type }) => ({
      key: `phone:${number}:${type}`,
      node: <InfoCell label={phoneCellLabel(type)} value={number} />,
    })),
    jobTitle && { key: 'title', node: <InfoCell label="Job Title" value={jobTitle} /> },
    // F123: the names this person was known by before a join; search finds the person by them.
    otherNames.length > 0 && {
      key: 'otherNames',
      node: <InfoCell label="Other Known Names" value={<FirstPlusMore values={otherNames} />} />,
    },
    notes && {
      key: 'notes',
      wide: true,
      // Read whole: a note is written to be read, and nothing else on the page holds the rest of it.
      node: (
        <InfoCell
          label="Notes (added by hand)"
          value={<span className="whitespace-pre-line break-words">{notes}</span>}
        />
      ),
    },
  ]);
}

/** Contact (Figma IAM, 3.1, 4.3, 7.1): what the profile holds, whatever directories the person is in. */
export function OverviewContactCard({ profile }: { profile: overviewContactCard_profile$key | null | undefined }) {
  const cells = profile ? contactCells(profile) : LOADING_CELLS;
  if (cells.length === 0) return null;
  return <OverviewCard title="Contact" cells={cells} />;
}
