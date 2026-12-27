const svgNamespace = 'http://www.w3.org/2000/svg'
const defsId = 'ps-temperature-definitions'

/**
 * Reference immutable same-document filters so canvas can apply the channel
 * gains without a pixel readback. At most 200 definitions are ever needed.
 */
export function colorTemperatureFilter(temperature: number): string {
  const id = `ps-temperature-${temperature < 0 ? 'cool' : 'warm'}-${Math.abs(temperature)}`
  if (!document.getElementById(id)) {
    const defs = document.getElementById(defsId) ?? createDefinitions()
    const filter = document.createElementNS(svgNamespace, 'filter')
    filter.id = id
    filter.setAttribute('color-interpolation-filters', 'sRGB')
    filter.setAttribute('x', '0')
    filter.setAttribute('y', '0')
    filter.setAttribute('width', '1')
    filter.setAttribute('height', '1')
    const matrix = document.createElementNS(svgNamespace, 'feColorMatrix')
    matrix.setAttribute('type', 'matrix')
    const gain = 1 - Math.abs(temperature) / 400
    const red = temperature < 0 ? gain : 1
    const blue = temperature > 0 ? gain : 1
    matrix.setAttribute('values', `${red} 0 0 0 0  0 1 0 0 0  0 0 ${blue} 0 0  0 0 0 1 0`)
    filter.append(matrix)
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
