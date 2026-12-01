import React, { useCallback } from 'react'
import type { ChordNodeDatum } from '@unovis/ts/components/chord-diagram/types'
import { isString } from '@unovis/ts/utils/data'
import { VisSingleContainer, VisChordDiagram } from '@unovis/react'
import { generateHierarchyData } from '@src/utils/data'
import { ExampleViewerDurationProps } from '@src/components/ExampleViewer/index'

export const title = 'Chord Diagram Hierarchy Nodes'
export const subTitle = 'With various accessors'


const levels = { a: 3, b: 5, c: 7 }
const data = generateHierarchyData(50, levels)
type NodeDatum = ChordNodeDatum<typeof data.nodes[number]>
export const component = (props: ExampleViewerDurationProps): React.ReactNode => {
  const getColor = useCallback((n: NodeDatum) => {
    const a = 'id' in n ? n.a : undefined
    const ancestors = 'id' in n ? undefined : n.ancestors
    if (a === 'a0' || ancestors?.includes('a0')) return 'var(--vis-color0)'
    if (a === 'a1' || ancestors?.includes('a1')) return 'var(--vis-color1)'
    return 'var(--vis-color2)'
  }, [])
  const getLabelAlignment = useCallback((n: NodeDatum) => !('id' in n) && (n.height ?? 0) > 0 ? 'perpendicular' : 'along', [])
  const getLabel = useCallback((n: NodeDatum) => {
    if (!('id' in n)) return `${n.key} (${n.depth})`
    return isString(n.label) ? n.label : undefined
  }, [])
  return (
    <VisSingleContainer data={data} style={{ width: '100%', height: '100%' }}>
      <VisChordDiagram
        nodeLevels={Object.keys(levels)}
        nodeColor={getColor}
        nodeLabel={getLabel}
        nodeLabelAlignment={getLabelAlignment}
        duration={props.duration}
      />
    </VisSingleContainer>
  )
}
