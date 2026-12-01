import type { SeatMap } from '@houseful/shared';
import { Maximize2, Minus, Plus } from 'lucide-react';
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { formatINR } from '../../utils/format';
import { IconButton, cn } from '../ui/primitives';
import {
  clamp,
  contentBounds,
  nearestInDirection,
  type Direction,
  type Seat,
  type SeatState,
} from './geometry';

const R = 8;
const MIN_ZOOM = 1;
const MAX_ZOOM = 6;
const TOUCH_SELECT_ZOOM = 2.2;

type Point = { x: number; y: number };

/** Distance and midpoint of a two-finger gesture, or undefined when fewer than two pointers are down. */
function pinch(points: Iterable<Point>): { dist: number; mid: Point } | undefined {
  const [a, b] = [...points];
  if (!a || !b) return undefined;
  return { dist: Math.hypot(a.x - b.x, a.y - b.y), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
}

interface View {
  k: number;
  tx: number;
  ty: number;
}

const SeatGlyph = memo(function SeatGlyph({
  seat,
  state,
  color,
  dimmed,
  focusable,
  label,
}: {
  seat: Seat;
  state: SeatState;
  color: string;
  dimmed: boolean;
  focusable: boolean;
  label: string;
}) {
  const { x, y } = seat;
  const interactive = state === 'available' || state === 'selected';
  const shape = seat.accessible ? (
    <rect x={x - R} y={y - R} width={R * 2} height={R * 2} rx={3} />
  ) : (
    <circle cx={x} cy={y} r={R} />
  );
  const style = {
    available: { fill: color, fillOpacity: 0.2, stroke: color, strokeWidth: 1.8 },
    selected: { fill: 'var(--ink)', stroke: 'var(--ink)', strokeWidth: 1.8 },
    mine: { fill: 'var(--ink)', stroke: 'var(--accent)', strokeWidth: 2.4 },
    held: { fill: 'url(#seat-held)', stroke: 'var(--seat-held)', strokeWidth: 1.4 },
    booked: { fill: 'var(--seat-booked)', stroke: 'none', strokeWidth: 0 },
  }[state];
  return (
    <g
      data-seat={seat.id}
      role="checkbox"
      aria-checked={state === 'selected' || state === 'mine'}
      aria-disabled={!interactive || undefined}
      aria-label={label}
      tabIndex={focusable ? 0 : -1}
      className={cn('seat outline-none', interactive && 'cursor-pointer', dimmed && 'opacity-25')}
      style={style}
    >
      {shape}
      {(state === 'selected' || state === 'mine') && (
        <path
          d={`M${x - 3.6} ${y + 0.2}l2.4 2.4 4.8-5`}
          fill="none"
          stroke="var(--bg)"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="animate-pop"
          style={{ transformOrigin: `${x}px ${y}px` }}
        />
      )}
      {state === 'booked' && (
        <path
          d={`M${x - 3} ${y - 3}l6 6M${x + 3} ${y - 3}l-6 6`}
          stroke="var(--bg)"
          strokeWidth={1.6}
          strokeLinecap="round"
        />
      )}
      {seat.accessible && state === 'available' && <circle cx={x} cy={y} r={2.2} fill={color} />}
    </g>
  );
});

export interface SeatMapViewProps {
  map: SeatMap;
  seats: Seat[];
  stateOf: (seat: Seat) => SeatState;
  onToggle: (seat: Seat) => void;
  tierFilter: number | null;
  sectionNames: Map<number, string>;
}

export function SeatMapView({ map, seats, stateOf, onToggle, tierFilter, sectionNames }: SeatMapViewProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const vb = useMemo(() => contentBounds(map, seats), [map, seats]);
  const [view, setView] = useState<View>({ k: 1, tx: 0, ty: 0 });
  const [focusId, setFocusId] = useState<number | null>(seats[0]?.id ?? null);
  const [hoverId, setHoverId] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const tiers = useMemo(() => new Map(map.tiers.map((t) => [t.id, t])), [map.tiers]);
  const byId = useMemo(() => new Map(seats.map((s) => [s.id, s])), [seats]);
  const gesture = useRef<{
    pointers: Map<number, { x: number; y: number }>;
    start?: { view: View; x: number; y: number; dist?: number } | undefined;
    seatId?: number | undefined;
    moved: boolean;
    touch: boolean;
  }>({
    pointers: new Map(),
    moved: false,
    touch: false,
  });

  const clampView = useCallback(
    (v: View): View => {
      const k = clamp(v.k, MIN_ZOOM, MAX_ZOOM);
      const cx = vb.minX + vb.width / 2;
      const cy = vb.minY + vb.height / 2;
      // Keep the centre of the viewport over the venue, so the map can never be dragged away entirely.
      return {
        k,
        tx: clamp(v.tx, cx - k * (vb.minX + vb.width), cx - k * vb.minX),
        ty: clamp(v.ty, cy - k * (vb.minY + vb.height), cy - k * vb.minY),
      };
    },
    [vb],
  );

  const toSvg = useCallback((clientX: number, clientY: number) => {
    const svg = svgRef.current;
    const m = svg?.getScreenCTM();
    if (!svg || !m) return { x: 0, y: 0 };
    const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  }, []);

  const zoomAt = useCallback(
    (factor: number, at?: { x: number; y: number }) =>
      setView((v) => {
        const p = at ?? { x: vb.minX + vb.width / 2, y: vb.minY + vb.height / 2 };
        const k = clamp(v.k * factor, MIN_ZOOM, MAX_ZOOM);
        const r = k / v.k;
        return clampView({ k, tx: p.x - (p.x - v.tx) * r, ty: p.y - (p.y - v.ty) * r });
      }),
    [vb, clampView],
  );

  // Ctrl/Cmd + wheel (and trackpad pinch, which browsers report the same way) zooms; plain scrolling still scrolls the page.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomAt(Math.exp(-e.deltaY * 0.0025), toSvg(e.clientX, e.clientY));
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, [zoomAt, toSvg]);

  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    const g = gesture.current;
    g.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    g.touch = e.pointerType === 'touch';
    const seatEl = (e.target as Element).closest('[data-seat]');
    g.seatId = g.pointers.size === 1 && seatEl ? Number(seatEl.getAttribute('data-seat')) : undefined;
    g.moved = false;
    const two = g.pointers.size === 2 ? pinch(g.pointers.values()) : undefined;
    g.start = { view, x: e.clientX, y: e.clientY, ...(two ? { dist: two.dist } : {}) };
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const g = gesture.current;
    if (!g.pointers.has(e.pointerId) || !g.start) {
      const seatEl = (e.target as Element).closest('[data-seat]');
      setHoverId(seatEl ? Number(seatEl.getAttribute('data-seat')) : null);
      return;
    }
    g.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const two = pinch(g.pointers.values());
    if (two && g.start.dist) {
      g.moved = true;
      const { dist } = two;
      const mid = toSvg(two.mid.x, two.mid.y);
      const base = g.start.view;
      const k = clamp(base.k * (dist / g.start.dist), MIN_ZOOM, MAX_ZOOM);
      const r = k / base.k;
      setView(clampView({ k, tx: mid.x - (mid.x - base.tx) * r, ty: mid.y - (mid.y - base.ty) * r }));
      return;
    }
    if (Math.hypot(e.clientX - g.start.x, e.clientY - g.start.y) > 5) g.moved = true;
    if (!g.moved) return;
    const a = toSvg(g.start.x, g.start.y);
    const b = toSvg(e.clientX, e.clientY);
    setView(
      clampView({ ...g.start.view, tx: g.start.view.tx + (b.x - a.x), ty: g.start.view.ty + (b.y - a.y) }),
    );
  };

  const onPointerUp = (e: PointerEvent<SVGSVGElement>) => {
    const g = gesture.current;
    g.pointers.delete(e.pointerId);
    if (g.pointers.size > 0) return;
    const seat = g.seatId !== undefined ? byId.get(g.seatId) : undefined;
    if (!g.moved && seat) {
      if (g.touch && view.k < TOUCH_SELECT_ZOOM) {
        // Seats are too small to tap accurately at overview zoom, so the first tap zooms in instead.
        const p = toSvg(e.clientX, e.clientY);
        zoomAt(TOUCH_SELECT_ZOOM / view.k + 0.4, p);
      } else {
        setFocusId(seat.id);
        onToggle(seat);
      }
    }
    g.start = undefined;
    setDragging(false);
  };

  const ensureVisible = useCallback(
    (seat: Seat) =>
      setView((v) => {
        const sx = seat.x * v.k + v.tx;
        const sy = seat.y * v.k + v.ty;
        const m = 40;
        const dx =
          sx < vb.minX + m ? vb.minX + m - sx : sx > vb.minX + vb.width - m ? vb.minX + vb.width - m - sx : 0;
        const dy =
          sy < vb.minY + m
            ? vb.minY + m - sy
            : sy > vb.minY + vb.height - m
              ? vb.minY + vb.height - m - sy
              : 0;
        return dx || dy ? clampView({ ...v, tx: v.tx + dx, ty: v.ty + dy }) : v;
      }),
    [vb, clampView],
  );

  const onKeyDown = (e: KeyboardEvent<SVGSVGElement>) => {
    const current = focusId !== null ? byId.get(focusId) : undefined;
    if (!current) return;
    if (e.key.startsWith('Arrow')) {
      e.preventDefault();
      const next = nearestInDirection(current, seats, e.key as Direction);
      if (next) {
        setFocusId(next.id);
        ensureVisible(next);
        requestAnimationFrame(() =>
          svgRef.current?.querySelector<SVGGElement>(`[data-seat="${next.id}"]`)?.focus(),
        );
      }
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onToggle(current);
    } else if (e.key === '+' || e.key === '=') zoomAt(1.4);
    else if (e.key === '-') zoomAt(1 / 1.4);
  };

  const describe = useCallback(
    (s: Seat, state: SeatState) => {
      const tier = tiers.get(s.tierId);
      const status = {
        available: 'available',
        selected: 'selected',
        mine: 'held for you',
        held: 'held by another buyer',
        booked: 'booked',
      }[state];
      return `${sectionNames.get(s.sectionId) ?? ''}, row ${s.row}, seat ${s.number}, ${tier?.name ?? ''} ${tier ? formatINR(tier.price) : ''}, ${s.accessible ? 'wheelchair accessible, ' : ''}${status}`;
    },
    [tiers, sectionNames],
  );

  const info = hoverId ?? focusId;
  const infoSeat = info !== null ? byId.get(info) : undefined;
  const infoTier = infoSeat ? tiers.get(infoSeat.tierId) : undefined;
  const stage = map.stage;

  return (
    <div
      className="relative aspect-[var(--map-ratio)] max-h-[75dvh] w-full overflow-hidden rounded-lg border border-line bg-surface lg:aspect-auto lg:h-full lg:max-h-none"
      style={{ '--map-ratio': `${vb.width} / ${vb.height}` } as React.CSSProperties}
    >
      <svg
        ref={svgRef}
        viewBox={`${vb.minX} ${vb.minY} ${vb.width} ${vb.height}`}
        className="h-full w-full touch-none select-none"
        role="group"
        aria-label={`Seat map for ${map.venue.name}. Use arrow keys to move between seats and Enter to select.`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={() => setHoverId(null)}
        onKeyDown={onKeyDown}
      >
        <defs>
          <pattern
            id="seat-held"
            patternUnits="userSpaceOnUse"
            width="4"
            height="4"
            patternTransform="rotate(45)"
          >
            <rect width="4" height="4" fill="var(--seat-held)" fillOpacity="0.25" />
            <line x1="0" y1="0" x2="0" y2="4" stroke="var(--seat-held)" strokeWidth="2.2" />
          </pattern>
        </defs>
        <g
          transform={`matrix(${view.k} 0 0 ${view.k} ${view.tx} ${view.ty})`}
          style={{ transition: dragging ? undefined : 'transform 180ms ease-out' }}
        >
          {stage.shape === 'oval' ? (
            <ellipse
              cx={stage.x + stage.width / 2}
              cy={stage.y + stage.height / 2}
              rx={stage.width / 2}
              ry={stage.height / 2}
              fill="var(--success-soft)"
              stroke="var(--success)"
              strokeOpacity={0.4}
              strokeWidth={2}
            />
          ) : (
            <rect
              x={stage.x}
              y={stage.y}
              width={stage.width}
              height={stage.height}
              rx={10}
              fill="var(--ink)"
            />
          )}
          <text
            x={stage.x + stage.width / 2}
            y={stage.y + stage.height / 2}
            textAnchor="middle"
            dominantBaseline="central"
            className="font-mono text-[15px] font-bold tracking-[0.3em] uppercase"
            fill={stage.shape === 'oval' ? 'var(--success)' : 'var(--bg)'}
          >
            {map.venue.stageLabel}
          </text>
          {map.sections.map((s) => (
            <path
              key={s.id}
              d={s.outline}
              fill="var(--surface-2)"
              stroke="var(--line)"
              strokeWidth={1.2}
              strokeLinejoin="round"
            />
          ))}
          {seats.map((s) => {
            const state = stateOf(s);
            return (
              <SeatGlyph
                key={s.id}
                seat={s}
                state={state}
                color={tiers.get(s.tierId)?.color ?? '#888888'}
                dimmed={tierFilter !== null && s.tierId !== tierFilter}
                focusable={s.id === focusId}
                label={describe(s, state)}
              />
            );
          })}
          {map.sections.map((s) => (
            <text
              key={s.id}
              x={s.label.x}
              y={s.label.y}
              textAnchor="middle"
              dominantBaseline="central"
              className="pointer-events-none font-mono text-[12px] font-bold tracking-[0.18em] uppercase"
              fill="var(--ink-2)"
            >
              {s.name}
            </text>
          ))}
        </g>
      </svg>

      <div className="absolute top-3 right-3 flex flex-col gap-1.5">
        <IconButton
          icon={Plus}
          label="Zoom in"
          onClick={() => zoomAt(1.4)}
          disabled={view.k >= MAX_ZOOM}
          className="shadow-sm"
        />
        <IconButton
          icon={Minus}
          label="Zoom out"
          onClick={() => zoomAt(1 / 1.4)}
          disabled={view.k <= MIN_ZOOM}
          className="shadow-sm"
        />
        <IconButton
          icon={Maximize2}
          label="Reset view"
          onClick={() => setView({ k: 1, tx: 0, ty: 0 })}
          disabled={view.k === 1 && view.tx === 0 && view.ty === 0}
          className="shadow-sm"
        />
      </div>

      <div className="pointer-events-none absolute right-3 bottom-3 left-3 flex flex-wrap items-end justify-between gap-2">
        <div
          aria-live="polite"
          className="min-h-[52px] rounded-md border border-line bg-surface/95 px-3 py-2 text-sm shadow-sm"
        >
          {infoSeat ? (
            <>
              <p className="font-semibold">
                {sectionNames.get(infoSeat.sectionId)} · Row {infoSeat.row} · Seat {infoSeat.number}
              </p>
              <p className="text-ink-2">
                {infoTier?.name} ·{' '}
                <span className="font-mono tabular">{infoTier ? formatINR(infoTier.price) : ''}</span>
                {infoSeat.accessible && ' · Wheelchair space'}
              </p>
            </>
          ) : (
            <p className="text-ink-2">
              <span className="sm:hidden">Tap the map to zoom in</span>
              <span className="hidden sm:inline">Hover or tab to a seat for details</span>
            </p>
          )}
        </div>
        <p className="hidden rounded-md bg-surface/95 px-2 py-1 text-xs text-muted sm:block">
          Drag to pan · Ctrl + scroll to zoom
        </p>
      </div>
    </div>
  );
}
