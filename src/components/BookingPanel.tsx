/**
 * ============================================================================
 * BOOKING FLOW PANEL (DESKTOP SIDEBAR / MOBILE BOTTOM SHEET)
 * ============================================================================
 * Handles the complete 4-stage demo booking workflow:
 * 1. Seat Selection & Live INR Fare Breakdown (with taxes + "View from seat")
 * 2. Passenger Details Form (Name, Age, Email) with full validation
 * 3. Booking Review Screen
 * 4. Demo Confirmation Screen ("Demo booking, not a real ticket")
 */

import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  X,
} from 'lucide-react';
import {
  CABIN_CONFIG,
  FareBreakdown,
  SeatData,
  formatINR,
} from '../config/cabinConfig';

export type BookingStep = 'seats' | 'passenger' | 'review' | 'confirmed';

export interface PassengerFormData {
  name: string;
  age: string;
  email: string;
}

interface FormErrors {
  name?: string;
  age?: string;
  email?: string;
}

interface BookingPanelProps {
  selectedSeats: SeatData[];
  fare: FareBreakdown;
  step: BookingStep;
  onStepChange: (step: BookingStep) => void;
  onRemoveSeat: (seatId: string) => void;
  onClearSeats: () => void;
  onViewFromSeat: (seatId: string) => void;
  activeSeatViewId: string | null;
  canUse3D: boolean;
  selectionNotice: string | null;
}

function generateDemoPNR(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let pnr = 'SN';
  for (let i = 0; i < 4; i++) {
    pnr += chars[Math.floor(Math.random() * chars.length)];
  }
  return pnr;
}

export const BookingPanel: React.FC<BookingPanelProps> = ({
  selectedSeats,
  fare,
  step,
  onStepChange,
  onRemoveSeat,
  onClearSeats,
  onViewFromSeat,
  activeSeatViewId,
  canUse3D,
  selectionNotice,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [form, setForm] = useState<PassengerFormData>({
    name: '',
    age: '',
    email: '',
  });
  const [errors, setErrors] = useState<FormErrors>({});
  const [demoPnr, setDemoPnr] = useState<string>('');

  // Auto-open mobile sheet when moving beyond the seats step
  useEffect(() => {
    if (step !== 'seats') {
      setMobileOpen(true);
    }
  }, [step]);

  // If user removes all seats while in passenger/review step, return to seats step
  useEffect(() => {
    if (selectedSeats.length === 0 && (step === 'passenger' || step === 'review')) {
      onStepChange('seats');
    }
  }, [selectedSeats.length, step, onStepChange]);

  const validateForm = (): boolean => {
    const nextErrors: FormErrors = {};
    const trimmedName = form.name.trim();
    const trimmedEmail = form.email.trim();
    const numericAge = Number(form.age);

    if (trimmedName.length < 2) {
      nextErrors.name = 'Enter the passenger full name (at least 2 characters).';
    }
    if (!form.age.trim() || !Number.isInteger(numericAge) || numericAge < 1 || numericAge > 120) {
      nextErrors.age = 'Enter a valid age between 1 and 120.';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmedEmail)) {
      nextErrors.email = 'Enter a valid email address for the demo receipt.';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handlePassengerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (validateForm()) {
      onStepChange('review');
    }
  };

  const handleConfirmBooking = () => {
    setDemoPnr(generateDemoPNR());
    onStepChange('confirmed');
  };

  const handleStartOver = () => {
    setForm({ name: '', age: '', email: '' });
    setErrors({});
    setDemoPnr('');
    onClearSeats();
    onStepChange('seats');
  };

  const stepHeading: Record<BookingStep, string> = {
    seats: 'Selected Seats',
    passenger: 'Passenger Details',
    review: 'Review Demo Booking',
    confirmed: 'Booking Confirmed',
  };

  const renderFareBreakdown = () => (
    <div className="space-y-2 border-t border-slate-800/90 pt-4 text-sm">
      <div className="flex items-center justify-between text-slate-300">
        <span>
          Base Fare ({fare.seatCount} {fare.seatCount === 1 ? 'seat' : 'seats'})
        </span>
        <span className="font-mono tabular-nums">{formatINR(fare.baseFareINR)}</span>
      </div>
      <div className="flex items-center justify-between text-slate-400 text-xs">
        <span>Aviation GST (5% Eco · 12% Prem)</span>
        <span className="font-mono tabular-nums">{formatINR(fare.gstINR)}</span>
      </div>
      <div className="flex items-center justify-between text-slate-400 text-xs">
        <span>Airport & User Fee (₹{CABIN_CONFIG.bookingRules.airportAndUserFeePerSeatINR} × {fare.seatCount})</span>
        <span className="font-mono tabular-nums">{formatINR(fare.airportFeeINR)}</span>
      </div>
      <div className="flex items-baseline justify-between border-t border-slate-800 pt-3">
        <span className="font-semibold text-slate-100">Total Payable</span>
        <span className="font-mono text-xl font-bold text-sky-300 tabular-nums">
          {formatINR(fare.totalINR)}
        </span>
      </div>
    </div>
  );

  const panelBody = (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Panel Header */}
      <div className="flex items-center justify-between border-b border-slate-800/90 px-5 py-4">
        <div>
          <h2 className="text-base font-semibold text-slate-100">{stepHeading[step]}</h2>
          <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
            {CABIN_CONFIG.flight.originCode} → {CABIN_CONFIG.flight.destinationCode} ·{' '}
            {CABIN_CONFIG.flight.flightNumber} · {CABIN_CONFIG.flight.date}
          </p>
        </div>
        {step === 'seats' && selectedSeats.length > 0 && (
          <button
            type="button"
            onClick={onClearSeats}
            className="text-xs font-medium text-slate-400 transition-colors hover:text-sky-300 whitespace-nowrap"
          >
            Clear all
          </button>
        )}
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-5 py-4">
        {/* Max-seat or feedback notice */}
        {selectionNotice && step === 'seats' && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-sky-500/35 bg-sky-950/40 px-3.5 py-2.5 text-xs text-sky-200"
          >
            {selectionNotice}
          </div>
        )}

        {/* STEP 1: SEAT SELECTION */}
        {step === 'seats' && (
          <>
            {selectedSeats.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-700/80 bg-[#0b1324] px-4 py-8 text-center">
                <p className="text-sm font-medium text-slate-200">No seats selected yet</p>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                  Click any available seat in the 3D cabin or 2D map. You can select up to{' '}
                  {CABIN_CONFIG.bookingRules.maxSeatsPerBooking} seats per booking.
                </p>
              </div>
            ) : (
              <ul className="space-y-2.5" aria-label="Selected seats">
                {selectedSeats.map((seat) => {
                  const isViewing = activeSeatViewId === seat.id;
                  return (
                    <li
                      key={seat.id}
                      className="rounded-lg border border-slate-800 bg-[#0e1729] p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-sm font-semibold text-sky-300 tabular-nums">
                              Seat {seat.id}
                            </span>
                            <span className="text-slate-600" aria-hidden="true">·</span>
                            <span className="text-xs font-medium text-slate-200">
                              {seat.cabinLabel}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-slate-400">
                            {seat.positionType}
                            {seat.isExtraLegroom ? ' · Extra Legroom' : ''}
                          </p>
                          {seat.isOverWing && (
                            <p className="mt-1 text-[11px] font-medium text-amber-300/95">
                              Over wing · Downward view partly blocked
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-semibold text-slate-100 tabular-nums">
                            {formatINR(seat.priceINR)}
                          </span>
                          <button
                            type="button"
                            onClick={() => onRemoveSeat(seat.id)}
                            aria-label={`Remove seat ${seat.id}`}
                            className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-100"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      {canUse3D && (
                        <div className="mt-2.5 border-t border-slate-800/80 pt-2">
                          <button
                            type="button"
                            onClick={() => onViewFromSeat(seat.id)}
                            className={`inline-flex items-center gap-1.5 text-xs font-medium transition-colors ${
                              isViewing
                                ? 'text-sky-300'
                                : 'text-slate-300 hover:text-sky-300'
                            }`}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            {isViewing ? 'Viewing from this seat' : 'View from seat'}
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="mt-5 flex items-center justify-between text-xs text-slate-400 tabular-nums">
              <span>Seat allowance</span>
              <span>
                {selectedSeats.length} / {CABIN_CONFIG.bookingRules.maxSeatsPerBooking} selected
              </span>
            </div>
          </>
        )}

        {/* STEP 2: PASSENGER FORM */}
        {step === 'passenger' && (
          <form id="passenger-form" onSubmit={handlePassengerSubmit} noValidate className="space-y-4">
            <p className="text-xs leading-relaxed text-slate-400">
              Primary passenger details for seats{' '}
              <span className="font-mono text-sky-300">
                {selectedSeats.map((s) => s.id).join(', ')}
              </span>
              . No real payment or personal data is transmitted.
            </p>

            <div>
              <label htmlFor="pax-name" className="block text-xs font-medium text-slate-200">
                Full Name
              </label>
              <input
                id="pax-name"
                type="text"
                autoComplete="name"
                placeholder="e.g. Aarav Sharma"
                value={form.name}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, name: e.target.value }));
                  if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
                }}
                aria-invalid={Boolean(errors.name)}
                aria-describedby={errors.name ? 'pax-name-error' : undefined}
                className={`mt-1.5 w-full rounded-lg border bg-[#0b1324] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none ${
                  errors.name
                    ? 'border-rose-500/70 focus:border-rose-400'
                    : 'border-slate-700 focus:border-sky-400'
                }`}
              />
              {errors.name && (
                <p id="pax-name-error" className="mt-1 text-xs text-rose-400">
                  {errors.name}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="pax-age" className="block text-xs font-medium text-slate-200">
                Age (Years)
              </label>
              <input
                id="pax-age"
                type="number"
                inputMode="numeric"
                min={1}
                max={120}
                placeholder="e.g. 29"
                value={form.age}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, age: e.target.value }));
                  if (errors.age) setErrors((prev) => ({ ...prev, age: undefined }));
                }}
                aria-invalid={Boolean(errors.age)}
                aria-describedby={errors.age ? 'pax-age-error' : undefined}
                className={`mt-1.5 w-full rounded-lg border bg-[#0b1324] px-3.5 py-2.5 font-mono text-sm text-slate-100 placeholder:font-sans placeholder:text-slate-500 focus:outline-none tabular-nums ${
                  errors.age
                    ? 'border-rose-500/70 focus:border-rose-400'
                    : 'border-slate-700 focus:border-sky-400'
                }`}
              />
              {errors.age && (
                <p id="pax-age-error" className="mt-1 text-xs text-rose-400">
                  {errors.age}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="pax-email" className="block text-xs font-medium text-slate-200">
                Email Address
              </label>
              <input
                id="pax-email"
                type="email"
                autoComplete="email"
                placeholder="aarav@example.com"
                value={form.email}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, email: e.target.value }));
                  if (errors.email) setErrors((prev) => ({ ...prev, email: undefined }));
                }}
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? 'pax-email-error' : undefined}
                className={`mt-1.5 w-full rounded-lg border bg-[#0b1324] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none ${
                  errors.email
                    ? 'border-rose-500/70 focus:border-rose-400'
                    : 'border-slate-700 focus:border-sky-400'
                }`}
              />
              {errors.email && (
                <p id="pax-email-error" className="mt-1 text-xs text-rose-400">
                  {errors.email}
                </p>
              )}
            </div>
          </form>
        )}

        {/* STEP 3: REVIEW SCREEN */}
        {step === 'review' && (
          <div className="space-y-5 text-sm">
            <div className="rounded-lg border border-slate-800 bg-[#0e1729] p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-mono text-lg font-bold text-slate-100">
                    {CABIN_CONFIG.flight.originCode} → {CABIN_CONFIG.flight.destinationCode}
                  </p>
                  <p className="text-xs text-slate-400">
                    {CABIN_CONFIG.flight.originCity} ({CABIN_CONFIG.flight.originTerminal}) to{' '}
                    {CABIN_CONFIG.flight.destinationCity} ({CABIN_CONFIG.flight.destinationTerminal})
                  </p>
                </div>
                <div className="text-right font-mono text-xs text-slate-300 tabular-nums">
                  <p className="font-semibold text-sky-300">{CABIN_CONFIG.flight.flightNumber}</p>
                  <p>{CABIN_CONFIG.flight.date}</p>
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-slate-800 pt-2.5 font-mono text-xs text-slate-300 tabular-nums">
                <span>
                  {CABIN_CONFIG.flight.departureTime} – {CABIN_CONFIG.flight.arrivalTime}{' '}
                  {CABIN_CONFIG.flight.timezone}
                </span>
                <span className="text-slate-400">
                  {CABIN_CONFIG.flight.duration} · {CABIN_CONFIG.flight.stops}
                </span>
              </div>
            </div>

            <div className="space-y-2 border-b border-slate-800/80 pb-4">
              <h3 className="text-xs font-semibold text-slate-300">Passenger</h3>
              <p className="font-medium text-slate-100">
                {form.name.trim()} <span className="font-normal text-slate-400">({form.age} yrs)</span>
              </p>
              <p className="text-xs text-slate-400">{form.email.trim()}</p>
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-slate-300">
                Seats ({selectedSeats.length})
              </h3>
              <div className="space-y-1.5">
                {selectedSeats.map((s) => (
                  <div key={s.id} className="flex items-center justify-between text-xs">
                    <span className="text-slate-200">
                      <span className="font-mono font-semibold text-sky-300">{s.id}</span> ·{' '}
                      {s.cabinLabel}
                      {s.isExtraLegroom ? ' (Extra Legroom)' : ''}
                      {s.isOverWing ? ' · Over wing' : ''}
                    </span>
                    <span className="font-mono text-slate-200 tabular-nums">
                      {formatINR(s.priceINR)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <p className="rounded-lg border border-slate-800 bg-[#0b1324] px-3 py-2 text-xs text-slate-400">
              Demo simulation only. Confirming will not process any real payment or issue an airline ticket.
            </p>
          </div>
        )}

        {/* STEP 4: CONFIRMATION SCREEN */}
        {step === 'confirmed' && (
          <div className="space-y-5">
            <div className="rounded-lg border border-amber-500/40 bg-amber-950/35 px-3.5 py-2.5 text-center text-xs font-semibold text-amber-200">
              {CABIN_CONFIG.brand.disclaimer}
            </div>

            <div className="flex flex-col items-center text-center">
              <CheckCircle2 className="h-10 w-10 text-sky-400" />
              <h3 className="mt-2.5 text-lg font-semibold text-slate-100">
                SkyNest Demo Confirmed
              </h3>
              <p className="mt-1 text-xs text-slate-400">
                Demo reference code generated locally for preview.
              </p>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#0e1729] p-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div>
                  <p className="text-xs text-slate-400">Demo PNR</p>
                  <p className="font-mono text-lg font-bold tracking-wider text-sky-300">
                    {demoPnr}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-slate-400">Flight</p>
                  <p className="font-mono text-sm font-semibold text-slate-100">
                    {CABIN_CONFIG.flight.flightNumber}
                  </p>
                </div>
              </div>

              <div className="mt-3 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">Route</span>
                  <span className="font-medium text-slate-100">
                    {CABIN_CONFIG.flight.originCity} ({CABIN_CONFIG.flight.originCode}) →{' '}
                    {CABIN_CONFIG.flight.destinationCity} ({CABIN_CONFIG.flight.destinationCode})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Schedule</span>
                  <span className="font-mono text-slate-200 tabular-nums">
                    {CABIN_CONFIG.flight.date} · {CABIN_CONFIG.flight.departureTime}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Passenger</span>
                  <span className="text-slate-100">
                    {form.name.trim()} ({form.age})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Seats</span>
                  <span className="font-mono font-semibold text-sky-300">
                    {selectedSeats.map((s) => s.id).join(', ')}
                  </span>
                </div>
                <div className="flex justify-between border-t border-slate-800 pt-2 text-sm">
                  <span className="font-medium text-slate-200">Demo Total</span>
                  <span className="font-mono font-bold text-slate-100 tabular-nums">
                    {formatINR(fare.totalINR)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Footer Actions & Live Fare Summary */}
      <div className="border-t border-slate-800/90 bg-[#090f1d] px-5 py-4">
        {step !== 'confirmed' && renderFareBreakdown()}

        <div className={step !== 'confirmed' ? 'mt-4 flex items-center gap-2.5' : ''}>
          {step === 'seats' && (
            <button
              type="button"
              disabled={selectedSeats.length === 0}
              onClick={() => onStepChange('passenger')}
              className="w-full rounded-lg bg-sky-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500 whitespace-nowrap"
            >
              Continue to Passenger Details
            </button>
          )}

          {step === 'passenger' && (
            <>
              <button
                type="button"
                onClick={() => onStepChange('seats')}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm font-medium text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap"
              >
                <ArrowLeft className="h-4 w-4" />
                Back
              </button>
              <button
                type="submit"
                form="passenger-form"
                className="flex-1 rounded-lg bg-sky-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap"
              >
                Review Booking
              </button>
            </>
          )}

          {step === 'review' && (
            <>
              <button
                type="button"
                onClick={() => onStepChange('passenger')}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm font-medium text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap"
              >
                <ArrowLeft className="h-4 w-4" />
                Edit
              </button>
              <button
                type="button"
                onClick={handleConfirmBooking}
                className="flex-1 rounded-lg bg-sky-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap"
              >
                Confirm Demo Booking
              </button>
            </>
          )}

          {step === 'confirmed' && (
            <button
              type="button"
              onClick={handleStartOver}
              className="w-full rounded-lg border border-sky-500/40 bg-sky-500/15 px-4 py-2.5 text-sm font-semibold text-sky-200 transition-colors hover:bg-sky-500/25 whitespace-nowrap"
            >
              Book Another Demo Flight
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Side Panel (>= 1024px) */}
      <aside
        aria-label="Booking summary and checkout"
        className="hidden h-full w-[360px] shrink-0 border-l border-slate-800/90 bg-[#0a101f] lg:block"
      >
        {panelBody}
      </aside>

      {/* Mobile & Tablet Bottom Sheet (< 1024px) */}
      <div className="fixed inset-x-0 bottom-0 z-30 lg:hidden">
        {/* Compact Collapsed Peek Bar (<= 10% viewport height) */}
        <div className="flex items-center justify-between gap-3 border-t border-slate-800 bg-[#0a101f] px-4 py-3 shadow-2xl">
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            className="flex flex-1 items-center justify-between text-left"
          >
            <div>
              <p className="text-xs text-slate-400 tabular-nums">
                {selectedSeats.length === 0
                  ? 'Select up to 6 seats'
                  : `${selectedSeats.length} ${selectedSeats.length === 1 ? 'seat' : 'seats'} · ${selectedSeats
                      .map((s) => s.id)
                      .join(', ')}`}
              </p>
              <p className="font-mono text-base font-bold text-sky-300 tabular-nums">
                {formatINR(fare.totalINR)}
              </p>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-300">
              {mobileOpen ? 'Close' : 'Summary'}
              {mobileOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
            </span>
          </button>

          {!mobileOpen && step === 'seats' && (
            <button
              type="button"
              disabled={selectedSeats.length === 0}
              onClick={() => {
                setMobileOpen(true);
                onStepChange('passenger');
              }}
              className="rounded-lg bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 disabled:bg-slate-800 disabled:text-slate-500 whitespace-nowrap"
            >
              Continue
            </button>
          )}
        </div>

        {/* Expanded Bottom Sheet Drawer */}
        {mobileOpen && (
          <div className="h-[72vh] max-h-[620px] border-t border-slate-800 bg-[#0a101f]">
            {panelBody}
          </div>
        )}
      </div>
    </>
  );
};
