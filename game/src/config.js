// Ember Ridge Grand Prix — configuration: canvas size, track shape, cars, race rules.
// All numbers are in canvas pixels / seconds; nothing here is loaded from the network.

export const VIEW_WIDTH = 1280;
export const VIEW_HEIGHT = 720;

export const RACE_LAPS = 5;
export const TRACK_HALF_WIDTH = 52;

// Control points of the Ember Ridge Circuit, in order of travel. A closed
// Catmull-Rom spline through these makes the centreline: a long bottom
// straight, a fast right-hander, a tight hairpin at the top-right, an
// S-curve across the top and a sweeping left-hand bowl back down.
export const TRACK_CONTROL_POINTS = [
  [180, 540],
  [520, 585],
  [830, 575],
  [1060, 520],
  [1150, 380],
  [1100, 220],
  [940, 150],
  [760, 165],
  [660, 250],
  [560, 150],
  [380, 130],
  [210, 190],
  [130, 330],
  [150, 470],
];

// Where the start/finish line sits: the centreline point nearest this spot,
// on the bottom straight.
export const START_ANCHOR = [350, 575];

// One car per driver. `topSpeed` is px/s, `accel` px/s^2, `grip` how quickly
// the car sheds sideways slide. The player starts at the back of the grid.
export const DRIVERS = [
  {
    name: 'Comet',
    driver: 'You',
    color: '#e8483f',
    dark: '#8f1d18',
    light: '#ff8a7a',
    number: 7,
    topSpeed: 302,
    accel: 212,
    grip: 5.2,
    isPlayer: true,
  },
  {
    name: 'Dune Fox',
    driver: 'Sable',
    color: '#f2b705',
    dark: '#8a6500',
    light: '#ffe066',
    number: 12,
    topSpeed: 296,
    accel: 206,
    grip: 5.0,
    isPlayer: false,
  },
  {
    name: 'Night Heron',
    driver: 'Mira',
    color: '#2ec4b6',
    dark: '#0f6f66',
    light: '#7de8dc',
    number: 23,
    topSpeed: 290,
    accel: 214,
    grip: 5.4,
    isPlayer: false,
  },
  {
    name: 'Juniper',
    driver: 'Ash',
    color: '#7ac74f',
    dark: '#3d6b1e',
    light: '#b5ec8a',
    number: 41,
    topSpeed: 284,
    accel: 202,
    grip: 5.1,
    isPlayer: false,
  },
];

// km/h shown for a speed in px/s.
export const KMH_PER_PX_S = 0.5;

// Physics tuning.
export const PHYSICS = {
  drag: 0.22, // exponential speed decay per second on tarmac
  offTrackDrag: 1.15, // extra decay when the car leaves the asphalt
  offTrackTopSpeed: 115, // px/s cap in the dirt
  brakeForce: 380, // px/s^2
  reverseTopSpeed: 90, // px/s
  maxSteerLow: 3.6, // rad/s at a standstill
  maxSteerHigh: 1.55, // rad/s at top speed
  handbrakeGrip: 1.7, // grip while the handbrake is held (lets the tail slide)
  collisionRadius: 14,
};

// Colours of the desert dusk the circuit sits in.
export const PALETTE = {
  sand: '#c98f4e',
  sandDark: '#b57a3e',
  sandLight: '#dcab6b',
  scrub: '#6b7a3a',
  rock: '#8a6f52',
  asphalt: '#33373f',
  asphaltEdge: '#20242b',
  kerbRed: '#d43d2a',
  kerbWhite: '#f2ede2',
  lineWhite: '#e8e4d8',
  hudPanel: 'rgba(16, 18, 24, 0.72)',
  hudText: '#f5f1e6',
  hudAccent: '#ffb703',
};
