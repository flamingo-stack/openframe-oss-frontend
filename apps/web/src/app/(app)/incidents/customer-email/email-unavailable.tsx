import Link from 'next/link';
import { routes } from '@/lib/routes';
import { MAILBOX_SETTINGS } from '../../tickets/email/reply-channels';
import { unavailableCopy } from './customer-email-errors';

/** Why no email can go, with the way to connect a mailbox as a link when that is what is missing. */
export function EmailUnavailable({ reason }: { reason: string | null }) {
  const [text, afterLink] = unavailableCopy(reason).split(MAILBOX_SETTINGS);
  return (
    <p role="status" className="text-ods-text-primary text-h4">
      {text}
      {afterLink !== undefined && (
        <>
          <Link href={routes.settings.emailToTicket.list} className="text-ods-accent underline">
            {MAILBOX_SETTINGS}
          </Link>
          {afterLink}
        </>
      )}
    </p>
  );
}
