import React from 'react'
import { randomNumberGenerator } from '@src/utils/data'
import { VisSingleContainer, VisCircularBar } from '@unovis/react'
import type { TransitionComponentProps } from '@src/components/TransitionComponent'
import { getCircularBarColor } from './palette'

export const transitionComponent: TransitionComponentProps<number[]> = {
  data: (): number[] => Array(7).fill(0).map(() => randomNumberGenerator()),
  dataSeries: {
    noData: () => [],
    singleDataElement: (data: number[]) => [data[0]],
  },
  component: (props) => (
    <VisSingleContainer data={props.data}>
      <VisCircularBar<number> value={d => d} maxValue={1} color={getCircularBarColor} duration={props.duration ?? 800}/>
    </VisSingleContainer>
  ),
}
