import { Line } from '../dist/components/line/index.js'
import { LineDefaultConfig } from '../dist/components/line/config.js'
import { Crosshair } from '../dist/components/crosshair/index.js'
import { Graph } from '../dist/components/graph/index.js'
import { Sankey } from '../dist/components/sankey/index.js'

export const defaultWidth: number = LineDefaultConfig.lineWidth
export const lineWidth: number = new Line<{ value: number }>({ x: d => d.value, y: d => d.value }).config.lineWidth
export const crosshair = new Crosshair<{ value: number }>({ template: datum => datum?.value.toString() ?? '' })
export const graph = new Graph({ shouldDataUpdate: (previous, current) => previous !== current })
export const sankey = new Sankey({ linkSort: undefined, onLayoutCalculated: (_, __, depth) => depth?.toFixed() })
