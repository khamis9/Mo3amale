"use client"

import { useRef, type ReactNode } from 'react';

/** A panel divider supports pointer dragging and keyboard resizing without crowding the desk. */
export function ResizablePanel({ id, label, side, width, onWidthChange, minWidth, maxWidth, className, children }: {
  id: string; label: string; side: 'start' | 'end'; width: number; onWidthChange: (width: number) => void;
  minWidth: number; maxWidth: number; className: string; children: ReactNode;
}) {
  const panel = useRef<HTMLElement>(null);
  const drag = useRef<{ x: number; width: number; direction: number } | null>(null);
  function direction() {
    const rtl = panel.current && getComputedStyle(panel.current).direction === 'rtl';
    return (side === 'start' ? 1 : -1) * (rtl ? -1 : 1);
  }
  function resize(next: number) {
    const el = panel.current;
    const siblings = el?.parentElement ? Array.from(el.parentElement.children).filter((s) => s !== el && s.matches('[data-resizable-panel]')) : [];
    const occupied = siblings.reduce((sum, s) => sum + s.getBoundingClientRect().width, 0);
    const available = (el?.parentElement?.clientWidth ?? window.innerWidth) - occupied - 360;
    const ceiling = Math.max(minWidth, Math.min(maxWidth, available, window.innerWidth * .35));
    onWidthChange(Math.round(Math.max(minWidth, Math.min(ceiling, next))));
  }
  return <aside ref={panel} id={id} aria-label={label} data-resizable-panel className={`resizable-panel ${className}`} style={{ width, maxWidth: '35vw' }}>
    {children}
    <div role="separator" aria-label={`Resize ${label.toLowerCase()}`} aria-controls={id} aria-orientation="vertical" aria-valuemin={minWidth} aria-valuemax={maxWidth} aria-valuenow={width} aria-valuetext={`${width} pixels`} tabIndex={0}
      className={`panel-resize-handle panel-resize-${side}`}
      onPointerDown={(e) => { if (!e.isPrimary || e.button !== 0) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, width: panel.current?.getBoundingClientRect().width ?? width, direction: direction() }; e.currentTarget.dataset.dragging = 'true'; }}
      onPointerMove={(e) => { if (drag.current) resize(drag.current.width + (e.clientX - drag.current.x) * drag.current.direction); }}
      onPointerUp={(e) => { drag.current = null; delete e.currentTarget.dataset.dragging; if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId); }}
      onPointerCancel={(e) => { drag.current = null; delete e.currentTarget.dataset.dragging; }}
      onLostPointerCapture={(e) => { drag.current = null; delete e.currentTarget.dataset.dragging; }}
      onKeyDown={(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); resize(width + (e.key === 'ArrowRight' ? 1 : -1) * direction() * (e.shiftKey ? 50 : 16)); } else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); resize(e.key === 'Home' ? minWidth : maxWidth); } }}><span/></div>
  </aside>;
}
