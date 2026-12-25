// Turns the staircase outline of a group of pixels into straight lines and smooth curves.
export type Point = [number, number]
/** End point of a line, or two control points and the end point of a cubic curve. */
export type Segment = [Point] | [Point, Point, Point]
export interface Outline {
  start: Point
  segments: Segment[]
}

const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]]
const add = (a: Point, b: Point, scale = 1): Point => [a[0] + b[0] * scale, a[1] + b[1] * scale]
const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1]
const length = (a: Point) => Math.hypot(a[0], a[1])
const unit = (a: Point): Point => {
  const size = length(a) || 1
  return [a[0] / size, a[1] / size]
}

/** Turning angle at every point, in radians, looking `reach` points back and ahead. */
function turningAngles(points: Point[], reach: number) {
  const n = points.length
  return points.map((point, i) => {
    const before = sub(point, points[(i - reach + n) % n])
    const after = sub(points[(i + reach) % n], point)
    return Math.abs(Math.atan2(before[0] * after[1] - before[1] * after[0], dot(before, after)))
  })
}

/** Direction of the best straight line through some points, and their center. */
function fitLine(points: Point[]) {
  const center: Point = [0, 0]
  for (const point of points) {
    center[0] += point[0] / points.length
    center[1] += point[1] / points.length
  }
  let [xx, xy, yy] = [0, 0, 0]
  for (const point of points) {
    const [x, y] = sub(point, center)
    xx += x * x
    xy += x * y
    yy += y * y
  }
  const angle = Math.atan2(2 * xy, xx - yy) / 2
  return { center, direction: [Math.cos(angle), Math.sin(angle)] as Point }
}

const angleBetween = (a: Point, b: Point) =>
  Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], dot(a, b)))

/** Rounder than this, in pixels, is meant to be round. */
const MAX_CORNER_RADIUS = 2.6

interface Corner {
  index: number
  point: Point
}

function findCorners(points: Point[]): Corner[] {
  const n = points.length
  const reach = Math.min(8, Math.floor(n / 6))
  if (reach < 3) return []
  // A single pixel out of line must not look like a corner.
  const angles = turningAngles(smooth(points, true), reach)
  const corners: Corner[] = []
  for (let i = 0; i < n; i++) {
    if (angles[i] < 0.5) continue
    let isPeak = true
    for (let k = 1; k <= reach && isPeak; k++) {
      if (angles[(i + k) % n] > angles[i] || angles[(i - k + n) % n] >= angles[i]) isPeak = false
    }
    if (!isPeak) continue
    // A round shape turns just as much further away. A corner has straighter sides.
    const sides = [angles[(i + reach) % n], angles[(i - reach + n) % n]]
    if (sides[0] + sides[1] > angles[i] * 1.24) continue
    // Where a line runs into a curve, only one side is straight.
    if (angles[i] < 1 && Math.max(...sides) > angles[i] * 0.68) continue

    // Smoothing has rounded the tip. The sides still point to where it was.
    let point = points[i]
    const take = (sign: number) =>
      Array.from({ length: 8 }, (_, k) => points[(i + sign * (k + 4) + n * 2) % n])
    if (n > 40) {
      const a = fitLine(take(-1))
      const b = fitLine(take(1))
      const cross = a.direction[0] * b.direction[1] - a.direction[1] * b.direction[0]
      if (Math.abs(cross) > 0.3) {
        const gap = sub(b.center, a.center)
        const along = (gap[0] * b.direction[1] - gap[1] * b.direction[0]) / cross
        const tip = add(a.center, a.direction, along)
        // How round the outline is here. A blurred corner is a bit round, too.
        const near = Array.from({ length: 9 }, (_, k) => points[(i + k - 4 + n) % n])
        const distance = Math.min(...near.map((other) => length(sub(tip, other))))
        const half = (Math.PI - angleBetween(sub(b.center, tip), sub(tip, a.center))) / 2
        if (distance / (1 / Math.sin(half) - 1) > MAX_CORNER_RADIUS) continue
        // Short sides are not straight enough to say more about the tip.
        const far = length(sub(tip, point))
        if (far < 5) point = add(point, sub(tip, point), Math.min(1, 2.5 / (far || 1)))
      } else if (angles[i] > 2) continue // the round end of a line
    }
    corners.push({ index: i, point })
  }
  return [...corners, ...findSmallCorners(points, corners)].sort((a, b) => a.index - b.index)
}

/** Corners close together, such as the ends of a letter, which look round from further away. */
function findSmallCorners(points: Point[], known: Corner[]): Corner[] {
  const n = points.length
  const reach = 4
  if (n < 16) return []
  const soft = points.map((point, i): Point => {
    const [a, b] = [points[(i - 1 + n) % n], points[(i + 1) % n]]
    return [(a[0] + 2 * point[0] + b[0]) / 4, (a[1] + 2 * point[1] + b[1]) / 4]
  })
  const angles = turningAngles(soft, reach)
  const corners: Corner[] = []
  for (let i = 0; i < n; i++) {
    if (angles[i] < 1.1 || angles[i] > 2.4) continue
    let isPeak = true
    for (let k = 1; k <= 3 && isPeak; k++) {
      if (angles[(i + k) % n] > angles[i] || angles[(i - k + n) % n] >= angles[i]) isPeak = false
    }
    if (!isPeak) continue
    if (known.some(({ index }) => Math.min((i - index + n) % n, (index - i + n) % n) < 9)) continue
    const [a, b] = [-1, 1].map((sign) =>
      fitLine([2, 3, 4, 5].map((k) => points[(i + sign * k + n) % n])),
    )
    const cross = turn(a.direction, b.direction)
    if (Math.abs(cross) < 0.6) continue
    // Both sides have to be straight.
    const isBent = [a, b].some(({ center, direction }, side) =>
      [2, 3, 4, 5].some((k) => {
        const point = points[(i + (side ? k : -k) + n) % n]
        return Math.abs(turn(sub(point, center), direction)) > 0.35
      }),
    )
    if (isBent) continue
    const tip = add(a.center, a.direction, turn(sub(b.center, a.center), b.direction) / cross)
    if (length(sub(tip, points[i])) < 2) corners.push({ index: i, point: tip })
  }
  return corners
}

/** Averages out the pixel steps. The ends stay where they are, unless the path is closed. */
function smooth(points: Point[], closed: boolean) {
  const weights = [6, 5, 3, 1] // about a Gaussian
  const n = points.length
  return points.map((point, i): Point => {
    if (!closed && (i === 0 || i === n - 1)) return point
    const reach = closed ? 3 : Math.min(3, i, n - 1 - i)
    let [x, y, total] = [0, 0, 0]
    for (let k = -reach; k <= reach; k++) {
      const weight = weights[Math.abs(k)]
      const [px, py] = points[(i + k + n) % n]
      x += px * weight
      y += py * weight
      total += weight
    }
    return [x / total, y / total]
  })
}

/** Short paths would shrink, so only longer ones are smoothed more than once. */
function smoothWell(points: Point[], closed: boolean) {
  const rounds = points.length > 80 ? 4 : points.length > 30 ? 2 : 1
  const smoothAll = (from: Point[]) => {
    for (let round = 0; round < rounds; round++) from = smooth(from, closed)
    return from
  }
  const smoothed = smoothAll(points)
  // Smoothing pulls curves inwards. What it took away tells how much, so put that back.
  const lost = smoothAll(points.map((point, i) => sub(point, smoothed[i])))
  return smoothed.map((point, i) => add(point, lost[i]))
}

const bezier = ([p0, p1, p2, p3]: Point[], t: number): Point => {
  const s = 1 - t
  const [a, b, c, d] = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t]
  return [
    a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0],
    a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1],
  ]
}

function isStraight(points: Point[], first: number, last: number, tolerance: number) {
  const start = points[first]
  const line = sub(points[last], start)
  const direction = unit(line)
  for (let i = first + 1; i < last; i++) {
    const offset = sub(points[i], start)
    // Nearest place between the ends. An outline with one corner starts and ends there.
    const along = Math.min(length(line), Math.max(0, dot(offset, direction)))
    if (length(sub(offset, add([0, 0], direction, along))) > tolerance) return false
  }
  return true
}

/** Schneider's method: one curve if it stays close to the points, otherwise split and repeat. */
function fitCubic(
  points: Point[],
  first: number,
  last: number,
  startDirection: Point,
  endDirection: Point,
  tolerance: number,
  output: Segment[],
) {
  const p0 = points[first]
  const p3 = points[last]
  if (last - first < 2) {
    output.push([p3])
    return
  }
  const distances = [0]
  for (let i = first + 1; i <= last; i++) {
    distances.push(distances[i - first - 1] + length(sub(points[i], points[i - 1])))
  }
  const total = distances[last - first] || 1
  const times = distances.map((distance) => distance / total)

  let worst = 0
  let split = (first + last) >> 1
  for (let round = 0; round < 5; round++) {
    // Least squares for the lengths of the two handles.
    let [c00, c01, c11, x0, x1] = [0, 0, 0, 0, 0]
    for (let i = 0; i < times.length; i++) {
      const t = times[i]
      const s = 1 - t
      const a1: Point = [startDirection[0] * 3 * s * s * t, startDirection[1] * 3 * s * s * t]
      const a2: Point = [endDirection[0] * 3 * s * t * t, endDirection[1] * 3 * s * t * t]
      const rest = sub(points[first + i], bezier([p0, p0, p3, p3], t))
      c00 += dot(a1, a1)
      c01 += dot(a1, a2)
      c11 += dot(a2, a2)
      x0 += dot(a1, rest)
      x1 += dot(a2, rest)
    }
    const determinant = c00 * c11 - c01 * c01
    const chord = length(sub(p3, p0))
    let left = determinant ? (x0 * c11 - x1 * c01) / determinant : 0
    let right = determinant ? (c00 * x1 - c01 * x0) / determinant : 0
    // Very short or very long handles make loops and cusps.
    if (!(left > chord * 0.02 && right > chord * 0.02 && left < total && right < total)) {
      left = right = chord / 3
    }
    const curve = [p0, add(p0, startDirection, left), add(p3, endDirection, right), p3]

    worst = 0
    for (let i = 1; i < times.length - 1; i++) {
      const error = length(sub(bezier(curve, times[i]), points[first + i]))
      if (error > worst) {
        worst = error
        split = first + i
      }
    }
    if (worst <= tolerance) {
      output.push([curve[1], curve[2], p3])
      return
    }
    if (worst > tolerance * 6) break
    // Newton's method: move every point's time to the nearest place on the curve.
    for (let i = 1; i < times.length - 1; i++) {
      const t = times[i]
      const s = 1 - t
      const off = sub(bezier(curve, t), points[first + i])
      const [d1, d2, d3] = [sub(curve[1], p0), sub(curve[2], curve[1]), sub(p3, curve[2])]
      const speed = add(add([d1[0] * 3 * s * s, d1[1] * 3 * s * s], d2, 6 * s * t), d3, 3 * t * t)
      const bend = add([0, 0], sub(d2, d1), 6 * s)
      const bend2 = add(bend, sub(d3, d2), 6 * t)
      const slope = dot(speed, speed) + dot(off, bend2)
      if (slope) times[i] = Math.min(1, Math.max(0, t - dot(off, speed) / slope))
    }
  }
  split = Math.min(last - 1, Math.max(first + 1, split))
  const reach = Math.min(4, split - first, last - split)
  const direction = unit(sub(points[split - reach], points[split + reach]))
  fitCubic(points, first, split, startDirection, direction, tolerance, output)
  const forward: Point = [-direction[0], -direction[1]]
  fitCubic(points, split, last, forward, endDirection, tolerance, output)
}

/** A long straight part of an outline: the first and last point, and the line through them. */
interface Run {
  first: number
  last: number
  center: Point
  direction: Point
}

const MIN_RUN = 80
/** How far points may be from a straight line, in pixels, and how much they may bend as a whole. */
const RUN_ERROR = 0.6
const RUN_BEND = 0.1
/** So many points at the ends may not leave the line together: there a curve begins. */
const RUN_END = 10

const turn = (a: Point, b: Point) => a[0] * b[1] - a[1] * b[0]

function fitRun(points: Point[], first: number, last: number, slack = 1): Run | null {
  const part = points.slice(first, last + 1)
  const { center, direction } = fitLine(part)
  if (dot(sub(part[part.length - 1], part[0]), direction) < 0) {
    direction[0] *= -1
    direction[1] *= -1
  }
  // Noise is on both sides of the line. A curve has its middle on one side and its ends on the other.
  const thirds = [0, 0, 0]
  const ends = [0, 0]
  for (let i = 0; i < part.length; i++) {
    const [x, y] = sub(part[i], center)
    const off = x * direction[1] - y * direction[0]
    if (Math.abs(off) > RUN_ERROR * slack) return null
    thirds[Math.floor((i * 3) / part.length)] += (off * 3) / part.length
    if (i < RUN_END) ends[0] += off / RUN_END
    if (i >= part.length - RUN_END) ends[1] += off / RUN_END
  }
  if (Math.abs(thirds[1] - (thirds[0] + thirds[2]) / 2) > RUN_BEND * slack) return null
  if (Math.max(...ends.map(Math.abs)) > 0.2 * slack) return null
  return { first, last, center, direction }
}

/** Finds long straight parts, so they become real lines instead of slightly wavy curves. */
function findRuns(points: Point[], from: number, to: number) {
  const runs: Run[] = []
  let start = from
  while (start + MIN_RUN <= to) {
    let run = fitRun(points, start, start + MIN_RUN)
    if (!run) {
      start += 4
      continue
    }
    for (let step = 256; step >= 1; step >>= 1) {
      for (;;) {
        const longer: Run | null = run.last + step <= to ? fitRun(points, start, run.last + step) : null
        if (!longer) break
        run = longer
      }
    }
    for (let step = 4; step >= 1; step >>= 1) {
      const least: number = runs.length > 0 ? runs[runs.length - 1].last + 1 : from
      const longer: Run | null = run.first - step >= least ? fitRun(points, run.first - step, run.last) : null
      if (longer) run = longer
    }
    // One line can be found in two parts, slightly beside each other.
    const previous = runs[runs.length - 1]
    if (previous && Math.abs(turn(previous.direction, run.direction)) < 0.015) {
      const whole = fitRun(points, previous.first, run.last, 2)
      if (whole) {
        runs.pop()
        run = whole
      }
    }
    runs.push(run)
    start = run.last + 1
  }
  return runs
}

const project = (point: Point, { center, direction }: Run) =>
  add(center, direction, dot(sub(point, center), direction))

/** Where two lines meet, or null if they are almost parallel. */
function intersect(a: Run, b: Run): Point | null {
  const cross = turn(a.direction, b.direction)
  if (Math.abs(cross) < 0.3) return null
  const gap = sub(b.center, a.center)
  return add(a.center, a.direction, (gap[0] * b.direction[1] - gap[1] * b.direction[0]) / cross)
}

/** `points` is a closed outline with about one point per pixel. */
export function fitOutline(points: Point[], tolerance: number): Outline {
  const n = points.length
  let corners = findCorners(points)
  const segments: Segment[] = []

  if (corners.length === 0) {
    const round = smoothWell(points, true)
    const [run] = findRuns(round, 0, n - 1)
    if (!run) {
      const reach = Math.min(4, n >> 2)
      const direction = unit(sub(round[reach], round[(n - reach) % n]))
      const closed = [...round, round[0]]
      const back: Point = [-direction[0], -direction[1]]
      fitCubic(closed, 0, n, direction, back, tolerance, segments)
      return { start: round[0], segments }
    }
    // Start in the middle of a straight part, where the ends meet without a bend.
    const index = (run.first + run.last) >> 1
    corners = [{ index, point: project(round[index], run) }]
  }

  const sides = corners.map((corner, c) => {
    const next = corners[(c + 1) % corners.length]
    const count = (next.index - corner.index + n) % n || n
    const side: Point[] = [corner.point]
    // Points right beside a corner are rounded off, so the sharp tip replaces them.
    for (let k = 1; k < count; k++) {
      if (count > 12 && (k < 4 || k > count - 4)) continue
      side.push(points[(corner.index + k) % n])
    }
    side.push(next.point)
    const smoothed = smoothWell(side, false)
    // The tips were estimated from few points, so they do not count here.
    return { points: smoothed, runs: findRuns(smoothed, 3, smoothed.length - 4) }
  })

  // A line that almost reaches a corner continues to it.
  const isNear = (tip: Point, run: Run) => length(sub(tip, project(tip, run))) < 1
  const reachesStart = (run?: Run) => run !== undefined && run.first <= 12
  const reachesEnd = (run: Run | undefined, side: Point[]) =>
    run !== undefined && run.last >= side.length - 13
  const tips = corners.map(({ point }, c) => {
    const before = sides[(c - 1 + sides.length) % sides.length]
    const a = before.runs[before.runs.length - 1]
    const b = sides[c].runs[0]
    const tip = reachesEnd(a, before.points) && reachesStart(b) ? intersect(a, b) : null
    return tip && length(sub(tip, point)) < 5 ? tip : point
  })

  sides.forEach(({ points: side, runs }, c) => {
    const last = side.length - 1
    side[0] = tips[c]
    side[last] = tips[(c + 1) % tips.length]
    if (isStraight(side, 0, last, tolerance * 1.4)) {
      segments.push([side[last]])
      return
    }
    const curve = (from: number, to: number, before?: Run, after?: Run) => {
      if (from >= to) return
      const reach = Math.min(6, to - from)
      const startDirection = before?.direction ?? unit(sub(side[from + reach], side[from]))
      const endDirection: Point = after
        ? [-after.direction[0], -after.direction[1]]
        : unit(sub(side[to - reach], side[to]))
      fitCubic(side, from, to, startDirection, endDirection, tolerance, segments)
    }
    let from = 0
    let before: Run | undefined
    for (const run of runs) {
      // Elsewhere it ends a little earlier, which leaves room for a smooth transition.
      const first = reachesStart(run) && isNear(side[0], run) ? 0 : run.first + RUN_END
      const end = reachesEnd(run, side) && isNear(side[last], run) ? last : run.last - RUN_END
      if (first > 0) side[first] = project(side[first], run)
      if (end < last) side[end] = project(side[end], run)
      curve(from, first, before, run)
      segments.push([side[end]])
      from = end
      before = run
    }
    curve(from, last, before)
  })
  return { start: tips[0], segments }
}
