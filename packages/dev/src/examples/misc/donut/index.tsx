import React from 'react'
import { randomNumberGenerator } from '@src/utils/data'
import { VisSingleContainer, VisDonut } from '@unovis/react'
import type { TransitionComponentProps } from '@src/components/TransitionComponent'

export const transitionComponent: TransitionComponentProps<number[]> = {
  data: (): number[] => Array(10).fill(0).map(() => randomNumberGenerator()),
  dataSeries: {
    noData: () => [],
    singleDataElement: (data: number[]) => [data[0]],
  },
  component: (props) => (
    <VisSingleContainer data={props.data}>
      <VisDonut<number> value={d => d} duration={props.duration}/>
    </VisSingleContainer>
  ),
}
