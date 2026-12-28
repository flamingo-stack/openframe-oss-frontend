/** What is wrong with the phones as a list: too many of them. */
export function PhonesError({ message }: { message: string | undefined }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-ods-error text-h6">
      {message}
    </p>
  );
}
