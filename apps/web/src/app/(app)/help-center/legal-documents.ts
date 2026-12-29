import { type LegalDocumentSummary, useLegalDocuments } from '@flamingo-stack/openframe-frontend-core/components';
import {
  isLegalDocumentType,
  LEGAL_DOCUMENT_TYPES,
  type LegalDocumentType,
} from '@flamingo-stack/openframe-frontend-core/utils';
import { useMemo } from 'react';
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

export type ShownLegalDocument = LegalDocumentSummary & { docType: LegalDocumentType };

/**
 * The hub's list of legal documents, those this build has a page for: the Help Center's cards, and where a link to one
 * opens. `shownTypes` is what the list can hold, for its loading form.
 */
export function useShownLegalDocuments({ enabled = true }: { enabled?: boolean } = {}) {
  const { documents, isLoading } = useLegalDocuments({ apiEndpoint: EP.legalDocuments, enabled });
  // `isBillingHidden()`, through the hook: the pages are prerendered with no shell.
  const billingHidden = useIsMobileShell();
  return useMemo(() => {
    const shownTypes = shownLegalDocumentTypes(billingHidden);
    const shown = documents.flatMap((doc): ShownLegalDocument[] =>
      isLegalDocumentType(doc.docType) && shownTypes.includes(doc.docType) ? [{ ...doc, docType: doc.docType }] : [],
    );
    return { documents: shown, shownTypes, isLoading };
  }, [documents, billingHidden, isLoading]);
}
