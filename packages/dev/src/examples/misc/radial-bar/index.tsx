import React from 'react'
import { randomNumberGenerator } from '@src/utils/data'
import { VisSingleContainer, VisRadialBar } from '@unovis/react'
import type { TransitionComponentProps } from '@src/components/TransitionComponent'

export const transitionComponent: TransitionComponentProps<number[]> = {
  data: (): number[] => Array(4).fill(0).map(() => randomNumberGenerator()),
  dataSeries: {
    noData: () => [],
    singleDataElement: (data: number[]) => [data[0]],
  },
  component: (props) => (
    <VisSingleContainer data={props.data}>
      <VisRadialBar<number> value={d => d} duration={props.duration ?? 800}/>
    </VisSingleContainer>
  ),
}
