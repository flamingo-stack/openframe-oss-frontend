/* oxlint-disable max-lines-per-function -- Over 150 lines in one function since before the limit (2026-11-23). Split
 * it by responsibility when you work on it, and never let it grow. */
'use client';

import {
  Button,
  Checkbox,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@flamingo-stack/openframe-frontend-core';
import { ModalV2Title } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import type React from 'react';
import { useState } from 'react';
import { SimpleModal } from '@/app/components/shared/simple-modal';
import type { MeshDesktop } from '@/lib/meshcentral/meshcentral-desktop';
import type { MeshTunnel } from '@/lib/meshcentral/meshcentral-tunnel';
import {
  FRAME_RATE_OPTIONS,
  QUALITY_OPTIONS,
  RemoteDesktopSettings,
  type RemoteSettingsConfig,
  SCALING_OPTIONS,
} from '@/lib/meshcentral/remote-settings';

interface RemoteSettingsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentSettings: RemoteSettingsConfig;
  desktopRef: React.MutableRefObject<MeshDesktop | null>;
  tunnelRef: React.MutableRefObject<MeshTunnel | null>;
  connectionState: number;
  onSettingsChange?: (settings: RemoteSettingsConfig) => void;
  /**
   * "Auto-hide toolbar": the session toolbar floats over the stream and slides
   * away when idle (windowed and fullscreen alike). A viewer preference, not a
   * stream setting - it applies as soon as it is toggled, needs no connection
   * and is not part of Save / Close.
   */
  autoHideToolbar: boolean;
  onAutoHideToolbarChange: (enabled: boolean) => void;
}

export function RemoteSettingsModal({
  open,
  onOpenChange,
  currentSettings,
  desktopRef,
  tunnelRef,
  connectionState,
  onSettingsChange,
  autoHideToolbar,
  onAutoHideToolbarChange,
}: RemoteSettingsModalProps) {
  const { toast } = useToast();
  const [settings, setSettings] = useState<RemoteSettingsConfig>(currentSettings);

  // Adopt a new settings object from the parent during render: an effect would
  // render the stale set once first, and this panel is a live control surface.
  const [lastSettings, setLastSettings] = useState(currentSettings);
  if (currentSettings !== lastSettings) {
    setLastSettings(currentSettings);
    setSettings(currentSettings);
  }

  const handleSaveSettings = () => {
    // The agent already has `currentSettings` (sent on connect and on every save). With none of them changed,
    // e.g. only "Auto-hide toolbar" ticked, which applied by itself, "Settings Applied" would announce a change
    // that never happened.
    const changed = (Object.keys(settings) as (keyof RemoteSettingsConfig)[]).some(
      key => settings[key] !== currentSettings[key],
    );
    if (!changed) {
      onOpenChange(false);
      return;
    }

    if (!tunnelRef.current || connectionState !== 3) {
      toast({
        title: 'Connection Required',
        description: 'Please wait for the remote desktop connection to establish',
        variant: 'destructive',
      });
      return;
    }

    try {
      const settingsManager = new RemoteDesktopSettings(settings);
      settingsManager.setWebSocket(tunnelRef.current);
      settingsManager.applySettings(settings);

      if (desktopRef.current) {
        desktopRef.current.setSwapMouseButtons?.(settings.swapMouseButtons);
        desktopRef.current.setUseRemoteKeyboardMap?.(settings.useRemoteKeyboardMap);
        desktopRef.current.setInvertScrollDirection?.(settings.invertScrollDirection);
      }

      onSettingsChange?.(settings);

      toast({
        title: 'Settings Applied',
        description: `Remote control settings updated. Est. bandwidth: ${settingsManager.estimateBandwidth()} KB/s`,
        variant: 'success',
        duration: 3000,
      });

      onOpenChange(false);
    } catch (_error) {
      toast({
        title: 'Settings Failed',
        description: 'Unable to apply remote control settings',
        variant: 'destructive',
      });
    }
  };

  const handleClose = () => {
    setSettings(currentSettings);
    onOpenChange(false);
  };

  return (
    <SimpleModal
      isOpen={open}
      onClose={handleClose}
      className="max-w-2xl"
      header={
        <>
          <ModalV2Title>Remote Control Settings</ModalV2Title>
          <p className="mt-1 text-ods-text-secondary text-h6">Configure quality, scaling, and keyboard preferences</p>
        </>
      }
      contentClassName="flex flex-col gap-[var(--spacing-system-l)]"
      footer={
        <>
          <Button variant="outline" onClick={handleClose}>
            Close
          </Button>
          <Button onClick={handleSaveSettings}>Save Settings</Button>
        </>
      }
    >
      <div className="space-y-4">
        {/* Quality and Scaling Row */}
        <div className="grid grid-cols-2 gap-4">
          {/* Quality Selector */}
          <div className="space-y-2">
            <Label variant="large" htmlFor="quality">
              Quality
            </Label>
            <Select
              value={String(settings.quality)}
              onValueChange={value => setSettings({ ...settings, quality: Number(value) })}
            >
              <SelectTrigger id="quality" className="bg-ods-card">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {QUALITY_OPTIONS.map(option => (
                  <SelectItem key={option.value} value={String(option.value)}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Scaling Selector */}
          <div className="space-y-2">
            <Label variant="large" htmlFor="scaling">
              Scaling
            </Label>
            <Select
              value={String(settings.scaling)}
              onValueChange={value => setSettings({ ...settings, scaling: Number(value) })}
            >
              <SelectTrigger id="scaling" className="bg-ods-card">
                <SelectValue>
                  {SCALING_OPTIONS.find(opt => opt.value === settings.scaling)?.label || '100%'}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {SCALING_OPTIONS.map(option => (
                  <SelectItem key={option.value} value={String(option.value)}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Frame Rate */}
        <div className="space-y-2">
          <Label variant="large" htmlFor="framerate">
            Frame Rate
          </Label>
          <Select
            value={settings.frameRate}
            onValueChange={value => setSettings({ ...settings, frameRate: value as RemoteSettingsConfig['frameRate'] })}
          >
            <SelectTrigger id="framerate" className="bg-ods-card">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {FRAME_RATE_OPTIONS.map(option => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Checkbox Options */}
        <div className="flex items-center space-x-3 rounded-lg border border-ods-border bg-ods-card p-4">
          <Checkbox
            id="invert-scroll"
            checked={settings.invertScrollDirection}
            onCheckedChange={checked => setSettings({ ...settings, invertScrollDirection: !!checked })}
          />
          <div className="flex-1">
            <Label variant="large" htmlFor="invert-scroll" className="cursor-pointer">
              Invert Scroll Direction
            </Label>
            <p className="text-ods-text-secondary text-h6">Reverse mouse wheel scroll direction</p>
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex items-center space-x-3 rounded-lg border border-ods-border bg-ods-card p-4">
            <Checkbox
              id="swap-mouse"
              checked={settings.swapMouseButtons}
              onCheckedChange={checked => setSettings({ ...settings, swapMouseButtons: !!checked })}
            />
            <div className="flex-1">
              <Label variant="large" htmlFor="swap-mouse" className="cursor-pointer">
                Swap Mouse Buttons
              </Label>
              <p className="text-ods-text-secondary text-h6">Reverse left and right mouse button functions</p>
            </div>
          </div>

          <div className="flex items-center space-x-3 rounded-lg border border-ods-border bg-ods-card p-4">
            <Checkbox
              id="keyboard-map"
              checked={settings.useRemoteKeyboardMap}
              onCheckedChange={checked => setSettings({ ...settings, useRemoteKeyboardMap: !!checked })}
            />
            <div className="flex-1">
              <Label variant="large" htmlFor="keyboard-map" className="cursor-pointer">
                Use Remote Keyboard Map
              </Label>
              <p className="text-ods-text-secondary text-h6">Use the remote device's keyboard layout</p>
            </div>
          </div>

          <div className="flex items-center space-x-3 rounded-lg border border-ods-border bg-ods-card p-4">
            <Checkbox
              id="auto-hide-toolbar"
              checked={autoHideToolbar}
              onCheckedChange={checked => onAutoHideToolbarChange(!!checked)}
            />
            <div className="flex-1">
              <Label variant="large" htmlFor="auto-hide-toolbar" className="cursor-pointer">
                Auto-hide Toolbar
              </Label>
              <p className="text-ods-text-secondary text-h6">
                Float the toolbar over the remote screen and hide it when idle. Move the mouse to the top edge to bring
                it back. Applies immediately.
              </p>
            </div>
          </div>
        </div>
      </div>
    </SimpleModal>
  );
}
