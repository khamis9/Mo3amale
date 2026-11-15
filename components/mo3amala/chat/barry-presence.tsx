"use client"

import { BarryAvatar } from '../barry-avatar';

/** Barry's presence reflects real busy/idle state; decorative motion never implies progress. */
export function BarryPresence({ busy, status, compact = false }: { busy: boolean; status: string; compact?: boolean }) {
  return <div className={`barry-presence ${busy ? 'is-working' : ''} ${compact ? 'is-compact' : ''}`}>
    <div className="barry-orbit" aria-hidden><span/><span/><span/></div>
    <div className="barry-presence-core"><BarryAvatar size={compact ? 'lg' : 'hero'} state={busy ? 'reading' : 'idle'} decorative/></div>
    {!compact && <div className="barry-presence-caption"><span className={`size-1.5 rounded-full bg-barry ${busy ? 'motion-safe:animate-pulse' : ''}`}/><span>{status}</span></div>}
  </div>;
}
