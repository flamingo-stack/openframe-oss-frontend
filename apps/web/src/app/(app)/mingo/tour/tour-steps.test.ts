import { extractRecordLinks } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import { describe, expect, it } from 'vitest';
import { needsDevice, TOUR_STEPS, type TourAction, tourPrompt } from './tour-steps';

const action = (id: string): TourAction => {
  const found = TOUR_STEPS.flatMap(step => step.actions).find(a => a.id === id);
  if (!found) throw new Error(`no tour action ${id}`);
  return found;
};

describe('tourPrompt', () => {
  it('names the first device by its record link, what the composer commits', () => {
    expect(tourPrompt(action('check-device'), { mentionId: 'm-1', name: 'mac' })).toBe(
      'Check [mac](record://device/m-1): OS, uptime, CPU, memory and free disk. Tell me if anything needs attention.',
    );
    expect(tourPrompt(action('incidents-on-device'), { mentionId: 'm-1', name: 'mac' })).toBe(
      'Are there open incidents on [mac](record://device/m-1)? Show severity and what you saw.',
    );
  });

  it('has nothing to send for a device prompt without the device: Mingo refuses "my device"', () => {
    expect(tourPrompt(action('check-device'), null)).toBeNull();
    expect(tourPrompt(action('errors-since-install'), null)).toBeNull();
  });

  it('tells the chips that wait for the device from the others', () => {
    expect(needsDevice(action('check-device'))).toBe(true);
    expect(needsDevice(action('flush-dns'))).toBe(true);
    expect(needsDevice(action('critical-first'))).toBe(false);
    expect(needsDevice(action('kb-folders'))).toBe(false);
  });

  it('sends a prompt that is not about the device as written', () => {
    expect(tourPrompt(action('critical-first'), { mentionId: 'm-1', name: 'mac' })).toBe(
      'Show all open incidents, critical and high first, and who owns them.',
    );
    expect(tourPrompt(action('kb-folders'), null)).not.toContain('record://');
  });

  it('links the device in every device prompt with a record link the renderer draws', () => {
    for (const step of TOUR_STEPS) {
      for (const a of step.actions) {
        if (typeof a.prompt === 'string') continue;
        const text = tourPrompt(a, { mentionId: 'abc123', name: 'mac' }) ?? '';
        expect(text).not.toContain('my device');
        const links = extractRecordLinks(text);
        expect(links).toMatchObject([{ type: 'device', id: 'abc123', label: 'mac' }]);
      }
    }
  });
});
