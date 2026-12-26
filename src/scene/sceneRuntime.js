// Mesin animasinya. Bagian ini tidak perlu diubah.
const limit = (value) => Math.min(1, Math.max(0, value))
const slowDown = (t) => 1 - (1 - t) ** 3
const overshoot = (t) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2
const bounceOut = (t) => {
  if (t < 1 / 2.75) return 7.5625 * t * t
  if (t < 2 / 2.75) return 7.5625 * (t - 1.5 / 2.75) ** 2 + 0.75
  if (t < 2.5 / 2.75) return 7.5625 * (t - 2.25 / 2.75) ** 2 + 0.9375
  return 7.5625 * (t - 2.625 / 2.75) ** 2 + 0.984375
}
const round = (value) => Math.round(value * 100) / 100

const MOST_OUTLINES = 80
const POINTS = 72

/** Titik-titik setiap garis tepi, beserta lingkaran yang luasnya sama. */
function readOutlines(path) {
  const d = path.getAttribute('d') ?? ''
  const starts = [...d.matchAll(/m/gi)].map(({ index }) => index)
  const probe = path.cloneNode()
  const lengths = starts.map((_, i) => {
    probe.setAttribute('d', d.slice(0, starts[i + 1]))
    return probe.getTotalLength()
  })
  return lengths.map((end, i) => {
    const from = lengths[i - 1] ?? 0
    const points = Array.from({ length: POINTS }, (_, n) => {
      const { x, y } = path.getPointAtLength(from + 0.001 + ((end - from) * n) / POINTS)
      return [x, y]
    })
    const middle = [0, 1].map((axis) => points.reduce((sum, point) => sum + point[axis], 0) / POINTS)
    const area = points.reduce((sum, [x, y], n) => {
      const [nextX, nextY] = points[(n + 1) % POINTS]
      return sum + (x * nextY - nextX * y) / 2
    }, 0)
    const radius = Math.sqrt(Math.abs(area) / Math.PI)
    const first = Math.atan2(points[0][1] - middle[1], points[0][0] - middle[0])
    const circle = points.map((_, n) => {
      const angle = first + (Math.sign(area) * 2 * Math.PI * n) / POINTS
      return [middle[0] + radius * Math.cos(angle), middle[1] + radius * Math.sin(angle)]
    })
    return { points, circle }
  })
}

function buildScene(svg, width, height) {
  const scale = Math.min(width / SCENE.width, height / SCENE.height) * SCENE.size
  const left = (width - SCENE.width * scale) / 2
  const top = (height - SCENE.height * scale) / 2
  svg.innerHTML =
    `<defs>${DEFS}</defs>` +
    (SCENE.background ? `<rect width="${width}" height="${height}" fill="${SCENE.background}"/>` : '') +
    `<g transform="translate(${left} ${top}) scale(${scale})">${ART.map((art) => `<g>${art}</g>`).join('')}</g>`
  return SCENE.layers.map((layer, i) => {
    const group = svg.lastElementChild.children[i]
    const shapes = [...group.querySelectorAll('path,rect,circle,ellipse,polygon,polyline,line')]
    const parts = []
    if (layer.preset === 'draw') {
      for (const shape of shapes) {
        const { fill, stroke } = getComputedStyle(shape)
        const style = shape.getAttribute('style') ?? ''
        const hasStroke = stroke !== 'none'
        shape.setAttribute('pathLength', 1)
        parts.push({ shape, style, hasStroke, color: hasStroke ? stroke : fill })
      }
    }
    if (layer.preset === 'morph') {
      const paths = shapes.filter((shape) => shape.tagName === 'path')
      const count = paths.reduce((sum, path) => sum + path.getAttribute('d').split(/m/i).length - 1, 0)
      // Terlalu banyak bentuk membuat video lambat dibuat. Layer itu memakai pop.
      if (count <= MOST_OUTLINES) {
        for (const path of paths) {
          parts.push({ path, d: path.getAttribute('d'), outlines: readOutlines(path) })
        }
      }
    }
    return { ...layer, group, parts, above: layer.box[1] + layer.box[3] + top / scale }
  })
}

function showLayer(layer, t, progress, depth) {
  const { group, parts, box, preset } = layer
  const [x, y] = [box[0] + box[2] / 2, box[1] + box[3] / 2]
  const scaled = (size) => `translate(${x} ${y}) scale(${round(Math.max(0, size) * 100) / 100}) translate(${-x} ${-y})`
  let transform = ''
  let opacity = preset === 'none' || preset === 'parallax' ? 1 : limit(t * 5)
  if (preset === 'fade') opacity = slowDown(t)
  else if (preset === 'pop' || (preset === 'morph' && !parts.length)) transform = scaled(overshoot(t))
  else if (preset === 'bounce') {
    transform = `translate(0 ${round(-layer.above * (1 - bounceOut(t)))})`
    opacity = t > 0 ? 1 : 0
  } else if (preset === 'parallax') {
    transform = `translate(${round(Math.sin(progress * 2 * Math.PI) * depth * 0.05 * SCENE.width)} 0)`
  } else if (preset === 'draw') {
    const line = slowDown(limit(t / 0.7))
    const fill = limit((t - 0.6) / 0.4)
    for (const { shape, style, hasStroke, color } of parts) {
      shape.setAttribute(
        'style',
        t === 1
          ? style
          : `${style};stroke:${color};stroke-dasharray:1;stroke-dashoffset:${round((1 - line) * 100) / 100};fill-opacity:${round(fill)};` +
              (hasStroke ? '' : `stroke-width:${SCENE.width / 200};stroke-opacity:${round(1 - fill)}`),
      )
    }
  } else if (preset === 'morph') {
    transform = scaled(0.4 + 0.6 * slowDown(limit(t * 2)))
    const share = slowDown(limit((t - 0.25) / 0.75))
    for (const { path, d, outlines } of parts) {
      const mix = ({ points, circle }) =>
        `M${points.map((point, n) => point.map((v, axis) => round(circle[n][axis] + (v - circle[n][axis]) * share)).join(' ')).join('L')}Z`
      path.setAttribute('d', t === 1 ? d : outlines.map(mix).join(''))
    }
  }
  group.setAttribute('transform', transform)
  group.setAttribute('opacity', round(opacity))
}

let shownLayers
function draw(svg, width, height, frame, progress) {
  shownLayers ??= buildScene(svg, width, height)
  const time = performance.now() / 1000
  const end = progress > 0 ? time / progress : Infinity
  shownLayers.forEach((layer, i) => {
    const enter = (time - layer.start) / layer.length
    const leave = SCENE.leave ? (end - time - layer.start) / layer.length : 1
    showLayer(layer, limit(Math.min(enter, leave)), progress, (i + 1) / shownLayers.length)
  })
}
