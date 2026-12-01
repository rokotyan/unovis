import React from 'react'
import { VisSingleContainer, VisNestedDonut } from '@unovis/react'
import type { TransitionComponentProps } from '@src/components/TransitionComponent'
import { NestedDatum, generateNestedData } from '@src/utils/data'

export const transitionComponent: TransitionComponentProps<NestedDatum[]> = {
  data: () => generateNestedData(100, 3),
  dataSeries: {
    noData: () => [],
    singleLayer: data => data.map(d => ({ group: d.group })),
    twoRoots: data => data.filter(d => d.group !== 'A'),
  },
  component: (props) => (
    <VisSingleContainer data={props.data}>
      <VisNestedDonut
        direction={'outwards'}
        layers={[
          (d: NestedDatum) => d.group,
          (d: NestedDatum) => d.subgroup,
          (d: NestedDatum) => d.value?.toString(),
        ]}
        duration={props.duration}/>
    </VisSingleContainer>
  ),
}

