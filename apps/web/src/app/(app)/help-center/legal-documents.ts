import {
  type LegalDocumentSummary,
  toLegalDocumentSummaries,
} from '@flamingo-stack/openframe-frontend-core/components';
import {
  embedAuthedFetch,
  isLegalDocumentType,
  LEGAL_DOCUMENT_TYPES,
  type LegalDocumentType,
} from '@flamingo-stack/openframe-frontend-core/utils';
import { useQuery } from '@tanstack/react-query';
import { useIsMobileShell } from '@/app/hooks/use-is-mobile-shell';
import { EP } from './endpoints';

/**
 * The legal documents the Help Center has a card and a page for.
 *
 * Every type the hub can publish, except in the phone apps: Payment Terms set out the plans, the free trial and
 * prices, and a store app shows none of them (`isBillingHidden()`). This covers the Help Center's own card and page;
 * other copies of the text (the Knowledge Base, links in other documents) are hub content.
 */
export function shownLegalDocumentTypes(billingHidden: boolean): readonly LegalDocumentType[] {
  return billingHidden ? LEGAL_DOCUMENT_TYPES.filter(docType => docType !== 'payment') : LEGAL_DOCUMENT_TYPES;
}

export const legalDocumentsQueryKeys = {
  all: ['legal-documents'] as const,
  list: () => [...legalDocumentsQueryKeys.all, EP.legalDocuments] as const,
};

export type ShownLegalDocument = LegalDocumentSummary & { docType: LegalDocumentType };

async function fetchLegalDocuments(): Promise<LegalDocumentSummary[]> {
  const res = await embedAuthedFetch(EP.legalDocuments);
  // Thrown, so React Query asks again: the gateway refuses a burst of requests (429), as when many tabs open at once.
  if (!res.ok) throw new Error(`Legal documents request failed (${res.status})`);
  return toLegalDocumentSummaries(await res.json());
}

/**
 * The hub's list of legal documents, those this build has a page for: the Help Center's cards, and where a link to one
 * opens. ONE read for both, asked again until the hub answers: with no list, a link to a legal document would leave the
 * app. `shownTypes` is what the list can hold, for its loading form.
 */
export function useShownLegalDocuments({ enabled = true }: { enabled?: boolean } = {}) {
  const { data, isPending } = useQuery({
    queryKey: legalDocumentsQueryKeys.list(),
    queryFn: fetchLegalDocuments,
    enabled,
    staleTime: 60 * 60 * 1000,
    refetchOnWindowFocus: true,
  });
  // `isBillingHidden()`, through the hook: the pages are prerendered with no shell.
  const shownTypes = shownLegalDocumentTypes(useIsMobileShell());
  const documents = (data ?? []).flatMap((doc): ShownLegalDocument[] =>
    isLegalDocumentType(doc.docType) && shownTypes.includes(doc.docType) ? [{ ...doc, docType: doc.docType }] : [],
  );
  return { documents, shownTypes, isLoading: isPending };
}
