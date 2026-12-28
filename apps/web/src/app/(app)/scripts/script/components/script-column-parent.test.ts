import { describe, expect, it } from 'vitest';
import { routes } from '@/lib/routes';
import { scriptColumnParent } from './script-column-parent';
import { SCRIPT_DETAILS_TITLE } from './script-details-title';

const DETAILS = routes.scripts.details('s-1');

/** The script's level in the header's breadcrumbs, one rule for Run Script and a run's details (CU-17tkuw6dnq7). */
describe('scriptColumnParent', () => {
  it("is the script's page, named by the script", () => {
    expect(scriptColumnParent(DETAILS, { name: 'Clean temp' })).toEqual({ label: 'Clean temp', href: DETAILS });
  });

  it("falls back to the details page's title for a script with no name", () => {
    expect(scriptColumnParent(DETAILS, { name: '' })).toEqual({ label: SCRIPT_DETAILS_TITLE, href: DETAILS });
  });

  it('is a bar while the script is read', () => {
    expect(scriptColumnParent(DETAILS, undefined)).toEqual({ label: '', href: DETAILS, loading: true });
  });
});
