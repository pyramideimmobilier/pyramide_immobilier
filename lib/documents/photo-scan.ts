// Turns the photo of a sheet into a clean scan: finds its four corners, lays it flat, whitens the paper and keeps
// the colours of the stamp and the ink. Everything is computed in the browser, nothing is sent anywhere.

export type Point = { x: number; y: number };
/** Top left, top right, bottom right, bottom left. */
export type Corners = [Point, Point, Point, Point];
export type Pixels = { data: Uint8ClampedArray; width: number; height: number };

/** Size of the picture searched for the sheet: enough for its edges, light for a phone. */
const SEARCH_SIZE = 480;
const ANGLES = 180;

type Line = { angle: number; distance: number };

/** The pixels reduced by averaging, so that grain and small writing fade. */
function reduce(source: Pixels, size: number) {
  const scale = Math.min(1, size / Math.max(source.width, source.height));
  const width = Math.max(1, Math.round(source.width * scale));
  const height = Math.max(1, Math.round(source.height * scale));
  const planes = [0, 1, 2].map(() => new Float32Array(width * height));
  for (let y = 0; y < height; y++) {
    const top = Math.floor(y * source.height / height);
    const bottom = Math.max(top + 1, Math.floor((y + 1) * source.height / height));
    for (let x = 0; x < width; x++) {
      const left = Math.floor(x * source.width / width);
      const right = Math.max(left + 1, Math.floor((x + 1) * source.width / width));
      let red = 0, green = 0, blue = 0;
      for (let v = top; v < bottom; v++) for (let u = left; u < right; u++) {
        const at = (v * source.width + u) * 4;
        red += source.data[at]; green += source.data[at + 1]; blue += source.data[at + 2];
      }
      const count = (bottom - top) * (right - left);
      const at = y * width + x;
      planes[0][at] = red / count; planes[1][at] = green / count; planes[2][at] = blue / count;
    }
  }
  return { planes, width, height };
}

/** Average over a square, twice: close to a soft blur, at a constant cost. */
function blur(plane: Float32Array, width: number, height: number, radius: number) {
  let from = plane;
  for (let pass = 0; pass < 2; pass++) {
    for (const [length, count, step, next] of [[width, height, 1, width], [height, width, width, 1]]) {
      const to = new Float32Array(from.length);
      for (let row = 0; row < count; row++) {
        const start = row * next;
        let sum = 0;
        for (let i = -radius; i <= radius; i++) sum += from[start + Math.min(length - 1, Math.max(0, i)) * step];
        for (let i = 0; i < length; i++) {
          to[start + i * step] = sum / (2 * radius + 1);
          sum += from[start + Math.min(length - 1, i + radius + 1) * step] - from[start + Math.max(0, i - radius) * step];
        }
      }
      from = to;
    }
  }
  return from;
}

/** Thin edges: how strong (0 to 1) and which way they face. Light and tint are both read, a white sheet on a cream table differs only by its tint. */
function findEdges(photo: Float32Array[], width: number, height: number) {
  // The writing is filled with the paper around it, so that only large shapes keep an edge.
  const planes = photo.map((plane) => spread(spread(plane, width, height, 4, Math.max), width, height, 4, Math.min));
  const size = width * height;
  const light = new Float32Array(size);
  const tint = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const [red, green, blue] = [planes[0][i], planes[1][i], planes[2][i]];
    light[i] = Math.log(24 + (red + green + blue) / 3);
    tint[i] = (red - blue) / (60 + red + green + blue);
  }
  const gx = new Float32Array(size), gy = new Float32Array(size), strength = new Float32Array(size);
  // A tint that changes under a constant light is a change of material; light alone may be a shadow.
  for (const [plane, weak] of [[blur(light, width, height, 1), 0.04], [blur(tint, width, height, 2), 0.004]] as const) {
    for (let y = 2; y < height - 2; y++) for (let x = 2; x < width - 2; x++) {
      const i = y * width + x;
      const dx = (plane[i + 2] - plane[i - 2]) / weak, dy = (plane[i + 2 * width] - plane[i - 2 * width]) / weak;
      const value = Math.hypot(dx, dy);
      if (value > strength[i]) { strength[i] = value; gx[i] = dx; gy[i] = dy; }
    }
  }
  const edges = new Float32Array(size);
  for (let y = 3; y < height - 3; y++) for (let x = 3; x < width - 3; x++) {
    const i = y * width + x;
    const value = strength[i];
    if (value < 0.7) continue;
    const across = Math.abs(gx[i]) > Math.abs(gy[i]) ? 1 : width;
    if (value >= strength[i - across] && value > strength[i + across]) edges[i] = Math.min(1, value / 3);
  }
  return { edges, gx, gy };
}

/** The straight lines that gather the most edges, either rather upright or rather level. */
function findLines(edges: Float32Array, gx: Float32Array, gy: Float32Array, width: number, height: number, upright: boolean) {
  const reach = Math.ceil(Math.hypot(width, height));
  const votes = new Float32Array(ANGLES * (2 * reach + 1));
  const cos = Array.from({ length: ANGLES }, (_, a) => Math.cos(a * Math.PI / ANGLES));
  const sin = Array.from({ length: ANGLES }, (_, a) => Math.sin(a * Math.PI / ANGLES));
  const span = 2 * reach + 1;
  const vote = (i: number, sign: 1 | -1) => {
    const x = i % width, y = (i - x) / width;
    const facing = Math.round(Math.atan2(gy[i], gx[i]) * ANGLES / Math.PI);
    for (let shift = -8; shift <= 8; shift++) {
      const angle = (facing + shift + 2 * ANGLES) % ANGLES;
      votes[angle * span + Math.round(x * cos[angle] + y * sin[angle]) + reach] += sign * edges[i];
    }
  };
  let free: number[] = [];
  for (let i = 0; i < edges.length; i++) if (edges[i] && (Math.abs(gx[i]) >= Math.abs(gy[i])) === upright) { free.push(i); vote(i, 1); }
  const lines: Line[] = [];
  while (lines.length < 12) {
    let best = 0;
    for (let i = 1; i < votes.length; i++) if (votes[i] > votes[best]) best = i;
    if (votes[best] < Math.min(width, height) * 0.05) break;
    const angle = Math.floor(best / span), distance = best % span - reach;
    lines.push({ angle: angle * Math.PI / ANGLES, distance });
    // The edges of this line are taken away, so that the next one is another line and not the same again.
    free = free.filter((i) => {
      const x = i % width, y = (i - x) / width;
      if (Math.abs(x * cos[angle] + y * sin[angle] - distance) > 3) return true;
      vote(i, -1);
      return false;
    });
    votes[best] = 0;
  }
  return lines;
}

function crossing(a: Line, b: Line): Point | null {
  const determinant = Math.cos(a.angle) * Math.sin(b.angle) - Math.sin(a.angle) * Math.cos(b.angle);
  if (Math.abs(determinant) < 0.3) return null;
  return {
    x: (a.distance * Math.sin(b.angle) - b.distance * Math.sin(a.angle)) / determinant,
    y: (b.distance * Math.cos(a.angle) - a.distance * Math.cos(b.angle)) / determinant,
  };
}

const lengthOf = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);

/** The corners of the sheet in the photo, or null when they are not clear enough to be trusted. */
export function findCorners(photo: Pixels): Corners | null {
  const { planes, width, height } = reduce(photo, SEARCH_SIZE);
  const { edges, gx, gy } = findEdges(planes, width, height);
  const uprights = findLines(edges, gx, gy, width, height, true);
  const levels = findLines(edges, gx, gy, width, height, false);

  // Share of a side that lies on an edge facing the right way.
  const support = (from: Point, to: Point) => {
    const steps = Math.max(8, Math.round(lengthOf(from, to) / 2));
    const nx = -(to.y - from.y) / lengthOf(from, to), ny = (to.x - from.x) / lengthOf(from, to);
    let found = 0;
    for (let step = 0; step <= steps; step++) {
      const x = from.x + (to.x - from.x) * step / steps, y = from.y + (to.y - from.y) * step / steps;
      let best = 0;
      for (let away = -2; away <= 2; away++) {
        const u = Math.round(x + nx * away), v = Math.round(y + ny * away);
        if (u < 0 || v < 0 || u >= width || v >= height) continue;
        const i = v * width + u;
        if (edges[i] && Math.abs(gx[i] * nx + gy[i] * ny) > 0.85 * Math.hypot(gx[i], gy[i])) best = Math.max(best, 0.5 + edges[i] / 2);
      }
      found += best;
    }
    return found / (steps + 1);
  };

  let best: Corners | null = null;
  let bestScore = 0;
  const margin = Math.max(width, height) * 0.02;
  const inside = (point: Point | null): point is Point => !!point && point.x > -margin && point.y > -margin && point.x < width + margin && point.y < height + margin;
  for (let i = 0; i < uprights.length; i++) for (let j = i + 1; j < uprights.length; j++) {
    for (let k = 0; k < levels.length; k++) for (let l = k + 1; l < levels.length; l++) {
      const points = [crossing(uprights[i], levels[k]), crossing(uprights[j], levels[k]), crossing(uprights[j], levels[l]), crossing(uprights[i], levels[l])];
      if (!points.every(inside)) continue;
      const corners = inOrder(points as Point[]);
      if (!isSheet(corners)) continue;
      const [a, b, c, d] = corners;
      const area = areaOf(corners) / (width * height);
      if (area < 0.12) continue;
      const across = (lengthOf(a, b) + lengthOf(d, c)) / 2, along = (lengthOf(b, c) + lengthOf(a, d)) / 2;
      const ratio = Math.max(across, along) / Math.min(across, along);
      if (ratio > 2) continue;
      const sides = [support(a, b), support(b, c), support(c, d), support(d, a)];
      const weakest = Math.min(...sides);
      if (weakest < 0.3) continue;
      // Every side must be seen; among the good ones, the larger and the closer to an A4 sheet wins over a frame printed on it.
      const score = (weakest + sides.reduce((sum, side) => sum + side, 0) / 4) * Math.pow(area, 0.35) * (1 - Math.min(0.4, Math.abs(ratio - Math.SQRT2) * 0.6));
      if (score > bestScore) { bestScore = score; best = corners; }
    }
  }
  if (!best) return null;

  // Each side is laid again along the edges really seen next to it, then the corners are taken from the new sides.
  const found: Corners = best;
  const sides = found.map((from, index) => {
    const to = found[(index + 1) % 4];
    const length = lengthOf(from, to);
    const ux = (to.x - from.x) / length, uy = (to.y - from.y) / length;
    let n = 0, st = 0, so = 0, stt = 0, sto = 0;
    for (let i = 0; i < edges.length; i++) {
      if (!edges[i]) continue;
      const dx = i % width - from.x, dy = Math.floor(i / width) - from.y;
      const along = dx * ux + dy * uy, off = dy * ux - dx * uy;
      if (Math.abs(off) > 4 || along < length * 0.04 || along > length * 0.96 || Math.abs(gy[i] * ux - gx[i] * uy) < 0.9 * Math.hypot(gx[i], gy[i])) continue;
      n += edges[i]; st += edges[i] * along; so += edges[i] * off; stt += edges[i] * along * along; sto += edges[i] * along * off;
    }
    const spreadOut = n * stt - st * st;
    const slope = spreadOut > 1 ? (n * sto - st * so) / spreadOut : 0;
    const start = n > 0 ? (so - slope * st) / n : 0;
    const angle = Math.atan2(uy + slope * ux, ux - slope * uy) + Math.PI / 2;
    return { angle, distance: (from.x - start * uy) * Math.cos(angle) + (from.y + start * ux) * Math.sin(angle) };
  });
  const refined = sides.map((side, index) => crossing(sides[(index + 3) % 4], side));
  if (refined.every((point, index) => point && lengthOf(point, found[index]) < 12)) best = refined as Corners;
  const scaleX = photo.width / width, scaleY = photo.height / height;
  return best.map(({ x, y }) => ({
    x: Math.min(photo.width, Math.max(0, (x + 0.5) * scaleX)), y: Math.min(photo.height, Math.max(0, (y + 0.5) * scaleY)),
  })) as Corners;
}

/** Four points in reading order, whatever the order they come in. */
export function inOrder(points: Point[]): Corners {
  const center = { x: points.reduce((sum, p) => sum + p.x, 0) / 4, y: points.reduce((sum, p) => sum + p.y, 0) / 4 };
  const turned = [...points].sort((a, b) => Math.atan2(a.y - center.y, a.x - center.x) - Math.atan2(b.y - center.y, b.x - center.x));
  const first = turned.reduce((best, point, index) => point.x + point.y < turned[best].x + turned[best].y ? index : best, 0);
  return [0, 1, 2, 3].map((step) => turned[(first + step) % 4]) as Corners;
}

const areaOf = (corners: Corners) => Math.abs(corners.reduce((sum, p, i) => sum + p.x * corners[(i + 1) % 4].y - corners[(i + 1) % 4].x * p.y, 0)) / 2;

/** Whether the four corners can be a sheet seen by a camera: no crossed or flattened shape. */
export function isSheet(corners: Corners) {
  return corners.every((corner, index) => {
    const before = corners[(index + 3) % 4], after = corners[(index + 1) % 4];
    const ax = before.x - corner.x, ay = before.y - corner.y, bx = after.x - corner.x, by = after.y - corner.y;
    const sizes = Math.hypot(ax, ay) * Math.hypot(bx, by);
    return sizes > 0 && Math.abs(ax * bx + ay * by) / sizes < 0.6 && bx * ay - by * ax > 0;
  });
}

/** The sheet between the four corners, laid flat on a page of the size given. */
export function flatten(photo: Pixels, corners: Corners, width: number, height: number): Pixels {
  const [a, b, c, d] = corners;
  // Perspective from the unit square to the four corners.
  const sx = a.x - b.x + c.x - d.x, sy = a.y - b.y + c.y - d.y;
  const dx1 = b.x - c.x, dx2 = d.x - c.x, dy1 = b.y - c.y, dy2 = d.y - c.y;
  const determinant = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / determinant, h = (dx1 * sy - sx * dy1) / determinant;
  const m = [b.x - a.x + g * b.x, d.x - a.x + h * d.x, a.x, b.y - a.y + g * b.y, d.y - a.y + h * d.y, a.y];
  const data = new Uint8ClampedArray(width * height * 4);
  const { data: from, width: w, height: ht } = photo;
  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / height;
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      const depth = g * u + h * v + 1;
      const px = Math.min(w - 1.001, Math.max(0, (m[0] * u + m[1] * v + m[2]) / depth - 0.5));
      const py = Math.min(ht - 1.001, Math.max(0, (m[3] * u + m[4] * v + m[5]) / depth - 0.5));
      const left = px | 0, top = py | 0;
      const fx = px - left, fy = py - top;
      const i = (top * w + left) * 4, below = i + w * 4, at = (y * width + x) * 4;
      for (let channel = 0; channel < 3; channel++) {
        const up = from[i + channel] + (from[i + 4 + channel] - from[i + channel]) * fx;
        const down = from[below + channel] + (from[below + 4 + channel] - from[below + channel]) * fx;
        data[at + channel] = up + (down - up) * fy;
      }
      data[at + 3] = 255;
    }
  }
  return { data, width, height };
}

/** Highest or lowest value around each point. */
function spread(plane: Float32Array, width: number, height: number, radius: number, pick: (a: number, b: number) => number) {
  const rows = new Float32Array(plane.length), result = new Float32Array(plane.length);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let value = plane[y * width + x];
    for (let u = Math.max(0, x - radius); u <= Math.min(width - 1, x + radius); u++) value = pick(value, plane[y * width + u]);
    rows[y * width + x] = value;
  }
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let value = rows[y * width + x];
    for (let v = Math.max(0, y - radius); v <= Math.min(height - 1, y + radius); v++) value = pick(value, rows[v * width + x]);
    result[y * width + x] = value;
  }
  return result;
}

const CELL = 8;
/** Under this share of the paper's light it is ink at its darkest; above the second it is paper. */
const DARK = 0.18, PAPER = 0.86;

/** Makes the paper white and evens out the shadows, in place. The colours of the ink and stamp stay. */
export function whiten(page: Pixels) {
  const { data, width, height } = page;
  const columns = Math.ceil(width / CELL), rows = Math.ceil(height / CELL);
  const papers = [0, 1, 2].map((channel) => {
    // The light of the bare paper: the lighter part of each small square, then writing is filled by what surrounds it.
    const cells = new Float32Array(columns * rows);
    for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
      const values: number[] = [];
      for (let y = row * CELL; y < Math.min(height, (row + 1) * CELL); y += 2) for (let x = column * CELL; x < Math.min(width, (column + 1) * CELL); x += 2) values.push(data[(y * width + x) * 4 + channel]);
      values.sort((a, b) => a - b);
      cells[row * columns + column] = values[Math.floor(values.length * 0.7)];
    }
    const radius = Math.max(2, Math.round(columns * 0.018));
    return blur(spread(spread(cells, columns, rows, radius, Math.max), columns, rows, radius, Math.min), columns, rows, 1);
  });
  const levels = new Uint8ClampedArray(1025);
  for (let i = 0; i <= 1024; i++) {
    const t = Math.min(1, Math.max(0, (i / 1024 - DARK) / (PAPER - DARK)));
    levels[i] = 255 * t;
  }
  const share = [0, 0, 0];
  for (let y = 0; y < height; y++) {
    const cy = Math.min(rows - 1.001, Math.max(0, (y + 0.5) / CELL - 0.5)), top = cy | 0, fy = cy - top;
    for (let x = 0; x < width; x++) {
      const cx = Math.min(columns - 1.001, Math.max(0, (x + 0.5) / CELL - 0.5)), left = cx | 0, fx = cx - left;
      const i = top * columns + left, at = (y * width + x) * 4;
      for (let channel = 0; channel < 3; channel++) {
        const paper = papers[channel];
        const up = paper[i] + (paper[i + 1] - paper[i]) * fx;
        const down = paper[i + columns] + (paper[i + columns + 1] - paper[i + columns]) * fx;
        share[channel] = Math.min(1, data[at + channel] / Math.max(16, up + (down - up) * fy));
      }
      // A tint is ink, not shadow: a pale stamp is deepened, or whitening the paper would wash it out.
      const highest = Math.max(share[0], share[1], share[2]);
      const ink = Math.min(1, Math.max(0, (highest - Math.min(share[0], share[1], share[2]) - 0.06) / 0.08)) * 0.8;
      for (let channel = 0; channel < 3; channel++) data[at + channel] = levels[Math.max(0, share[channel] - ink * (highest - share[channel])) * 1024 | 0];
    }
  }
  return page;
}
