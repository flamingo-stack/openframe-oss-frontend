'use client';

import type { Terminal } from '@xterm/xterm';
import { useEffect, useRef, useState } from 'react';
import {
  DesktopRecordingRenderer,
  loadSessionSegments,
  McrecPlayer,
  type ParsedRecording,
  type RecordingPlaybackSpeed,
  type RecordingPlayerState,
  type RecordingTimeline,
  TerminalRecordingRenderer,
} from '@/lib/meshcentral/recording';

const SPEEDS: RecordingPlaybackSpeed[] = [0.5, 1, 2, 4];

/** A seek that lands sooner never shows as 'seeking': no dimmed frame or disabled controls flash on each click. */
const SEEK_BUSY_DELAY_MS = 150;

export interface UseRecordingPlayerResult {
  /** The player's state, except that a seek keeps the state it started from for its first {@link SEEK_BUSY_DELAY_MS}. */
  state: RecordingPlayerState;
  currentMs: number;
  durationMs: number;
  speed: RecordingPlaybackSpeed;
  /** Protocol of the loaded recording; null until one is loaded. */
  protocol: 1 | 2 | null;
  /** Where the loaded files sit in wall-clock time, to place server times on the track; null until one is loaded. */
  timeline: RecordingTimeline | null;
  /** The recorded screen's size as the frame on screen has it; null until a desktop frame is drawn, and for a terminal. */
  resolution: { width: number; height: number } | null;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  terminalHostRef: React.RefObject<HTMLDivElement | null>;
  /**
   * Load a session's files, oldest first, into one timeline: playback can start
   * on the first while the rest are fetched one by one and appended. A file that
   * cannot be fetched is skipped and counted; if none loads, the first error is
   * thrown.
   */
  loadSegments: (sources: ReadonlyArray<() => Promise<ArrayBuffer>>) => Promise<{ failed: number }>;
  togglePlay: () => void;
  seek: (ms: number) => void;
  /** Jump to a wall-clock time, such as a session event's; one in a file still downloading lands once it arrives. */
  seekToTime: (atMs: number) => void;
  stepBack: () => void;
  stepForward: () => void;
  setSpeed: (speed: RecordingPlaybackSpeed) => void;
  cycleSpeed: () => void;
}

/**
 * Owns one `McrecPlayer` for the recording page. The player instance lives in
 * a ref; React state mirrors only what the controls render (state, time,
 * duration, speed). The renderer is created on `loadSegments` from the first
 * file's protocol: desktop draws into `canvasRef`, terminal lazily boots xterm into
 * `terminalHostRef` (read-only, `disableStdin`).
 */
export function useRecordingPlayer(): UseRecordingPlayerResult {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const terminalHostRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<McrecPlayer | null>(null);
  const terminalRef = useRef<Terminal | null>(null);
  /** Bumped by every load, so an older one still downloading stops feeding the player. */
  const loadGenerationRef = useRef(0);

  const [state, setState] = useState<RecordingPlayerState>('empty');
  const [currentMs, setCurrentMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);
  const [speed, setSpeedState] = useState<RecordingPlaybackSpeed>(1);
  const [protocol, setProtocol] = useState<1 | 2 | null>(null);
  const [timeline, setTimeline] = useState<RecordingTimeline | null>(null);
  const [resolution, setResolution] = useState<{ width: number; height: number } | null>(null);
  const showResolution = (width: number, height: number) =>
    setResolution(prev => (prev?.width === width && prev.height === height ? prev : { width, height }));
  const showTimeline = (recording: ParsedRecording) =>
    setTimeline({ baseTimeMs: recording.baseTimeMs, durationMs: recording.durationMs, spans: recording.spans });

  useEffect(() => {
    let seekBusyTimer: ReturnType<typeof setTimeout> | null = null;
    const showState = (next: RecordingPlayerState) => {
      if (seekBusyTimer !== null) clearTimeout(seekBusyTimer);
      seekBusyTimer = null;
      if (next === 'seeking') seekBusyTimer = setTimeout(() => setState('seeking'), SEEK_BUSY_DELAY_MS);
      else setState(next);
    };
    const player = new McrecPlayer({
      onState: showState,
      onTime: setCurrentMs,
      onDuration: setDurationMs,
    });
    playerRef.current = player;
    return () => {
      player.dispose();
      if (seekBusyTimer !== null) clearTimeout(seekBusyTimer);
      playerRef.current = null;
      terminalRef.current?.dispose();
      terminalRef.current = null;
    };
  }, []);

  const attachRenderer = async (player: McrecPlayer, recording: ParsedRecording) => {
    if (recording.protocol === 2) {
      const canvas = canvasRef.current;
      if (!canvas) throw new Error('Player canvas is not mounted');
      player.attachRenderer(new DesktopRecordingRenderer(canvas, showResolution));
    } else {
      setResolution(null);
      const host = terminalHostRef.current;
      if (!host) throw new Error('Terminal host is not mounted');
      if (!terminalRef.current) {
        const [{ Terminal: XtermTerminal }, { FitAddon }] = await Promise.all([
          import('@xterm/xterm'),
          import('@xterm/addon-fit'),
        ]);
        const term = new XtermTerminal({
          fontFamily: 'monospace',
          theme: { background: '#000000' },
          disableStdin: true,
        });
        const fit = new FitAddon();
        term.loadAddon(fit);
        term.open(host);
        try {
          fit.fit();
        } catch {
          // The host can lack layout on the first frame; the size is cosmetic.
        }
        terminalRef.current = term;
      }
      player.attachRenderer(new TerminalRecordingRenderer(terminalRef.current));
    }

    setProtocol(recording.protocol);
  };

  const loadSegments = (sources: ReadonlyArray<() => Promise<ArrayBuffer>>) => {
    const generation = ++loadGenerationRef.current;
    const isCurrent = () => generation === loadGenerationRef.current && playerRef.current !== null;
    playerRef.current?.cancelWait();
    return loadSessionSegments(sources, {
      isCurrent,
      start: async (recording, complete) => {
        const player = playerRef.current;
        if (!player) return;
        await attachRenderer(player, recording);
        if (!isCurrent()) return;
        player.loadParsed(recording, { complete });
        showTimeline(recording);
      },
      extend: (recording, complete) => {
        playerRef.current?.extend(recording, complete);
        showTimeline(recording);
      },
    });
  };

  const togglePlay = () => {
    const player = playerRef.current;
    if (!player) return;
    if (player.state === 'playing') player.pause();
    else player.play();
  };

  const seek = (ms: number) => {
    void playerRef.current?.seek(ms);
  };

  const seekToTime = (atMs: number) => {
    void playerRef.current?.seekToTime(atMs);
  };

  const setSpeed = (next: RecordingPlaybackSpeed) => {
    playerRef.current?.setSpeed(next);
    setSpeedState(next);
  };

  const cycleSpeed = () => {
    const index = SPEEDS.indexOf(speed);
    setSpeed(SPEEDS[(index + 1) % SPEEDS.length]);
  };

  return {
    state,
    currentMs,
    durationMs,
    speed,
    protocol,
    timeline,
    resolution,
    canvasRef,
    terminalHostRef,
    loadSegments,
    togglePlay,
    seek,
    seekToTime,
    stepBack: () => {
      void playerRef.current?.stepBack();
    },
    stepForward: () => {
      void playerRef.current?.stepForward();
    },
    setSpeed,
    cycleSpeed,
  };
}
