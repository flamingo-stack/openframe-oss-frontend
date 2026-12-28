'use client';

import { useEffect, useRef, useState } from 'react';
import { getFullImageUrl } from '@/lib/image-url';
import { deleteWithAuth, uploadWithAuth } from '@/lib/upload-with-auth';
import { BRAND_ICON_KEYS, BRAND_ICONS, type BrandIconKey, type Branding } from '../types/branding';
import { checkBrandIcon, UNREADABLE } from '../utils/check-brand-icon';

/** An unsaved change to one icon. */
type IconEdit = { type: 'upload'; file: File; url: string; warnings: string[] } | { type: 'clear' };

/** A file that was refused. `url` when the browser can draw it, so the menu bar preview shows why. */
interface RefusedIcon {
  reason: string;
  url?: string;
}

/** An icon saved on this page, shown until `branding` stops returning the hash it `replaced`. */
interface SavedIcon {
  url: string | undefined;
  replaced: string | null;
}

type PerIcon<T> = Partial<Record<BrandIconKey, T>>;

export interface BrandIconField {
  /** What the field and the previews show: the staged file, else the saved icon. `undefined` = OpenFrame's. */
  url: string | undefined;
  warnings: string[];
  refused: RefusedIcon | undefined;
  checking: boolean;
}

/** One icon's change, ready to be sent. */
export interface IconChange {
  key: BrandIconKey;
  save: () => Promise<void>;
  /** The brand read back already has this change. */
  isIn: (branding: Branding | null) => boolean;
}

/**
 * The three icons and their unsaved edits. A picked file is checked first and only then staged, so a refused one leaves
 * what was there. Nothing is sent before Save.
 */
export function useBrandIcons(branding: Branding | null) {
  const [edits, setEdits] = useState<PerIcon<IconEdit>>({});
  const [refused, setRefused] = useState<PerIcon<RefusedIcon>>({});
  const [saved, setSaved] = useState<PerIcon<SavedIcon>>({});
  const [checking, setChecking] = useState<PerIcon<boolean>>({});
  // The latest pick of each icon: a check that answers after a newer pick (or a Cancel) is dropped.
  const picks = useRef<PerIcon<number>>({});
  const objectUrls = useRef(new Set<string>());

  useEffect(() => {
    const urls = objectUrls.current;
    return () => {
      for (const url of urls) URL.revokeObjectURL(url);
      urls.clear();
    };
  }, []);

  const toObjectUrl = (file: File) => {
    const url = URL.createObjectURL(file);
    objectUrls.current.add(url);
    return url;
  };

  const startPick = (key: BrandIconKey) => {
    const pick = (picks.current[key] ?? 0) + 1;
    picks.current[key] = pick;
    return pick;
  };

  const savedUrl = (key: BrandIconKey): string | undefined => {
    const icon = branding?.icons[key] ?? null;
    const local = saved[key];
    if (local && (icon?.hash ?? null) === local.replaced) return local.url;
    return getFullImageUrl(icon?.imageUrl, icon?.hash);
  };

  const pick = async (key: BrandIconKey, file: File) => {
    const id = startPick(key);
    setChecking(prev => ({ ...prev, [key]: true }));
    const check = await checkBrandIcon(key, file);
    // Only the menu bar preview draws a refused file, and never a damaged one: Firefox would draw what is left of it.
    const drawable = !check.ok && key === 'menuBarIconMacos' && check.reason !== UNREADABLE && (await isDrawable(file));
    if (picks.current[key] !== id) return;

    setChecking(prev => ({ ...prev, [key]: false }));
    if (check.ok) {
      setRefused(prev => ({ ...prev, [key]: undefined }));
      setEdits(prev => ({
        ...prev,
        [key]: { type: 'upload', file, url: toObjectUrl(file), warnings: check.warnings },
      }));
    } else {
      setRefused(prev => ({
        ...prev,
        [key]: { reason: check.reason, url: drawable ? toObjectUrl(file) : undefined },
      }));
    }
  };

  const clear = (key: BrandIconKey) => {
    startPick(key);
    setChecking(prev => ({ ...prev, [key]: false }));
    setRefused(prev => ({ ...prev, [key]: undefined }));
    // With nothing saved there is nothing to delete: dropping the staged file is all.
    setEdits(prev => ({ ...prev, [key]: savedUrl(key) ? { type: 'clear' } : undefined }));
  };

  /** Cancel: every unsaved edit goes. */
  const discard = () => {
    for (const key of BRAND_ICON_KEYS) startPick(key);
    setChecking({});
    setRefused({});
    setEdits({});
  };

  const changes = (): IconChange[] =>
    BRAND_ICON_KEYS.flatMap(key => {
      const edit = edits[key];
      if (!edit) return [];
      const replaced = branding?.icons[key]?.hash ?? null;
      const { endpoint } = BRAND_ICONS[key];
      return {
        key,
        save: async () => {
          if (edit.type === 'upload') await uploadWithAuth(endpoint, edit.file);
          else await deleteWithAuth(endpoint);
          setSaved(prev => ({ ...prev, [key]: { url: edit.type === 'upload' ? edit.url : undefined, replaced } }));
          setEdits(prev => ({ ...prev, [key]: undefined }));
        },
        isIn: next => {
          const icon = next?.icons[key] ?? null;
          return edit.type === 'upload' ? icon !== null && icon.hash !== replaced : icon === null;
        },
      };
    });

  const field = (key: BrandIconKey): BrandIconField => {
    const edit = edits[key];
    return {
      url: edit ? (edit.type === 'upload' ? edit.url : undefined) : savedUrl(key),
      warnings: edit?.type === 'upload' ? edit.warnings : [],
      refused: refused[key],
      checking: checking[key] ?? false,
    };
  };

  return {
    savedUrls: perIcon(savedUrl),
    fields: perIcon(field),
    hasEdits: BRAND_ICON_KEYS.some(key => edits[key]),
    isChecking: BRAND_ICON_KEYS.some(key => checking[key]),
    pick,
    clear,
    discard,
    changes,
  };
}

function perIcon<T>(read: (key: BrandIconKey) => T): Record<BrandIconKey, T> {
  return {
    appIcon: read('appIcon'),
    trayIconWindows: read('trayIconWindows'),
    menuBarIconMacos: read('menuBarIconMacos'),
  };
}

async function isDrawable(file: File): Promise<boolean> {
  try {
    (await createImageBitmap(file)).close();
    return true;
  } catch {
    return false;
  }
}
