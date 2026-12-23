import { auditChainCaption } from '../../audit/lib/audit-chain';

/** A chain's caption, from how many events it draws under its root. */
export function AuditChainCaption({ descendants }: { descendants: number }) {
  return <p className="text-ods-text-secondary text-h6">{auditChainCaption(descendants)}</p>;
}
