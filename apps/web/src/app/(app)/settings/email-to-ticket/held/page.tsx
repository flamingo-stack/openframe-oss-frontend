'use client';

import { HeldEmailsView } from '../components/held/held-emails-view';
import { EmailToTicketPageShell } from '../components/shared/email-to-ticket-page-shell';
import { TICKETS_ON_HOLD_TITLE } from '../utils/held-email-presentation';

export default function HeldEmailsPage() {
  return (
    <EmailToTicketPageShell title={TICKETS_ON_HOLD_TITLE} errorMessage="Couldn't load the held emails.">
      {loading => <HeldEmailsView loading={loading} />}
    </EmailToTicketPageShell>
  );
}
