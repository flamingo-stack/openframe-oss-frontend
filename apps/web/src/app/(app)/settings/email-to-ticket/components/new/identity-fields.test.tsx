import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MailboxProvider } from '@/generated/schema-enums';
import { IdentityFields, supportAddressSchema } from './identity-fields';

describe('supportAddressSchema', () => {
  it.each(['r&d@example.com', "o'brien@x.com", 'support@пример.укр', ' support@example.com '])(
    'accepts %j',
    address => {
      expect(supportAddressSchema.safeParse(address).success).toBe(true);
    },
  );

  it.each(['', 'abc', 'a@b', 'a b@x.com', 'a@b@x.com'])('refuses %j', address => {
    expect(supportAddressSchema.safeParse(address).success).toBe(false);
  });
});

describe('IdentityFields', () => {
  const MESSAGE = 'Enter an email address, such as support@example.com.';
  let container: HTMLDivElement;
  let root: Root;

  function Fields() {
    const [address, setAddress] = useState('');
    return (
      <IdentityFields
        provider={MailboxProvider.MICROSOFT_365}
        onProviderChange={() => {}}
        address={address}
        onAddressChange={setAddress}
        disabled={false}
      />
    );
  }

  const input = () => container.querySelector<HTMLInputElement>('input[type="email"]') as HTMLInputElement;
  const type = (value: string) =>
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input(), value);
      input().dispatchEvent(new Event('input', { bubbles: true }));
    });

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root.render(<Fields />));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('says what is wrong with the address once the field is left, until it is fixed or emptied', () => {
    type('abc');
    expect(container.textContent).not.toContain(MESSAGE);

    act(() => {
      input().dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });
    expect(container.textContent).toContain(MESSAGE);

    type('abc@x.com');
    expect(container.textContent).not.toContain(MESSAGE);
    type('abc@');
    expect(container.textContent).toContain(MESSAGE);
    type('');
    expect(container.textContent).not.toContain(MESSAGE);
  });
});
