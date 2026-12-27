const svgNamespace = 'http://www.w3.org/2000/svg'
const defsId = 'ps-detail-definitions'

function primitive<T extends keyof SVGElementTagNameMap>(
  name: T,
  attributes: Record<string, string>,
) {
  const element = document.createElementNS(svgNamespace, name)
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value)
  return element
}

function alphaEdgeMask() {
  // Eroded and dilated alpha differ wherever the convolution would
  // sample both sides of a cutout or translucent edge.
  const low = primitive('feMorphology', {
    in: 'SourceAlpha',
    operator: 'erode',
    radius: '1',
    result: 'low',
  })
  const high = primitive('feMorphology', {
    in: 'SourceAlpha',
    operator: 'dilate',
    radius: '1',
    result: 'high',
  })
  const differences = primitive('feComposite', {
    in: 'high',
    in2: 'low',
    operator: 'arithmetic',
    k2: '1',
    k3: '-1',
    result: 'differences',
  })
  const edges = primitive('feComponentTransfer', { in: 'differences', result: 'edges' })
  edges.append(primitive('feFuncA', { type: 'linear', slope: '255' }))
  return [low, high, differences, edges]
}

/** Use the four adjacent source pixels to accentuate local contrast. */
export function sharpenFilter(sharpness: number): string {
  const id = 'ps-sharpness-' + sharpness
  if (!document.getElementById(id)) {
    const defs = document.getElementById(defsId) ?? createDefinitions()
    const filter = document.createElementNS(svgNamespace, 'filter')
    filter.id = id
    filter.setAttribute('color-interpolation-filters', 'sRGB')
    filter.setAttribute('x', '0')
    filter.setAttribute('y', '0')
    filter.setAttribute('width', '1')
    filter.setAttribute('height', '1')
    const weight = sharpness / 200
    filter.append(
      primitive('feConvolveMatrix', {
        in: 'SourceGraphic',
        order: '3',
        kernelMatrix: `0 ${-weight} 0 ${-weight} ${1 + 4 * weight} ${-weight} 0 ${-weight} 0`,
        divisor: '1',
        edgeMode: 'duplicate',
        preserveAlpha: 'true',
        result: 'sharpened',
      }),
      ...alphaEdgeMask(),
      primitive('feComposite', {
        in: 'SourceGraphic',
        in2: 'edges',
        operator: 'in',
        result: 'originalEdges',
      }),
      primitive('feComposite', {
        in: 'sharpened',
        in2: 'edges',
        operator: 'out',
        result: 'sharpInterior',
      }),
      primitive('feComposite', {
        in: 'sharpInterior',
        in2: 'originalEdges',
        operator: 'arithmetic',
        k2: '1',
        k3: '1',
      }),
    )
    defs.append(filter)
  }
  return `url(#${id})`
}

function createDefinitions() {
  const svg = document.createElementNS(svgNamespace, 'svg')
  svg.style.position = 'absolute'
  svg.setAttribute('width', '0')
  svg.setAttribute('height', '0')
  svg.setAttribute('aria-hidden', 'true')
  const defs = document.createElementNS(svgNamespace, 'defs')
  defs.id = defsId
  svg.append(defs)
  document.body.append(svg)
  return defs
}
