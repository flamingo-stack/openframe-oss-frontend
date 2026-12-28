'use client';

import { Component, type ReactNode } from 'react';
import { recordChipFailure } from './record-chip-failures';

interface RecordChipBoundaryProps {
  /** The record's key in the failure record (`recordChipKey`). */
  recordKey: string;
  /** The `fetchKey` the chip read with: its failure counts once for every chip of the record that read with it. */
  fetchKey: number | undefined;
  fallback: ReactNode;
  children: ReactNode;
}

interface RecordChipBoundaryState {
  failed: boolean;
}

/**
 * A record chip's error boundary: shows the plain chip when the read fails, and writes the failure down so the chip's
 * next mount knows when to try again (`record-chip-failures`). The lib's `ErrorBoundary` has no hook for that. React
 * reports the caught error itself, once per failed read.
 */
export class RecordChipBoundary extends Component<RecordChipBoundaryProps, RecordChipBoundaryState> {
  state: RecordChipBoundaryState = { failed: false };

  static getDerivedStateFromError(): RecordChipBoundaryState {
    return { failed: true };
  }

  componentDidCatch(): void {
    recordChipFailure(this.props.recordKey, this.props.fetchKey);
  }

  render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
