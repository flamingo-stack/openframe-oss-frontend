import type { RecordProxy, RecordSourceProxy } from 'relay-runtime';

/** The two lists of roles in the Relay store: the tenant's, and the ones the person may give (every role picker). */
const ROLE_LISTS = ['roles', 'grantableRoles'];

/** A new role joins both: its maker holds at least its levels. The next read puts it in the backend's order. */
export function addRole(store: RecordSourceProxy, role: RecordProxy): void {
  const root = store.getRoot();
  for (const list of ROLE_LISTS) {
    const listed = root.getLinkedRecords(list);
    if (listed) root.setLinkedRecords([...listed, role], list);
  }
}

export function removeRole(store: RecordSourceProxy, id: string): void {
  const root = store.getRoot();
  for (const list of ROLE_LISTS) {
    const listed = root.getLinkedRecords(list);
    if (listed) {
      root.setLinkedRecords(
        listed.filter(role => role?.getDataID() !== id),
        list,
      );
    }
  }
}
