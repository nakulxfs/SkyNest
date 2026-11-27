/**
 * ============================================================================
 * SKYNEST CABIN, WING, SKY & PRICING CONFIGURATION
 * ============================================================================
 * Single source of truth for flight metadata, cabin layouts, seat coordinates,
 * over-wing row markings, INR pricing, taxes, pre-booked inventory, sky themes,
 * and 3D camera presets.
 */

export type CabinClassId = 'first' | 'business' | 'economy';
export type SeatStatus = 'available' | 'selected' | 'booked' | 'extra-legroom';
export type SeatPositionType = 'Window' | 'Middle' | 'Aisle';
export type CameraPresetId = 'overview' | 'top' | 'first' | 'business' | 'economy' | 'exterior';
export type SkyModeId = 'day' | 'sunset' | 'night';

export interface CabinClassConfig {
  id: CabinClassId;
  label: string;
  shortLabel: string;
  layoutLabel: string;
  startRow: number;
  endRow: number;
  /** Column letters in left-to-right order */
  columns: string[];
  /** Index after which the central aisle appears */
  aisleAfterIndex: number;
  /** World X coordinates (meters) matching each column */
  columnX: number[];
  /** Base fare per seat in INR */
  basePriceINR: number;
  /** Extra legroom surcharge in INR (applied to rows listed in extraLegroomRows) */
  extraLegroomSurchargeINR: number;
  /** Indian aviation GST rate applied to base + seat surcharge */
  gstRate: number;
  /** Row numbers in this cabin that feature extra legroom */
  extraLegroomRows: number[];
  /** Standard row pitch in meters */
  rowPitch: number;
  /** Additional pitch ahead of extra legroom rows (meters) */
  extraLegroomPitchBonus: number;
  /** 3D seat scale relative to economy standard seat */
  seatScale: { x: number; y: number; z: number };
  /** Seat pitch / legroom description shown in tooltips */
  pitchLabel: string;
}

export interface CameraPresetConfig {
  id: CameraPresetId;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
}

export interface SkyThemeConfig {
  id: SkyModeId;
  label: string;
  zenithHex: number;
  midSkyHex: number;
  horizonHex: number;
  groundHex: number;
  fogHex: number;
  fogDensity: number;
  sunDirection: [number, number, number];
  sunColorHex: number;
  sunLightIntensity: number;
  sunDiscOpacity: number;
  sunGlowStrength: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  hemiIntensity: number;
  cloudTintHex: number;
  cloudOpacity: number;
  starOpacity: number;
  cabinPointIntensity: number;
  exposure: number;
}

export interface SeatData {
  id: string;
  index: number;
  row: number;
  column: string;
  cabinClass: CabinClassId;
  cabinLabel: string;
  positionType: SeatPositionType;
  isBooked: boolean;
  isExtraLegroom: boolean;
  isExitRow: boolean;
  /** True for middle Economy rows located directly above the aircraft wings */
  isOverWing: boolean;
  priceINR: number;
  gstRate: number;
  pitchLabel: string;
  /** World 3D coordinates (meters), pivot grounded at floor y = 0 */
  worldPosition: [number, number, number];
  seatScale: { x: number; y: number; z: number };
}

export interface FareBreakdown {
  seatCount: number;
  baseFareINR: number;
  gstINR: number;
  airportFeeINR: number;
  totalINR: number;
}

export const CABIN_CONFIG = {
  brand: {
    name: 'SkyNest',
    demoLabel: 'Demo',
    disclaimer: 'Demo booking, not a real ticket',
  },

  flight: {
    flightNumber: 'SN-408',
    aircraft: 'SkyNest A350-900',
    originCode: 'DEL',
    originCity: 'Delhi',
    originTerminal: 'T3',
    destinationCode: 'BOM',
    destinationCity: 'Mumbai',
    destinationTerminal: 'T2',
    date: '14 Dec 2026',
    departureTime: '09:40',
    arrivalTime: '11:55',
    timezone: 'IST',
    duration: '2h 15m',
    stops: 'Non-stop',
  },

  bookingRules: {
    currency: 'INR',
    currencySymbol: '₹',
    maxSeatsPerBooking: 6,
    airportAndUserFeePerSeatINR: 450,
  },

  /**
   * Seat status visual palette (shared between 3D instanced materials & 2D legend/map)
   */
  colors: {
    available: {
      hex: '#3b82f6',
      threeHex: 0x3b76b8,
      label: 'Available',
      description: 'Standard selectable seat',
    },
    extraLegroom: {
      hex: '#14b8a6',
      threeHex: 0x16a394,
      label: 'Extra Legroom',
      description: 'Bulkhead or exit row with extra knee space',
    },
    selected: {
      hex: '#38bdf8',
      threeHex: 0x38bdf8,
      label: 'Selected',
      description: 'Currently in your booking',
    },
    booked: {
      hex: '#334155',
      threeHex: 0x263142,
      label: 'Booked',
      description: 'Occupied and unavailable',
    },
    hoverTint: 0x7dd3fc,
  },

  /**
   * Fuselage & wing attachment dimensional constants (meters)
   */
  fuselage: {
    innerRadius: 2.48,
    outerRadius: 2.6,
    floorY: 0,
    aisleHalfWidth: 0.36,
    frontBulkheadZ: -13.2,
    rearBulkheadZ: 15.0,
    firstToBusinessDividerZ: -8.65,
    businessToEconomyDividerZ: -3.95,
    exitRowNumber: 14,
    /** Middle Economy rows directly over the wingbox (partial downward view) */
    overWingStartRow: 11,
    overWingEndRow: 18,
  },

  /**
   * Cabin classes:
   * - First Class: 2 rows (1-2), 1-1 layout
   * - Business Class: 3 rows (3-5), 2-2 layout
   * - Economy Class: 20 rows (6-25), 3-3 layout
   */
  classes: {
    first: {
      id: 'first',
      label: 'First Class',
      shortLabel: 'First',
      layoutLabel: '1-1 Private Suite',
      startRow: 1,
      endRow: 2,
      columns: ['A', 'F'],
      aisleAfterIndex: 0,
      columnX: [-1.26, 1.26],
      basePriceINR: 28500,
      extraLegroomSurchargeINR: 0,
      gstRate: 0.12,
      extraLegroomRows: [],
      rowPitch: 1.72,
      extraLegroomPitchBonus: 0,
      seatScale: { x: 1.48, y: 1.12, z: 1.24 },
      pitchLabel: '78" Full-Flat Suite',
    },
    business: {
      id: 'business',
      label: 'Business Class',
      shortLabel: 'Business',
      layoutLabel: '2-2 Executive',
      startRow: 3,
      endRow: 5,
      columns: ['A', 'B', 'E', 'F'],
      aisleAfterIndex: 1,
      columnX: [-1.64, -0.82, 0.82, 1.64],
      basePriceINR: 14200,
      extraLegroomSurchargeINR: 1800,
      gstRate: 0.12,
      extraLegroomRows: [3],
      rowPitch: 1.26,
      extraLegroomPitchBonus: 0.24,
      seatScale: { x: 1.18, y: 1.06, z: 1.1 },
      pitchLabel: '46" Executive Pitch',
    },
    economy: {
      id: 'economy',
      label: 'Economy Class',
      shortLabel: 'Economy',
      layoutLabel: '3-3 Main Cabin',
      startRow: 6,
      endRow: 25,
      columns: ['A', 'B', 'C', 'D', 'E', 'F'],
      aisleAfterIndex: 2,
      columnX: [-1.74, -1.2, -0.66, 0.66, 1.2, 1.74],
      basePriceINR: 5400,
      extraLegroomSurchargeINR: 1200,
      gstRate: 0.05,
      extraLegroomRows: [6, 14],
      rowPitch: 0.86,
      extraLegroomPitchBonus: 0.34,
      seatScale: { x: 0.96, y: 1.0, z: 0.96 },
      pitchLabel: '32" Standard Pitch',
    },
  } as Record<CabinClassId, CabinClassConfig>,

  /**
   * Deterministic pre-booked seats across all 3 cabin classes
   */
  bookedSeats: [
    '1A',
    '3A', '3F', '4B', '5E',
    '6B', '6E',
    '7A', '7C', '8D', '8E', '9F',
    '10B', '11C', '11D', '12A', '13E',
    '14B', '14F',
    '15C', '16A', '16B', '17D', '18F',
    '19B', '19C', '20E', '21A', '22D', '23B', '24F', '25C',
  ],

  /**
   * 3D Camera presets for cabin class navigation and full exterior aircraft view
   */
  cameraPresets: {
    overview: {
      id: 'overview',
      label: 'Cabin view',
      position: [13.2, 9.6, 15.0],
      target: [0, 0.75, 0.8],
    },
    top: {
      id: 'top',
      label: 'Top view',
      position: [0, 32.0, 2.6],
      target: [0, 0.4, 1.2],
    },
    first: {
      id: 'first',
      label: 'First',
      position: [3.2, 2.9, -7.2],
      target: [0, 0.65, -10.9],
    },
    business: {
      id: 'business',
      label: 'Business',
      position: [3.8, 3.2, -2.1],
      target: [0, 0.6, -6.4],
    },
    economy: {
      id: 'economy',
      label: 'Economy',
      position: [5.4, 4.6, 11.2],
      target: [0, 0.55, 4.8],
    },
    exterior: {
      id: 'exterior',
      label: 'Exterior view',
      position: [29.5, 11.8, 22.5],
      target: [0, 1.8, 1.8],
    },
  } as Record<CameraPresetId, CameraPresetConfig>,

  /**
   * Day / Sunset / Night sky dome, lighting, cloud, and star themes
   */
  skyThemes: {
    day: {
      id: 'day',
      label: 'Day',
      zenithHex: 0x0c4a8e,
      midSkyHex: 0x3b82c4,
      horizonHex: 0xc2e2f7,
      groundHex: 0x7cb0d8,
      fogHex: 0xaad4ef,
      fogDensity: 0.0024,
      sunDirection: [0.58, 0.42, -0.7],
      sunColorHex: 0xfff8e7,
      sunLightIntensity: 2.35,
      sunDiscOpacity: 0.98,
      sunGlowStrength: 0.42,
      hemiSkyHex: 0xbae6fd,
      hemiGroundHex: 0x334155,
      hemiIntensity: 1.15,
      cloudTintHex: 0xffffff,
      cloudOpacity: 0.82,
      starOpacity: 0.0,
      cabinPointIntensity: 0.9,
      exposure: 1.12,
    },
    sunset: {
      id: 'sunset',
      label: 'Sunset',
      zenithHex: 0x132247,
      midSkyHex: 0x5c3c6b,
      horizonHex: 0xf59e56,
      groundHex: 0x2c243d,
      fogHex: 0x9b665c,
      fogDensity: 0.003,
      sunDirection: [-0.72, 0.14, -0.68],
      sunColorHex: 0xffa95c,
      sunLightIntensity: 2.1,
      sunDiscOpacity: 0.95,
      sunGlowStrength: 0.65,
      hemiSkyHex: 0xfdba74,
      hemiGroundHex: 0x1e293b,
      hemiIntensity: 0.95,
      cloudTintHex: 0xffccb0,
      cloudOpacity: 0.78,
      starOpacity: 0.22,
      cabinPointIntensity: 1.15,
      exposure: 1.08,
    },
    night: {
      id: 'night',
      label: 'Night',
      zenithHex: 0x020611,
      midSkyHex: 0x071228,
      horizonHex: 0x122645,
      groundHex: 0x040914,
      fogHex: 0x091529,
      fogDensity: 0.0032,
      sunDirection: [-0.45, 0.36, -0.82],
      sunColorHex: 0x93c5fd,
      sunLightIntensity: 0.78,
      sunDiscOpacity: 0.32,
      sunGlowStrength: 0.18,
      hemiSkyHex: 0x60a5fa,
      hemiGroundHex: 0x0b1120,
      hemiIntensity: 0.68,
      cloudTintHex: 0x263a5c,
      cloudOpacity: 0.45,
      starOpacity: 0.95,
      cabinPointIntensity: 1.45,
      exposure: 1.1,
    },
  } as Record<SkyModeId, SkyThemeConfig>,

  /**
   * Intro fly-through keyframes (tail -> cabin aisle glide -> overview)
   */
  introFlythrough: {
    startPosition: [0.0, 1.55, 13.8] as [number, number, number],
    startTarget: [0.0, 1.05, -6.0] as [number, number, number],
    midPosition: [0.0, 1.65, -2.5] as [number, number, number],
    midTarget: [0.0, 0.85, -12.0] as [number, number, number],
    durationSeconds: 3.4,
  },
} as const;

/**
 * Determine Window / Middle / Aisle label for any seat column in its class
 */
function getPositionType(colIndex: number, columns: readonly string[], aisleAfterIndex: number): SeatPositionType {
  if (colIndex === 0 || colIndex === columns.length - 1) return 'Window';
  if (colIndex === aisleAfterIndex || colIndex === aisleAfterIndex + 1) return 'Aisle';
  return 'Middle';
}

/**
 * Build the complete deterministic array of all 136 seats with exact 3D world coordinates
 */
export function generateCabinSeats(): SeatData[] {
  const bookedSet = new Set<string>(CABIN_CONFIG.bookedSeats);
  const seats: SeatData[] = [];
  let seatIndex = 0;

  // --- First Class (Rows 1-2) ---
  const firstCfg = CABIN_CONFIG.classes.first;
  let cursorZ = -11.55;
  for (let row = firstCfg.startRow; row <= firstCfg.endRow; row++) {
    const isExtraLegroom = firstCfg.extraLegroomRows.includes(row);
    firstCfg.columns.forEach((col, colIdx) => {
      const id = `${row}${col}`;
      seats.push({
        id,
        index: seatIndex++,
        row,
        column: col,
        cabinClass: 'first',
        cabinLabel: firstCfg.label,
        positionType: getPositionType(colIdx, firstCfg.columns, firstCfg.aisleAfterIndex),
        isBooked: bookedSet.has(id),
        isExtraLegroom,
        isExitRow: false,
        isOverWing: false,
        priceINR: firstCfg.basePriceINR + (isExtraLegroom ? firstCfg.extraLegroomSurchargeINR : 0),
        gstRate: firstCfg.gstRate,
        pitchLabel: firstCfg.pitchLabel,
        worldPosition: [firstCfg.columnX[colIdx], 0, cursorZ],
        seatScale: { ...firstCfg.seatScale },
      });
    });
    cursorZ += firstCfg.rowPitch;
  }

  // --- Business Class (Rows 3-5) ---
  const bizCfg = CABIN_CONFIG.classes.business;
  cursorZ = -7.35;
  for (let row = bizCfg.startRow; row <= bizCfg.endRow; row++) {
    const isExtraLegroom = bizCfg.extraLegroomRows.includes(row);
    if (row > bizCfg.startRow) {
      cursorZ += bizCfg.rowPitch + (isExtraLegroom ? bizCfg.extraLegroomPitchBonus : 0);
    }
    bizCfg.columns.forEach((col, colIdx) => {
      const id = `${row}${col}`;
      seats.push({
        id,
        index: seatIndex++,
        row,
        column: col,
        cabinClass: 'business',
        cabinLabel: bizCfg.label,
        positionType: getPositionType(colIdx, bizCfg.columns, bizCfg.aisleAfterIndex),
        isBooked: bookedSet.has(id),
        isExtraLegroom,
        isExitRow: false,
        isOverWing: false,
        priceINR: bizCfg.basePriceINR + (isExtraLegroom ? bizCfg.extraLegroomSurchargeINR : 0),
        gstRate: bizCfg.gstRate,
        pitchLabel: isExtraLegroom ? '52" Bulkhead Extra Legroom' : bizCfg.pitchLabel,
        worldPosition: [bizCfg.columnX[colIdx], 0, cursorZ],
        seatScale: { ...bizCfg.seatScale },
      });
    });
  }

  // --- Economy Class (Rows 6-25) ---
  const ecoCfg = CABIN_CONFIG.classes.economy;
  cursorZ = -2.75;
  for (let row = ecoCfg.startRow; row <= ecoCfg.endRow; row++) {
    const isExtraLegroom = ecoCfg.extraLegroomRows.includes(row);
    const isExitRow = row === CABIN_CONFIG.fuselage.exitRowNumber;
    const isOverWing =
      row >= CABIN_CONFIG.fuselage.overWingStartRow &&
      row <= CABIN_CONFIG.fuselage.overWingEndRow;

    if (row > ecoCfg.startRow) {
      cursorZ += ecoCfg.rowPitch + (isExtraLegroom ? ecoCfg.extraLegroomPitchBonus : 0);
    }
    ecoCfg.columns.forEach((col, colIdx) => {
      const id = `${row}${col}`;
      seats.push({
        id,
        index: seatIndex++,
        row,
        column: col,
        cabinClass: 'economy',
        cabinLabel: ecoCfg.label,
        positionType: getPositionType(colIdx, ecoCfg.columns, ecoCfg.aisleAfterIndex),
        isBooked: bookedSet.has(id),
        isExtraLegroom,
        isExitRow,
        isOverWing,
        priceINR: ecoCfg.basePriceINR + (isExtraLegroom ? ecoCfg.extraLegroomSurchargeINR : 0),
        gstRate: ecoCfg.gstRate,
        pitchLabel: isExitRow
          ? '38" Over-Wing Exit Legroom'
          : isExtraLegroom
            ? '37" Bulkhead Extra Legroom'
            : ecoCfg.pitchLabel,
        worldPosition: [ecoCfg.columnX[colIdx], 0, cursorZ],
        seatScale: { ...ecoCfg.seatScale },
      });
    });
  }

  return seats;
}

/**
 * Format INR currency cleanly using Indian numbering system (e.g. ₹28,500)
 */
export function formatINR(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

/**
 * Compute live itemized INR fare total including class-appropriate GST & airport user fees
 */
export function calculateFareBreakdown(selectedSeats: SeatData[]): FareBreakdown {
  let baseFareINR = 0;
  let gstINR = 0;

  for (const seat of selectedSeats) {
    baseFareINR += seat.priceINR;
    gstINR += Math.round(seat.priceINR * seat.gstRate);
  }

  const airportFeeINR =
    selectedSeats.length * CABIN_CONFIG.bookingRules.airportAndUserFeePerSeatINR;

  return {
    seatCount: selectedSeats.length,
    baseFareINR,
    gstINR,
    airportFeeINR,
    totalINR: baseFareINR + gstINR + airportFeeINR,
  };
}
