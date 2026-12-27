const svgNamespace = 'http://www.w3.org/2000/svg'
const defsId = 'ps-detail-definitions'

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
    const convolution = document.createElementNS(svgNamespace, 'feConvolveMatrix')
    const weight = sharpness / 200
    convolution.setAttribute('order', '3')
    convolution.setAttribute(
      'kernelMatrix',
      `0 ${-weight} 0 ${-weight} ${1 + 4 * weight} ${-weight} 0 ${-weight} 0`,
    )
    convolution.setAttribute('divisor', '1')
    convolution.setAttribute('edgeMode', 'duplicate')
    convolution.setAttribute('preserveAlpha', 'true')
    filter.append(convolution)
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
