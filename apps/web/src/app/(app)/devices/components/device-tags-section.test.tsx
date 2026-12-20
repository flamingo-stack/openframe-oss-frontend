import { LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { afterEach, describe, expect, it } from 'vitest';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import { EMPTY_VALUE } from '@/lib/empty-value';
import type { Device } from '../types/device.types';
import { DeviceTagsSection } from './device-tags-section';

const device = (tags: { tagId: string; key: string; values: string[] }[]) => ({ tags }) as unknown as Device;

afterEach(unmountAll);

describe('Device Tags: one section, whatever the device has', () => {
  it('names each tag value', () => {
    const { container } = mount(
      <DeviceTagsSection device={device([{ tagId: 't', key: 'site', values: ['a', 'b'] }])} />,
    );
    expect(container.textContent).toContain('site:a');
    expect(container.textContent).toContain('site:b');
  });

  it('keeps its place with the empty mark on a device with no tags', () => {
    const { container } = mount(<DeviceTagsSection device={device([])} />);
    expect(container.textContent).toBe(`Device Tags${EMPTY_VALUE}`);
  });

  it('draws bars, not the empty mark, while the device is read', () => {
    const { container } = mount(
      <LoadingWhen loading>
        <DeviceTagsSection device={null} />
      </LoadingWhen>,
    );
    expect(container.textContent).not.toContain(EMPTY_VALUE);
    expect(container.querySelectorAll('[data-loading-item]').length).toBeGreaterThan(0);
  });
});
