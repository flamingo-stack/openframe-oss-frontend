/**
 * The country field's answer to a checkout pressed without a country: the reason under the field, read out to a
 * screen reader, and the focus moved to it. The button only reports the press; this is what the buyer sees.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { IsoCountryCode } from '@/lib/iso-countries';
import { BILLING_COUNTRY_REQUIRED, BillingCountrySelect } from './billing-country-select';

// The lib measures text for truncation tooltips; jsdom has no ResizeObserver.
class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;

const ID = 'billing-country-test';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const render = (value: IsoCountryCode | null, prompt: number) =>
  act(() => root.render(<BillingCountrySelect id={ID} value={value} onChange={() => {}} prompt={prompt} />));

const alertText = () => container.querySelector('[role="alert"]')?.textContent ?? null;
const shownError = () => container.textContent?.split(BILLING_COUNTRY_REQUIRED).length ?? 0;

describe('BillingCountrySelect prompt', () => {
  it('says nothing before the button was pressed', () => {
    render(null, 0);
    expect(alertText()).toBe('');
    expect(shownError()).toBe(1);
    expect(document.activeElement?.id).not.toBe(ID);
  });

  it('names what is missing, announces it and takes the focus once pressed', () => {
    render(null, 0);
    render(null, 1);
    expect(alertText()).toBe(BILLING_COUNTRY_REQUIRED);
    // Under the field and in the live region.
    expect(shownError()).toBe(3);
    expect(document.activeElement?.id).toBe(ID);
  });

  it('takes the focus again on every press', () => {
    render(null, 1);
    act(() => (document.activeElement as HTMLElement | null)?.blur());
    render(null, 2);
    expect(document.activeElement?.id).toBe(ID);
  });

  it('drops the message once a country is chosen', () => {
    render(null, 1);
    render('DE', 1);
    expect(alertText()).toBe('');
    expect(shownError()).toBe(1);
  });
});
