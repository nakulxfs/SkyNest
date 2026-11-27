/**
 * ============================================================================
 * ACCESSIBLE 2D CABIN SEAT MAP
 * ============================================================================
 * Keyboard-navigable (Arrow keys, Tab, Enter/Space) cabin map serving both as
 * an on-demand 2D toggle and as the automatic fallback when WebGL is unavailable.
 */

import React, { useMemo, useRef, useState } from 'react';
import { Eye, AlertTriangle } from 'lucide-react';
import {
  CABIN_CONFIG,
  CabinClassId,
  SeatData,
  formatINR,
} from '../config/cabinConfig';

interface SeatMap2DProps {
  seats: SeatData[];
  selectedSeatIds: string[];
  onToggleSeat: (seat: SeatData) => void;
  onViewFromSeat?: (seatId: string) => void;
  webglUnavailableReason: string | null;
}

const CABIN_ORDER: CabinClassId[] = ['first', 'business', 'economy'];

export const SeatMap2D: React.FC<SeatMap2DProps> = ({
  seats,
  selectedSeatIds,
  onToggleSeat,
  onViewFromSeat,
  webglUnavailableReason,
}) => {
  const selectedSet = useMemo(() => new Set(selectedSeatIds), [selectedSeatIds]);
  const [focusedSeat, setFocusedSeat] = useState<SeatData | null>(null);
  const buttonRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  // Organize seats by cabin class -> row number -> SeatData[]
  const groupedByClass = useMemo(() => {
    const map: Record<CabinClassId, { row: number; seats: SeatData[]; isExitRow: boolean }[]> = {
      first: [],
      business: [],
      economy: [],
    };

    for (const clsId of CABIN_ORDER) {
      const clsCfg = CABIN_CONFIG.classes[clsId];
      for (let r = clsCfg.startRow; r <= clsCfg.endRow; r++) {
        const rowSeats = seats.filter((s) => s.cabinClass === clsId && s.row === r);
        map[clsId].push({
          row: r,
          seats: rowSeats,
          isExitRow: r === CABIN_CONFIG.fuselage.exitRowNumber,
        });
      }
    }
    return map;
  }, [seats]);

  // Flat ordered row map for intuitive Arrow key navigation
  const allRows = useMemo(
    () => [...groupedByClass.first, ...groupedByClass.business, ...groupedByClass.economy],
    [groupedByClass]
  );

  const handleKeyDown = (e: React.KeyboardEvent, seat: SeatData) => {
    const rowIdx = allRows.findIndex((r) => r.row === seat.row);
    if (rowIdx === -1) return;
    const currentRow = allRows[rowIdx];
    const colIdx = currentRow.seats.findIndex((s) => s.id === seat.id);

    let targetSeat: SeatData | undefined;

    if (e.key === 'ArrowRight') {
      e.preventDefault();
      targetSeat = currentRow.seats[Math.min(colIdx + 1, currentRow.seats.length - 1)];
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      targetSeat = currentRow.seats[Math.max(colIdx - 1, 0)];
    } else if (e.key === 'ArrowDown' && rowIdx < allRows.length - 1) {
      e.preventDefault();
      const nextRow = allRows[rowIdx + 1];
      const mappedIdx = Math.round(
        (colIdx / Math.max(1, currentRow.seats.length - 1)) * (nextRow.seats.length - 1)
      );
      targetSeat = nextRow.seats[mappedIdx];
    } else if (e.key === 'ArrowUp' && rowIdx > 0) {
      e.preventDefault();
      const prevRow = allRows[rowIdx - 1];
      const mappedIdx = Math.round(
        (colIdx / Math.max(1, currentRow.seats.length - 1)) * (prevRow.seats.length - 1)
      );
      targetSeat = prevRow.seats[mappedIdx];
    }

    if (targetSeat) {
      buttonRefs.current[targetSeat.id]?.focus();
    }
  };

  return (
    <div className="h-full w-full overflow-y-auto bg-[#070d18] px-4 pb-28 pt-6 sm:px-8 lg:pb-12">
      <div className="mx-auto max-w-2xl">
        {/* WebGL Fallback Notice (only when WebGL is unavailable) */}
        {webglUnavailableReason && (
          <div
            role="status"
            className="mb-6 flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-950/35 px-4 py-3 text-sm text-amber-200"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div>
              <p className="font-medium text-amber-100">2D Seat Map Mode Active</p>
              <p className="mt-0.5 text-xs text-amber-200/80">{webglUnavailableReason}</p>
            </div>
          </div>
        )}

        {/* Legend & Keyboard Hint */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 pb-4">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-300">
            <span className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-sm bg-[#3b82f6]" aria-hidden="true" />
              Available
            </span>
            <span className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-sm bg-[#14b8a6]" aria-hidden="true" />
              Extra Legroom
            </span>
            <span className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-sm bg-[#38bdf8] ring-2 ring-sky-300/60" aria-hidden="true" />
              Selected
            </span>
            <span className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-sm bg-slate-700" aria-hidden="true" />
              Booked
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Use arrow keys to navigate · Enter to select
          </p>
        </div>

        {/* Active Seat Inspector Strip */}
        <div
          aria-live="polite"
          className="mb-6 flex min-h-[54px] flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#0d1526] px-4 py-2.5 text-sm"
        >
          {focusedSeat ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-base font-semibold text-sky-300 tabular-nums">
                  {focusedSeat.id}
                </span>
                <span className="text-slate-500" aria-hidden="true">·</span>
                <span className="font-medium text-slate-100">{focusedSeat.cabinLabel}</span>
                <span className="text-slate-500" aria-hidden="true">·</span>
                <span className="text-xs text-slate-300">{focusedSeat.positionType}</span>
                {focusedSeat.isExtraLegroom && (
                  <>
                    <span className="text-slate-500" aria-hidden="true">·</span>
                    <span className="text-xs font-medium text-teal-300">Extra Legroom</span>
                  </>
                )}
                {focusedSeat.isOverWing && (
                  <>
                    <span className="text-slate-500" aria-hidden="true">·</span>
                    <span className="text-xs font-medium text-amber-300">
                      Over wing (downward view partly blocked)
                    </span>
                  </>
                )}
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono font-semibold text-slate-100 tabular-nums">
                  {focusedSeat.isBooked ? 'Booked' : formatINR(focusedSeat.priceINR)}
                </span>
                {onViewFromSeat && !webglUnavailableReason && (
                  <button
                    type="button"
                    onClick={() => onViewFromSeat(focusedSeat.id)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-xs font-medium text-sky-300 transition-colors hover:bg-sky-500/20 whitespace-nowrap"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    View from seat
                  </button>
                )}
              </div>
            </>
          ) : (
            <p className="text-xs text-slate-400">
              Hover or focus any seat below to inspect cabin class, legroom, and INR fare.
            </p>
          )}
        </div>

        {/* Fuselage Cabin Blueprint Container */}
        <div className="rounded-t-[72px] rounded-b-3xl border border-slate-800/90 bg-[#0b1222] px-4 py-8 sm:px-8">
          <div className="mb-8 text-center">
            <p className="text-xs font-medium tracking-wide text-slate-400">
              Front of Aircraft · {CABIN_CONFIG.flight.aircraft}
            </p>
          </div>

          <div className="space-y-10">
            {CABIN_ORDER.map((clsId) => {
              const clsCfg = CABIN_CONFIG.classes[clsId];
              const rows = groupedByClass[clsId];
              const leftCols = clsCfg.columns.slice(0, clsCfg.aisleAfterIndex + 1);
              const rightCols = clsCfg.columns.slice(clsCfg.aisleAfterIndex + 1);

              return (
                <section key={clsId} aria-label={clsCfg.label}>
                  {/* Section Heading */}
                  <div className="mb-4 flex items-baseline justify-between border-b border-slate-800/80 pb-2">
                    <h2 className="text-sm font-semibold text-slate-100">
                      {clsCfg.label}
                      <span className="ml-2 text-xs font-normal text-slate-400">
                        {clsCfg.layoutLabel}
                      </span>
                    </h2>
                    <span className="font-mono text-xs text-sky-300 tabular-nums">
                      From {formatINR(clsCfg.basePriceINR)}
                    </span>
                  </div>

                  {/* Column Letters Header */}
                  <div className="mb-2 flex items-center justify-center gap-4 sm:gap-8">
                    <div
                      className="grid gap-2"
                      style={{ gridTemplateColumns: `repeat(${leftCols.length}, minmax(0, 1fr))` }}
                    >
                      {leftCols.map((col) => (
                        <div
                          key={col}
                          className={`text-center font-mono text-[11px] text-slate-500 ${
                            clsId === 'first' ? 'w-16' : clsId === 'business' ? 'w-12' : 'w-10'
                          }`}
                        >
                          {col}
                        </div>
                      ))}
                    </div>
                    <div className="w-8 text-center font-mono text-[10px] text-slate-600">Row</div>
                    <div
                      className="grid gap-2"
                      style={{ gridTemplateColumns: `repeat(${rightCols.length}, minmax(0, 1fr))` }}
                    >
                      {rightCols.map((col) => (
                        <div
                          key={col}
                          className={`text-center font-mono text-[11px] text-slate-500 ${
                            clsId === 'first' ? 'w-16' : clsId === 'business' ? 'w-12' : 'w-10'
                          }`}
                        >
                          {col}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Seat Rows */}
                  <div className="space-y-2.5">
                    {rows.map(({ row, seats: rowSeats, isExitRow }) => {
                      const leftSeats = rowSeats.slice(0, clsCfg.aisleAfterIndex + 1);
                      const rightSeats = rowSeats.slice(clsCfg.aisleAfterIndex + 1);

                      const renderSeatButton = (seat: SeatData) => {
                        const isSelected = selectedSet.has(seat.id);
                        const sizeClass =
                          clsId === 'first'
                            ? 'h-12 w-16'
                            : clsId === 'business'
                              ? 'h-11 w-12'
                              : 'h-10 w-10';

                        let colorClass =
                          'border-blue-500/40 bg-blue-500/20 text-blue-100 hover:border-sky-400 hover:bg-blue-500/35';
                        if (seat.isBooked) {
                          colorClass =
                            'cursor-not-allowed border-slate-800 bg-slate-800/70 text-slate-500';
                        } else if (isSelected) {
                          colorClass =
                            'border-sky-300 bg-sky-500 text-slate-950 font-semibold shadow-[0_0_16px_rgba(56,189,248,0.45)]';
                        } else if (seat.isExtraLegroom) {
                          colorClass =
                            'border-teal-400/50 bg-teal-500/20 text-teal-100 hover:border-teal-300 hover:bg-teal-500/35';
                        }

                        const statusText = seat.isBooked
                          ? 'Booked'
                          : isSelected
                            ? 'Selected'
                            : seat.isExtraLegroom
                              ? 'Extra Legroom Available'
                              : 'Available';
                        const wingAria = seat.isOverWing
                          ? ', over wing with partly blocked downward view'
                          : '';

                        return (
                          <button
                            key={seat.id}
                            ref={(el) => {
                              buttonRefs.current[seat.id] = el;
                            }}
                            type="button"
                            disabled={seat.isBooked}
                            aria-pressed={isSelected}
                            aria-label={`Seat ${seat.id}, ${seat.cabinLabel}, ${seat.positionType}${wingAria}, ${statusText}, ${formatINR(seat.priceINR)}`}
                            onClick={() => onToggleSeat(seat)}
                            onMouseEnter={() => setFocusedSeat(seat)}
                            onFocus={() => setFocusedSeat(seat)}
                            onKeyDown={(e) => handleKeyDown(e, seat)}
                            className={`relative flex flex-col items-center justify-center rounded-md border font-mono text-xs transition-transform active:scale-95 tabular-nums ${sizeClass} ${colorClass}`}
                          >
                            <span>{seat.id}</span>
                            {seat.isExtraLegroom && !seat.isBooked && (
                              <span
                                className={`text-[9px] leading-none ${
                                  isSelected ? 'text-slate-900' : 'text-teal-300'
                                }`}
                              >
                                +XL
                              </span>
                            )}
                          </button>
                        );
                      };

                      const isWingStart = row === CABIN_CONFIG.fuselage.overWingStartRow;
                      const isOverWingRow =
                        row >= CABIN_CONFIG.fuselage.overWingStartRow &&
                        row <= CABIN_CONFIG.fuselage.overWingEndRow;

                      return (
                        <div key={row}>
                          {isWingStart && (
                            <div className="my-3 flex items-center justify-between border-y border-amber-500/25 bg-amber-950/20 px-3 py-1 text-[11px] font-medium text-amber-200">
                              <span>Wing Zone (Rows {CABIN_CONFIG.fuselage.overWingStartRow}–{CABIN_CONFIG.fuselage.overWingEndRow})</span>
                              <span>Downward view partly blocked</span>
                            </div>
                          )}
                          {isExitRow && (
                            <div className="my-3 flex items-center justify-between border-y border-emerald-500/20 bg-emerald-950/20 px-3 py-1 text-[11px] font-medium text-emerald-300">
                              <span>Exit · Extra Legroom</span>
                              <span>Exit · Extra Legroom</span>
                            </div>
                          )}
                          <div
                            className={`flex items-center justify-center gap-4 rounded-md px-2 py-0.5 sm:gap-8 ${
                              isOverWingRow ? 'bg-slate-800/35' : ''
                            }`}
                          >
                            <div
                              className="grid gap-2"
                              style={{
                                gridTemplateColumns: `repeat(${leftCols.length}, minmax(0, 1fr))`,
                              }}
                            >
                              {leftSeats.map(renderSeatButton)}
                            </div>
                            <div className="w-8 text-center font-mono text-xs text-slate-500 tabular-nums">
                              {row}
                            </div>
                            <div
                              className="grid gap-2"
                              style={{
                                gridTemplateColumns: `repeat(${rightCols.length}, minmax(0, 1fr))`,
                              }}
                            >
                              {rightSeats.map(renderSeatButton)}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
