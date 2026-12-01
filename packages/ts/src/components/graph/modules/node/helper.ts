import { BaseType, Selection } from 'd3-selection'
import { interpolate } from 'd3-interpolate'
import { max, mean } from 'd3-array'
import { Arc } from 'd3-shape'

// Types
import { ColorAccessor, NumericAccessor } from '@/types/accessor'
import { GraphInputLink, GraphInputNode } from '@/types/graph'

// Utils
import { scoreRectPath } from '@/utils/path'
import { isEmpty, isFiniteNumber, isNumber, getNumber, getString } from '@/utils/data'
import { getColor, getHexValue, hexToBrightness } from '@/utils/color'

// Local Types
import { GraphNode, GraphCircleLabel, GraphNodeAnimatedElement, GraphNodeAnimationState, GraphNodeShape } from '../../types'

// Config
import { GraphResolvedConfig } from '../../config'

export const NODE_SIZE = 30
export const LABEL_RECT_HORIZONTAL_PADDING = 10
export const LABEL_RECT_VERTICAL_PADDING = 4

export function getNodeSize<T> (d: T, nodeSizeAccessor: NumericAccessor<T>, index: number): number {
  return getNumber(d, nodeSizeAccessor, index) || NODE_SIZE
}

function _setInitialAnimState (el: GraphNodeAnimatedElement<SVGElement>, index: number): void {
  el._animState = {
    endAngle: 0,
    nodeIndex: index,
  }
}

// Animate the arc around node with keeping
// the current anim state info
export function arcTween<N extends GraphInputNode, L extends GraphInputLink> (
  d: GraphNode<N, L>,
  config: GraphResolvedConfig<N, L>,
  arcConstructor: Arc<any, GraphNodeAnimationState>,
  el: GraphNodeAnimatedElement<SVGElement>
): (t: number) => string {
  const { nodeStrokeWidth, nodeSize, nodeGaugeValue } = config
  if (!el._animState) _setInitialAnimState(el, d._index)

  const i = interpolate(el._animState, {
    endAngle: 2 * Math.PI * (getNumber(d, nodeGaugeValue, d._index) ?? 0) / 100,
    nodeIndex: d._index,
    nodeSize: getNodeSize(d, nodeSize, d._index),
    borderWidth: getNumber(d, nodeStrokeWidth, d._index) ?? 0,
  })
  el._animState = i(0)

  return (t: number): string => {
    el._animState = i(t)
    return arcConstructor(el._animState) ?? ''
  }
}

export function polyTween<N extends GraphInputNode, L extends GraphInputLink> (
  d: GraphNode<N, L>,
  config: GraphResolvedConfig<N, L>,
  polygonConstructor: (nodeSize: number, nEdges?: number, endAngle?: number, isOpen?: boolean) => string,
  el: GraphNodeAnimatedElement<SVGElement>
): (t: number) => string {
  const { nodeShape, nodeGaugeValue } = config
  const nodeSize = getNodeSize(d, config.nodeSize, d._index)
  let n: number
  switch (getString(d, nodeShape, d._index)) {
    case GraphNodeShape.Square:
      n = 4
      break
    case GraphNodeShape.Triangle:
      n = 3
      break
    case GraphNodeShape.Hexagon:
    default:
      n = 6
  }

  if (!el._animState) _setInitialAnimState(el, d._index)
  const i = interpolate(el._animState, {
    endAngle: 2 * Math.PI * (getNumber(d, nodeGaugeValue, d._index) ?? 0) / 100,
    nodeIndex: d._index,
  })
  el._animState = i(0)

  return (t: number): string => {
    el._animState = i(t)
    return n === 4 ? scoreRectPath({
      x: -nodeSize / 2,
      y: -nodeSize / 2,
      w: nodeSize,
      h: nodeSize,
      r: 5,
      score: el._animState.endAngle / (2 * Math.PI),
    }) : polygonConstructor(nodeSize, n, el._animState.endAngle, true)
  }
}

export function setLabelRect<T, K extends BaseType, L> (
  labelSelection: Selection<SVGGElement, T, K, L>,
  selector: string
): Selection<SVGRectElement, T, K, L> {
  // Set label background rectangle size by text size. Using the rendered
  // bounding box directly makes the rectangle work for multi-line (wrapped)
  // labels as well as single-line ones.
  // The rect is hidden when the rendered text is empty, so a node with only
  // a sub-label still shows its background rectangle.
  const labelTextSelection = labelSelection.select<SVGTextElement>(`.${selector}`)
  const labelIsEmpty = isEmpty(labelTextSelection.text())
  const labelTextBBox = (labelTextSelection.node() as SVGGraphicsElement).getBBox()
  const backgroundRect = labelSelection.select<SVGRectElement>('rect')
    .attr('visibility', labelIsEmpty ? 'hidden' : null)
    .attr('rx', 4)
    .attr('ry', 4)
    .attr('x', labelTextBBox.x - LABEL_RECT_HORIZONTAL_PADDING)
    .attr('y', labelTextBBox.y - LABEL_RECT_VERTICAL_PADDING)
    .attr('width', labelTextBBox.width + 2 * LABEL_RECT_HORIZONTAL_PADDING)
    .attr('height', labelTextBBox.height + 2 * LABEL_RECT_VERTICAL_PADDING)
    .style('transform', null)

  return backgroundRect
}

export function getX (node: GraphNode): number {
  const x = node._state?.fx ?? node.x
  return isFiniteNumber(x) ? x : 0
}

export function getY (node: GraphNode): number {
  const y = node._state?.fy ?? node.y
  return isFiniteNumber(y) ? y : 0
}

export function configuredNodeSize<T> (nodeSizeAccessor: NumericAccessor<T>): number {
  return isNumber(nodeSizeAccessor) ? nodeSizeAccessor : NODE_SIZE
}

export function getMaxNodeSize<T> (data: T[], nodeSize: NumericAccessor<T>): number {
  return max(data || [], (d, i) => getNodeSize(d, nodeSize, i)) || NODE_SIZE
}

export function getAverageNodeSize<T> (data: T[], nodeSize: NumericAccessor<T>): number {
  return mean(data || [], (d, i) => getNodeSize(d, nodeSize, i)) || NODE_SIZE
}

export function getSideLabelTextColor (label: GraphCircleLabel, context: SVGElement): string | null {
  if (!label.color) return null

  const hex = getHexValue(label.color, context)
  const brightness = hexToBrightness(hex ?? '')
  return brightness > 0.65 ? 'var(--vis-graph-node-side-label-fill-color-dark)' : 'var(--vis-graph-node-side-label-fill-color-bright)'
}

export function getNodeColor<T> (d: T, colorAccessor: ColorAccessor<T>, index: number): string | null {
  return getColor(d, colorAccessor, index, undefined, { dontFallbackToCssVar: true }) ?? null
}

export function getNodeIconColor<T> (d: T, colorAccessor: ColorAccessor<T>, index: number, context: SVGElement): string | null {
  const nodeColor = getNodeColor(d, colorAccessor, index)
  if (!nodeColor) return null

  const hex = getHexValue(nodeColor, context)
  const brightness = hexToBrightness(hex ?? '')
  return brightness > 0.65 ? 'var(--vis-graph-node-icon-fill-color-dark)' : 'var(--vis-graph-node-icon-fill-color-bright)'
}

export function isInternalHref (str: string | null | undefined): boolean {
  return !!str && /^#[^]+/.test(str)
}
