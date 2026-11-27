/**
 * ============================================================================
 * SKYNEST 3D FLIGHT SEAT BOOKING — MAIN APPLICATION
 * ============================================================================
 * Orchestrates:
 * - Centralized flight/seat/sky inventory from CABIN_CONFIG
 * - Isolated Three.js + GSAP 3D cabin, wings & sky viewport with WebGL fallback
 * - Accessible 2D seat map toggle
 * - Collapsible camera & sky dock (Cabin view / First / Business / Economy /
 *   Exterior view + Day / Sunset / Night toggle + legend)
 * - High-contrast dark panels legible across all three sky modes
 * - Responsive booking sidebar (desktop) / bottom sheet (mobile)
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  ChevronDown,
  ChevronUp,
  Eye,
  Grid2x2,
  Loader2,
  Moon,
  Plane,
  RotateCcw,
  SkipForward,
  Sun,
  Sunset,
} from 'lucide-react';
import {
  CABIN_CONFIG,
  CameraPresetId,
  SeatData,
  SkyModeId,
  calculateFareBreakdown,
  formatINR,
  generateCabinSeats,
} from './config/cabinConfig';
import { HoverSeatPayload, SkyNestCabinEngine } from './three/cabinScene';
import { SeatMap2D } from './components/SeatMap2D';
import { BookingPanel, BookingStep } from './components/BookingPanel';

type ViewMode = '3d' | '2d';

const CAMERA_PRESET_ORDER: CameraPresetId[] = [
  'overview',
  'top',
  'first',
  'business',
  'economy',
  'exterior',
];

const SKY_MODE_ORDER: SkyModeId[] = ['day', 'sunset', 'night'];

export default function App() {
  // Deterministic cabin seat inventory (136 seats: First 4, Business 12, Economy 120)
  const seats = useMemo(() => generateCabinSeats(), []);

  // Core UI & booking state
  const [viewMode, setViewMode] = useState<ViewMode>('3d');
  const [skyMode, setSkyMode] = useState<SkyModeId>('day');
  const [selectedSeatIds, setSelectedSeatIds] = useState<string[]>([]);
  const [bookingStep, setBookingStep] = useState<BookingStep>('seats');
  const [selectionNotice, setSelectionNotice] = useState<string | null>(null);

  // 3D scene status & HUD state
  const [isLoading3D, setIsLoading3D] = useState(true);
  const [webglUnavailableReason, setWebglUnavailableReason] = useState<string | null>(null);
  const [isIntroPlaying, setIsIntroPlaying] = useState(false);
  const [activePreset, setActivePreset] = useState<CameraPresetId | null>('overview');
  const [activeSeatView, setActiveSeatView] = useState<SeatData | null>(null);
  const [hoveredSeat, setHoveredSeat] = useState<HoverSeatPayload | null>(null);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [reducedMotion, setReducedMotion] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

  // Isolated refs so React UI updates never re-initialize the WebGL renderer
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SkyNestCabinEngine | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const bookingStepRef = useRef<BookingStep>(bookingStep);
  bookingStepRef.current = bookingStep;

  // Derived selected seats & live INR fare breakdown
  const selectedSeats = useMemo(() => {
    const byId = new Map(seats.map((s) => [s.id, s]));
    return selectedSeatIds.map((id) => byId.get(id)).filter(Boolean) as SeatData[];
  }, [seats, selectedSeatIds]);

  const fare = useMemo(() => calculateFareBreakdown(selectedSeats), [selectedSeats]);

  const showNotice = useCallback((message: string) => {
    setSelectionNotice(message);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setSelectionNotice(null);
      noticeTimerRef.current = null;
    }, 3600);
  }, []);

  // Seat toggle handler shared by both 3D raycast clicks and 2D accessible map
  const handleToggleSeat = useCallback(
    (seat: SeatData) => {
      if (bookingStepRef.current === 'confirmed') {
        showNotice('Demo booking already confirmed. Start a new demo booking to change seats.');
        return;
      }
      if (seat.isBooked) {
        showNotice(`Seat ${seat.id} is already booked and unavailable.`);
        return;
      }

      setSelectedSeatIds((prev) => {
        if (prev.includes(seat.id)) {
          return prev.filter((id) => id !== seat.id);
        }
        if (prev.length >= CABIN_CONFIG.bookingRules.maxSeatsPerBooking) {
          showNotice(
            `You can select up to ${CABIN_CONFIG.bookingRules.maxSeatsPerBooking} seats per booking.`
          );
          return prev;
        }
        setSelectionNotice(null);
        return [...prev, seat.id];
      });
    },
    [showNotice]
  );

  const toggleSeatRef = useRef(handleToggleSeat);
  toggleSeatRef.current = handleToggleSeat;

  // Listen to OS/browser prefers-reduced-motion changes
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => {
      setReducedMotion(e.matches);
      engineRef.current?.setReducedMotion(e.matches);
    };
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  // Initialize Three.js + GSAP 3D Cabin, Wings & Sky Engine once on mount
  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    const engine = new SkyNestCabinEngine(mountEl, seats, reducedMotion, skyMode, {
      onReady: () => setIsLoading3D(false),
      onWebGLUnavailable: (reason) => {
        setWebglUnavailableReason(reason);
        setIsLoading3D(false);
        setViewMode('2d');
      },
      onSeatHover: (payload) => setHoveredSeat(payload),
      onSeatClick: (seat) => toggleSeatRef.current(seat),
      onIntroStateChange: (playing) => setIsIntroPlaying(playing),
      onActivePresetChange: (preset) => setActivePreset(preset),
      onSeatViewChange: (seat) => setActiveSeatView(seat),
    });

    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seats]);

  // Synchronize selected seat lift & glow to 3D instanced meshes
  useEffect(() => {
    engineRef.current?.setSelectedSeats(selectedSeatIds);
  }, [selectedSeatIds]);

  // Synchronize Day / Sunset / Night sky mode smoothly to 3D engine
  useEffect(() => {
    engineRef.current?.setSkyMode(skyMode);
  }, [skyMode]);

  // Keyboard shortcuts: H toggles bottom control dock, Escape exits seat view or exterior view
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      } else if (e.key === 'Escape') {
        if (activeSeatView) {
          engineRef.current?.exitSeatView();
        } else if (activePreset === 'exterior') {
          engineRef.current?.focusCameraPreset('overview');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeSeatView, activePreset]);

  const handleRemoveSeat = useCallback((seatId: string) => {
    setSelectedSeatIds((prev) => prev.filter((id) => id !== seatId));
    setSelectionNotice(null);
  }, []);

  const handleClearSeats = useCallback(() => {
    setSelectedSeatIds([]);
    setSelectionNotice(null);
    if (activeSeatView) {
      engineRef.current?.exitSeatView();
    }
  }, [activeSeatView]);

  const handleViewFromSeat = useCallback(
    (seatId: string) => {
      if (webglUnavailableReason) return;
      setViewMode('3d');
      setHoveredSeat(null);
      requestAnimationFrame(() => {
        engineRef.current?.enterSeatView(seatId);
      });
    },
    [webglUnavailableReason]
  );

  const handleFocusPreset = useCallback((preset: CameraPresetId) => {
    engineRef.current?.focusCameraPreset(preset);
  }, []);

  const canUse3D = !webglUnavailableReason;
  const latestSelectedSeatId =
    selectedSeatIds.length > 0 ? selectedSeatIds[selectedSeatIds.length - 1] : null;
  const isExteriorMode = activePreset === 'exterior' && !activeSeatView;

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#070d18] text-slate-100">
      {/* ====================================================================
          TOP NAVIGATION BAR (Compact 3-zone bar, high-contrast solid surface)
          ==================================================================== */}
      <header className="z-20 flex h-14 shrink-0 items-center justify-between gap-4 border-b border-slate-800 bg-[#080e1c] px-4 sm:px-6">
        {/* Zone 1: Brand Wordmark + Quiet Demo Text */}
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <svg
            viewBox="0 0 28 28"
            className="h-6 w-6 text-sky-400"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M4 19.5L13.5 5.5L24 11.5L15.2 14.4L19.5 22.5L12.6 17.5L4 19.5Z"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinejoin="round"
            />
          </svg>
          <span className="text-base font-bold tracking-tight text-slate-100">
            {CABIN_CONFIG.brand.name}
          </span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className="text-xs font-medium text-sky-400">
            {CABIN_CONFIG.brand.demoLabel}
          </span>
        </div>

        {/* Zone 2: Flight Schedule Metadata (clean unboxed text) */}
        <div className="hidden items-center gap-2.5 text-xs text-slate-200 md:flex tabular-nums">
          <span className="font-semibold text-slate-100">
            {CABIN_CONFIG.flight.originCity} ({CABIN_CONFIG.flight.originCode}) →{' '}
            {CABIN_CONFIG.flight.destinationCity} ({CABIN_CONFIG.flight.destinationCode})
          </span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className="font-mono text-sky-300">{CABIN_CONFIG.flight.flightNumber}</span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span>{CABIN_CONFIG.flight.date}</span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className="font-mono text-slate-200">
            {CABIN_CONFIG.flight.departureTime}–{CABIN_CONFIG.flight.arrivalTime}{' '}
            {CABIN_CONFIG.flight.timezone}
          </span>
        </div>

        {/* Compact route summary for narrow phones */}
        <div className="flex items-center gap-1.5 text-xs font-medium text-slate-200 md:hidden tabular-nums">
          <span>
            {CABIN_CONFIG.flight.originCode}→{CABIN_CONFIG.flight.destinationCode}
          </span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className="font-mono text-sky-300">{CABIN_CONFIG.flight.flightNumber}</span>
        </div>

        {/* Zone 3: Accessible 3D / 2D Map Toggle */}
        <div
          role="group"
          aria-label="Cabin view mode"
          className="flex items-center gap-1 rounded-lg border border-slate-700/90 bg-[#0d1526] p-1 shrink-0"
        >
          <button
            type="button"
            disabled={!canUse3D}
            onClick={() => setViewMode('3d')}
            aria-pressed={viewMode === '3d'}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
              viewMode === '3d'
                ? 'bg-sky-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-slate-100 disabled:cursor-not-allowed disabled:text-slate-600'
            }`}
          >
            <Box className="h-3.5 w-3.5" />
            3D Cabin
          </button>
          <button
            type="button"
            onClick={() => {
              setViewMode('2d');
              setHoveredSeat(null);
            }}
            aria-pressed={viewMode === '2d'}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
              viewMode === '2d'
                ? 'bg-sky-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-slate-100'
            }`}
          >
            <Grid2x2 className="h-3.5 w-3.5" />
            2D Map
          </button>
        </div>
      </header>

      {/* ====================================================================
          MAIN WORKSPACE: 3D/2D CABIN VIEWPORT + BOOKING PANEL
          ==================================================================== */}
      <main className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Cabin Viewport Column */}
        <div className="relative h-full min-w-0 flex-1 overflow-hidden bg-[#060b16]">
          {/* Dedicated isolated WebGL canvas container */}
          <div
            ref={canvasMountRef}
            className={viewMode === '3d' && canUse3D ? 'block h-full w-full' : 'hidden'}
          />

          {/* 3D Scene Loading Indicator */}
          {isLoading3D && viewMode === '3d' && canUse3D && (
            <div
              role="status"
              aria-live="polite"
              className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#070d18]"
            >
              <Loader2 className="h-8 w-8 animate-spin text-sky-400" />
              <p className="mt-3 text-sm font-medium text-slate-100">
                Preparing {CABIN_CONFIG.flight.aircraft} 3D Cabin & Sky
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Building procedural fuselage, swept wings, clouds, and 136 instanced seats
              </p>
            </div>
          )}

          {/* Eye-Level "View from seat" Banner (high-contrast solid dark backing for Day/Sunset/Night) */}
          {activeSeatView && viewMode === '3d' && canUse3D && (
            <div className="absolute left-1/2 top-4 z-10 flex max-w-[92%] -translate-x-1/2 flex-wrap items-center justify-center gap-x-3 gap-y-1.5 rounded-lg border border-sky-400/50 bg-[#080f1f]/95 px-4 py-2 text-xs shadow-2xl">
              <Eye className="h-4 w-4 text-sky-400 shrink-0" />
              <span className="text-slate-100 whitespace-nowrap">
                Seat <strong className="font-mono text-sky-300">{activeSeatView.id}</strong> ·{' '}
                {activeSeatView.cabinLabel}
                {activeSeatView.isOverWing ? ' · Over wing' : ''} · Drag to look out window
              </span>
              <button
                type="button"
                onClick={() => engineRef.current?.exitSeatView()}
                className="rounded-md bg-sky-500 px-2.5 py-1 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap"
              >
                Cabin view
              </button>
            </div>
          )}

          {/* Exterior View Return Banner */}
          {isExteriorMode && viewMode === '3d' && canUse3D && !isLoading3D && (
            <div className="absolute left-1/2 top-4 z-10 flex max-w-[92%] -translate-x-1/2 items-center gap-3 rounded-lg border border-sky-400/50 bg-[#080f1f]/95 px-4 py-2 text-xs shadow-2xl">
              <Plane className="h-4 w-4 text-sky-400 shrink-0" />
              <span className="text-slate-100 whitespace-nowrap">
                Exterior view · {CABIN_CONFIG.flight.aircraft}
                {selectedSeatIds.length > 0
                  ? ` · ${selectedSeatIds.length} selected kept`
                  : ''}
              </span>
              <button
                type="button"
                onClick={() => handleFocusPreset('overview')}
                className="rounded-md bg-sky-500 px-2.5 py-1 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap"
              >
                Cabin view
              </button>
            </div>
          )}

          {/* Intro Fly-Through Skip Control */}
          {isIntroPlaying && viewMode === '3d' && canUse3D && (
            <div className="absolute bottom-28 left-1/2 z-20 -translate-x-1/2 lg:bottom-32">
              <button
                type="button"
                onClick={() => engineRef.current?.skipIntro()}
                className="inline-flex items-center gap-2 rounded-lg border border-sky-400/60 bg-[#080f1f]/95 px-4 py-2 text-xs font-semibold text-sky-100 shadow-2xl transition-colors hover:bg-sky-500 hover:text-slate-950 whitespace-nowrap"
              >
                <SkipForward className="h-3.5 w-3.5" />
                Skip Intro Fly-Through
              </button>
            </div>
          )}

          {/* 3D Seat Hover Tooltip (high-contrast solid dark surface readable over Day/Sunset/Night) */}
          {hoveredSeat && viewMode === '3d' && canUse3D && !isLoading3D && (
            <div
              role="tooltip"
              style={{
                left: Math.min(
                  Math.max(hoveredSeat.x + 16, 12),
                  (canvasMountRef.current?.clientWidth ?? 800) - 248
                ),
                top: Math.max(hoveredSeat.y - 104, 12),
              }}
              className="pointer-events-none absolute z-20 w-60 rounded-lg border border-sky-400/45 bg-[#080f1f]/98 px-3.5 py-2.5 shadow-2xl"
            >
              <div className="flex items-baseline justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-sm font-bold text-sky-300 tabular-nums">
                    Seat {hoveredSeat.seat.id}
                  </span>
                  <span className="text-slate-500">·</span>
                  <span className="text-xs font-medium text-slate-100">
                    {hoveredSeat.seat.cabinLabel}
                  </span>
                </div>
                <span className="font-mono text-sm font-semibold text-slate-100 tabular-nums">
                  {hoveredSeat.seat.isBooked ? 'Booked' : formatINR(hoveredSeat.seat.priceINR)}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-300">
                {hoveredSeat.seat.positionType} · {hoveredSeat.seat.pitchLabel}
              </p>
              {hoveredSeat.seat.isOverWing && (
                <p className="mt-1 text-[11px] font-medium text-amber-300">
                  Over wing · Downward view partly blocked
                </p>
              )}
              <p className="mt-1.5 text-[11px] font-medium text-sky-300">
                {hoveredSeat.seat.isBooked
                  ? 'Unavailable — already booked'
                  : selectedSeatIds.includes(hoveredSeat.seat.id)
                    ? 'Selected — click to deselect'
                    : hoveredSeat.seat.isExtraLegroom
                      ? 'Extra legroom — click to select'
                      : 'Available — click to select'}
              </p>
            </div>
          )}

          {/* Collapsible Floating Bottom Control Dock (High-contrast solid dark over all sky modes) */}
          {viewMode === '3d' && canUse3D && !isLoading3D && (
            <div className="pointer-events-none absolute inset-x-0 bottom-[74px] z-10 flex flex-col items-center px-3 lg:bottom-4">
              {/* Collapse / Expand Handle */}
              <button
                type="button"
                onClick={() => setDockCollapsed((prev) => !prev)}
                aria-expanded={!dockCollapsed}
                className="pointer-events-auto mb-1.5 inline-flex items-center gap-1.5 rounded-md border border-slate-600/90 bg-[#080f1f]/95 px-3 py-1 text-[11px] font-medium text-slate-100 shadow-lg transition-colors hover:border-sky-400 hover:text-sky-200 whitespace-nowrap"
              >
                {dockCollapsed ? (
                  <>
                    <ChevronUp className="h-3.5 w-3.5" />
                    Show Controls
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-3.5 w-3.5" />
                    Hide Controls
                  </>
                )}
              </button>

              {!dockCollapsed && (
                <div className="pointer-events-auto flex max-w-full flex-col items-center gap-2 rounded-xl border border-slate-700/90 bg-[#080f1f]/96 px-3.5 py-2.5 shadow-2xl">
                  {/* Top Row: Camera Views + Day / Sunset / Night Toggle */}
                  <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2">
                    {/* Cabin Class & Exterior Camera Presets */}
                    <div
                      role="group"
                      aria-label="Aircraft camera views"
                      className="flex flex-wrap items-center gap-1"
                    >
                      {CAMERA_PRESET_ORDER.map((presetId) => {
                        const preset = CABIN_CONFIG.cameraPresets[presetId];
                        const isActive = activePreset === presetId && !activeSeatView;
                        return (
                          <button
                            key={presetId}
                            type="button"
                            onClick={() => handleFocusPreset(presetId)}
                            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                              isActive
                                ? 'bg-sky-500 text-slate-950 font-semibold'
                                : 'text-slate-200 hover:bg-slate-800 hover:text-white'
                            }`}
                          >
                            {presetId === 'exterior' && <Plane className="h-3.5 w-3.5" />}
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>

                    <span className="hidden h-4 w-px bg-slate-700 sm:block" aria-hidden="true" />

                    {/* Day / Sunset / Night Sky Mode Segmented Control */}
                    <div
                      role="group"
                      aria-label="Sky lighting mode"
                      className="flex items-center gap-0.5 rounded-lg border border-slate-700/90 bg-[#0d1629] p-0.5"
                    >
                      {SKY_MODE_ORDER.map((modeId) => {
                        const theme = CABIN_CONFIG.skyThemes[modeId];
                        const isCurrent = skyMode === modeId;
                        return (
                          <button
                            key={modeId}
                            type="button"
                            onClick={() => setSkyMode(modeId)}
                            aria-pressed={isCurrent}
                            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                              isCurrent
                                ? 'bg-sky-500 text-slate-950 font-semibold'
                                : 'text-slate-200 hover:bg-slate-800 hover:text-white'
                            }`}
                          >
                            {modeId === 'day' && <Sun className="h-3.5 w-3.5" />}
                            {modeId === 'sunset' && <Sunset className="h-3.5 w-3.5" />}
                            {modeId === 'night' && <Moon className="h-3.5 w-3.5" />}
                            {theme.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Bottom Row: Seat Status Legend + Quick Seat Eye-Level & Fly-Through Actions */}
                  <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 border-t border-slate-800/90 pt-2 text-[11px] text-slate-200">
                    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
                      <span className="flex items-center gap-1.5 whitespace-nowrap">
                        <span
                          className="h-2.5 w-2.5 rounded-xs"
                          style={{ backgroundColor: CABIN_CONFIG.colors.available.hex }}
                          aria-hidden="true"
                        />
                        Available
                      </span>
                      <span className="flex items-center gap-1.5 whitespace-nowrap">
                        <span
                          className="h-2.5 w-2.5 rounded-xs"
                          style={{ backgroundColor: CABIN_CONFIG.colors.extraLegroom.hex }}
                          aria-hidden="true"
                        />
                        Extra Legroom
                      </span>
                      <span className="flex items-center gap-1.5 whitespace-nowrap">
                        <span
                          className="h-2.5 w-2.5 rounded-xs"
                          style={{ backgroundColor: CABIN_CONFIG.colors.selected.hex }}
                          aria-hidden="true"
                        />
                        Selected
                      </span>
                      <span className="flex items-center gap-1.5 whitespace-nowrap">
                        <span
                          className="h-2.5 w-2.5 rounded-xs"
                          style={{ backgroundColor: CABIN_CONFIG.colors.booked.hex }}
                          aria-hidden="true"
                        />
                        Booked
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      {latestSelectedSeatId && !activeSeatView && (
                        <button
                          type="button"
                          onClick={() => handleViewFromSeat(latestSelectedSeatId)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-sky-400/50 bg-sky-500/15 px-2.5 py-1 text-xs font-medium text-sky-200 transition-colors hover:bg-sky-500/25 whitespace-nowrap"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          View from {latestSelectedSeatId}
                        </button>
                      )}

                      {!reducedMotion && (
                        <button
                          type="button"
                          title="Replay intro cabin fly-through"
                          onClick={() => engineRef.current?.playIntroFlythrough()}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900/80 px-2 py-1 text-xs text-slate-200 transition-colors hover:border-sky-400/60 hover:text-sky-200 whitespace-nowrap"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">Fly-through</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Accessible 2D Seat Map (shown on toggle OR as automatic WebGL fallback) */}
          {(viewMode === '2d' || !canUse3D) && (
            <SeatMap2D
              seats={seats}
              selectedSeatIds={selectedSeatIds}
              onToggleSeat={handleToggleSeat}
              onViewFromSeat={canUse3D ? handleViewFromSeat : undefined}
              webglUnavailableReason={webglUnavailableReason}
            />
          )}
        </div>

        {/* Booking Side Panel (Desktop Right Rail) / Bottom Sheet (Mobile) */}
        <BookingPanel
          selectedSeats={selectedSeats}
          fare={fare}
          step={bookingStep}
          onStepChange={setBookingStep}
          onRemoveSeat={handleRemoveSeat}
          onClearSeats={handleClearSeats}
          onViewFromSeat={handleViewFromSeat}
          activeSeatViewId={activeSeatView?.id ?? null}
          canUse3D={canUse3D}
          selectionNotice={selectionNotice}
        />
      </main>
    </div>
  );
}
