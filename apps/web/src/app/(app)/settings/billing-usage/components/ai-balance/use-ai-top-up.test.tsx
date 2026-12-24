/**
 * The top-up as it is chosen: the tiles a surface offers (CU-17tkuw646a9), "Don't top up" among them where nothing
 * has to be bought, and the choice it opens on.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type AiTopUp, NO_TOP_UP, TOP_UP_PRESETS_USD, useAiTopUp } from './use-ai-top-up';

// The `graphql` tag needs the Relay transform, which vitest has no equivalent of.
vi.mock('react-relay', () => ({ graphql: () => ({}), readInlineData: () => ({}) }));

const YEAR_PRESETS = [20, 50];

let container: HTMLDivElement;
let root: Root;
let latest: AiTopUp;
const capture = (topUp: AiTopUp) => {
  latest = topUp;
};

interface ProbeProps {
  year: boolean;
  initial?: number | typeof NO_TOP_UP;
  allowNone?: boolean;
  customProblem?: string;
  onRender: (topUp: AiTopUp) => void;
}

function Probe({ year, initial = 50, allowNone = year, customProblem, onRender }: ProbeProps) {
  onRender(
    useAiTopUp({
      tokenPrice: 0.00001,
      initial,
      presets: year ? YEAR_PRESETS : TOP_UP_PRESETS_USD,
      allowNone,
      customProblem,
    }),
  );
  return null;
}

const render = (year: boolean, props: Partial<ProbeProps> = {}) =>
  act(() => root.render(<Probe year={year} onRender={capture} {...props} />));

beforeEach(() => {
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => act(() => root.unmount()));

describe('useAiTopUp grid', () => {
  it('offers "Don\'t top up" only where allowed, as a complete choice of nothing', () => {
    render(true);
    expect(latest.allowNone).toBe(true);
    expect(latest.presets).toEqual([20, 50]);
    act(() => latest.selectNone());
    expect(latest.selection).toBe(NO_TOP_UP);
    expect(latest.amountUsd).toBe(0);
    expect(latest.tokens).toBeNull();
    expect(latest.isComplete).toBe(true);
    expect(latest.validate()).toBeNull();
  });
});

/**
 * The paywall's opening choice when the backend waives the activation purchase
 * (CU-17tkuw63m09): "Don't top up", read from data that may land after the form
 * mounts, until the user picks.
 */
describe('useAiTopUp opening choice', () => {
  it('opens on "Don\'t top up" when that is the initial choice', () => {
    render(false, { initial: NO_TOP_UP, allowNone: true });
    expect(latest.selection).toBe(NO_TOP_UP);
    expect(latest.amountUsd).toBe(0);
    expect(latest.validate()).toBeNull();
  });

  it('says what is wrong with a custom amount in the words the surface gave', () => {
    render(false, { customProblem: 'Enter $10 or more to continue.' });
    act(() => latest.selectCustom());
    act(() => latest.setCustomUsd('9'));
    expect(latest.error).toBeNull();
    let problem: string | null = null;
    act(() => {
      problem = latest.validate();
    });
    expect(problem).toBe('Enter $10 or more to continue.');
    expect(latest.error).toBe('Enter $10 or more to continue.');
  });

  it('follows the initial choice until the user picks, then keeps the pick', () => {
    render(false);
    expect(latest.selection).toBe(50);

    render(false, { initial: NO_TOP_UP, allowNone: true });
    expect(latest.selection).toBe(NO_TOP_UP);

    act(() => latest.selectPreset(20));
    render(false, { initial: 50, allowNone: true });
    expect(latest.selection).toBe(20);

    act(() => latest.reset());
    expect(latest.selection).toBe(50);
  });
});
