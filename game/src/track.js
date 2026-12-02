// Ember Ridge Circuit geometry: a closed Catmull-Rom spline through the
// control points, sampled into a dense polyline with arc lengths, so the
// game can ask "where is the track at distance s?" and "how far along the
// track is this point?" in constant-ish time.

const SAMPLES_PER_SEGMENT = 48;

function catmullRomPoint(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export class Track {
  constructor(controlPoints, halfWidth) {
    this.halfWidth = halfWidth;
    const n = controlPoints.length;
    const pts = [];
    for (let i = 0; i < n; i++) {
      const p0 = controlPoints[(i - 1 + n) % n];
      const p1 = controlPoints[i];
      const p2 = controlPoints[(i + 1) % n];
      const p3 = controlPoints[(i + 2) % n];
      for (let k = 0; k < SAMPLES_PER_SEGMENT; k++) {
        pts.push(catmullRomPoint(p0, p1, p2, p3, k / SAMPLES_PER_SEGMENT));
      }
    }
    this.points = pts;
    // Cumulative arc length at each sample; cum[0] = 0.
    this.cum = new Float64Array(pts.length + 1);
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      this.cum[i + 1] = this.cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    this.total = this.cum[pts.length];
  }

  // Wrap an arc distance into [0, total).
  wrap(s) {
    let v = s % this.total;
    if (v < 0) v += this.total;
    return v;
  }

  // Centreline point + heading at arc distance s (wrapped).
  pointAt(s) {
    const w = this.wrap(s);
    const pts = this.points;
    // Binary search the cumulative lengths.
    let lo = 0;
    let hi = pts.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.cum[mid + 1] < w) lo = mid + 1;
      else hi = mid;
    }
    const i = Math.min(lo, pts.length - 1);
    const segLen = this.cum[i + 1] - this.cum[i] || 1;
    const t = (w - this.cum[i]) / segLen;
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const x = a[0] + (b[0] - a[0]) * t;
    const y = a[1] + (b[1] - a[1]) * t;
    const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    return { x, y, angle, index: i };
  }

  // Closest centreline sample to (x, y). `hint` is the previous sample index
  // and lets the search start near the car; a full scan is cheap enough
  // (a few hundred points) that we just do it every call for correctness.
  nearest(x, y) {
    const pts = this.points;
    let best = 0;
    let bestD2 = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const dx = pts[i][0] - x;
      const dy = pts[i][1] - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = i;
      }
    }
    // Arc distance of the winning sample, refined by projecting onto the
    // segment that starts there.
    const a = pts[best];
    const b = pts[(best + 1) % pts.length];
    const abx = b[0] - a[0];
    const aby = b[1] - a[1];
    const len2 = abx * abx + aby * aby || 1;
    let t = ((x - a[0]) * abx + (y - a[1]) * aby) / len2;
    t = Math.max(0, Math.min(1, t));
    const s = this.cum[best] + t * Math.sqrt(len2);
    return { s: this.wrap(s), dist: Math.sqrt(bestD2), index: best };
  }

  // Approximate curvature (1/px) at arc distance s, from the heading change
  // over a short window. Used by the AI to brake for corners.
  curvatureAt(s) {
    const ahead = this.pointAt(s + 26).angle;
    const behind = this.pointAt(s - 26).angle;
    let d = ahead - behind;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    return Math.abs(d) / 52;
  }

  // Lateral offset of (x, y) from the centreline: positive is to the left
  // of the direction of travel. Used to keep cars from stacking exactly
  // on the racing line.
  lateralOffset(x, y, near) {
    const p = this.pointAt(near.s);
    const dx = x - p.x;
    const dy = y - p.y;
    const nx = -Math.sin(p.angle);
    const ny = Math.cos(p.angle);
    return dx * nx + dy * ny;
  }
}
