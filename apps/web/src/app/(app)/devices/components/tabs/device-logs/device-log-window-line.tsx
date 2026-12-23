/** The time window the list shows, in words, right above it: always there, also at the default no chip names. */
export function DeviceLogWindowLine({ text }: { text: string }) {
  return <p className="text-ods-text-secondary text-h6">{text}</p>;
}
