export type RainLayout = 'contour' | 'downhill';

export const RAIN_DURATION = 12;
export const CONTOUR_HALF_LENGTH = 5.75;
export const CONTOUR_HALF_WIDTH = .30;
export const CONTOUR_FLOOR = -.40;
export const BERM_OFFSET = 1.05;
export const DOWNHILL_HEAD = -3.35;
export const DOWNHILL_EXIT = 4.55;

// Distances and heights belong to the illustration. Positive z points downhill.
export function contourCenter(x: number): number {
  return .39 * Math.sin(.52 * x) + .22 * Math.sin(.91 * x + .30);
}

export function downhillCenter(z: number): number {
  return .34 * Math.sin(.67 * z) + .15 * Math.sin(.31 * z - .65);
}

export function naturalGround(x: number, z: number): number {
  return .135 * (contourCenter(x) - z);
}

function transition(start: number, end: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

function mix(from: number, to: number, amount: number): number {
  return from * (1 - amount) + to * amount;
}

export function rainTerrain(layout: RainLayout, x: number, z: number): number {
  const ground = naturalGround(x, z);
  if (layout === 'downhill') {
    const across = Math.abs(x - downhillCenter(z));
    const cut = 1 - transition(.27, .95, across);
    // Continue the incision past the visible outlet; closing it here would form a dam.
    return ground - .40 * cut * transition(DOWNHILL_HEAD - .65, DOWNHILL_HEAD, z);
  }

  const offset = z - contourCenter(x);
  const crown = .39 + .014 * Math.cos(.75 * x);
  let profile = CONTOUR_FLOOR;
  if (offset < -CONTOUR_HALF_WIDTH) {
    profile = mix(ground, CONTOUR_FLOOR, transition(-1.16, -CONTOUR_HALF_WIDTH, offset));
  } else if (offset > BERM_OFFSET) {
    profile = mix(crown, ground, transition(BERM_OFFSET, 2.25, offset));
  } else if (offset > CONTOUR_HALF_WIDTH) {
    profile = mix(CONTOUR_FLOOR, crown, transition(CONTOUR_HALF_WIDTH, BERM_OFFSET, offset));
  }
  return mix(profile, ground, transition(CONTOUR_HALF_LENGTH, 6.2, Math.abs(x)));
}

// A shared qualitative storm clock. Front is the reach already wetted; pool and outlet
// describe the two different responses to that storm. Damp ground remains after it drains.
export function rainAt(seconds: number) {
  const t = Number.isNaN(seconds) ? 0 : Math.min(RAIN_DURATION, Math.max(0, seconds));
  return {
    rainfall: transition(0, .65, t) * (1 - transition(2.75, 4.05, t)),
    inflow: transition(.45, 1.55, t) * (1 - transition(4.10, 6.45, t)),
    front: transition(.45, 3.95, t),
    pool: transition(1.10, 5, t) * (1 - transition(6.10, RAIN_DURATION, t)),
    outlet: transition(3.95, 4.90, t) * (1 - transition(5.35, 8.25, t)),
    wetness: transition(.90, 7.20, t) * (1 - .25 * transition(8.90, RAIN_DURATION, t)),
  };
}
