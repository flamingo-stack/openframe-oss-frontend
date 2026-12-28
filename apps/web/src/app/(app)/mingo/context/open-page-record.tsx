'use client';

import { OPENFRAME_RECORD_TYPE, recordHref } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import { PageRecord } from '@flamingo-stack/openframe-frontend-core/contexts';
import { useMingoContextStore } from '../stores/mingo-context-store';

/** A kind the lib has no record link for (a configuration profile) names no record. */
const RECORD_TYPE_OF: ReadonlyMap<string, string> = new Map(Object.entries(OPENFRAME_RECORD_TYPE));

/**
 * States the record the page on screen shows (the open view) for the chat beside it, which then asks for the playbooks
 * that take that kind of record, filled in: on a device's page, "Disk cleanup" for this device.
 */
export function OpenPageRecord() {
  const openView = useMingoContextStore(state => state.openView);
  const type = openView ? RECORD_TYPE_OF.get(openView.type) : undefined;
  return <PageRecord uri={openView && type ? recordHref(type, openView.id) : null} name={openView?.label} />;
}
