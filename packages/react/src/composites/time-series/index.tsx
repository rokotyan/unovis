import React, { useState, useMemo, useCallback } from 'react'
import { Spacing } from '@unovis/ts/types/spacing'
import { TextAlign } from '@unovis/ts/types/text'
import { Scale } from '@unovis/ts/types/scale'
import { VisXYContainer } from '@unovis/react/containers/xy-container'
import { VisArea } from '@unovis/react/components/area'
import { VisAxis } from '@unovis/react/components/axis'
import { VisCrosshair } from '@unovis/react/components/crosshair'
import { VisTooltip } from '@unovis/react/components/tooltip'
import { VisBrush, type VisBrushProps } from '@unovis/react/components/brush'

import s from './style.module.css'

export type VisTimeSeriesDatum = {
  timestamp: number;
  value: number;
  id?: string;
  color?: string;
}

export type VisTimeSeriesProps<Datum> = {
  data: Datum[];
  margin: Spacing;
  autoMargin: boolean;

  x: (d: Datum, i: number) => number;
  y: (d: Datum, i: number) => number;
  id: (d: Datum, i: number) => string;
  color: (d: Datum[], i: number) => string | null;
  cursor: string | ((d: Datum, i: number) => string);
  formatXTicks?: (timestamp: number) => string;
  formatYTicks?: (timestamp: number) => string;

  selectionMinLength: number;
  onBrushStart?: (selection: [number, number], e?: { sourceEvent: MouseEvent }, userDriven?: boolean) => void;
  onBrushMove?: (selection: [number, number], e?: { sourceEvent: MouseEvent }, userDriven?: boolean) => void;
  onBrushEnd?: (selection: [number, number], e?: { sourceEvent: MouseEvent }, userDriven?: boolean) => void;
  formatNavXTicks?: (timestamp: number) => string;

  xLabel?: string;
  yLabel?: string;

  crosshairTemplate?: (d: Datum) => string | HTMLElement;

  className?: string;
  height?: string;
}

function toAxisTickFormatter (format?: (timestamp: number) => string): ((tick: number | Date) => string) | undefined {
  return format && (tick => format(Number(tick)))
}

// eslint-disable-next-line @typescript-eslint/naming-convention
export function VisTimeSeries<Datum> (props: VisTimeSeriesProps<Datum>): JSX.Element {
  const [selectedRange, setSelectedRange] = useState<[number, number] | undefined>(undefined)
  const [animationDuration, setAnimationDuration] = useState<number | undefined>(0)
  const xScale = useMemo(() => Scale.scaleTime(), [])
  const xScaleNav = useMemo(() => Scale.scaleTime(), [])

  // On Mount
  // useEffect(() => {}, [])

  // On Props Update
  // useEffect(() => {})

  // Brush callbacks
  const onBrushStart = useCallback<NonNullable<VisBrushProps<Datum>['onBrushStart']>>((selection, e, userDriven): void => {
    if (userDriven) setAnimationDuration(0)
    if (selection) props.onBrushStart?.(selection, e, userDriven)
  }, [props.onBrushStart])

  const onBrushMove = useCallback<NonNullable<VisBrushProps<Datum>['onBrushMove']>>((selection, e, userDriven): void => {
    if (userDriven) setSelectedRange(selection)
    if (selection) props.onBrushMove?.(selection, e, userDriven)
  }, [props.onBrushMove])

  const onBrushEnd = useCallback<NonNullable<VisBrushProps<Datum>['onBrushEnd']>>((selection, e, userDriven): void => {
    if (userDriven) setSelectedRange(selection)
    setAnimationDuration(undefined)
    if (selection) props.onBrushEnd?.(selection, e, userDriven)
  }, [props.onBrushEnd])

  const { crosshairTemplate } = props
  const formattedCrosshairTemplate = useMemo(() => crosshairTemplate && (
    (d: Datum | undefined): string | HTMLElement => d === undefined ? '' : crosshairTemplate(d)
  ), [crosshairTemplate])
  const formatXTicks = useMemo(() => toAxisTickFormatter(props.formatXTicks), [props.formatXTicks])
  const formatYTicks = useMemo(() => toAxisTickFormatter(props.formatYTicks), [props.formatYTicks])
  const formatNavXTicks = useMemo(() => toAxisTickFormatter(props.formatXTicks ?? props.formatNavXTicks), [props.formatXTicks, props.formatNavXTicks])

  return (
    <div className={`${s.timeSeriesContainer}${props.className ? `.${props.className}` : ''}`} style={{ height: props.height }}>
      <VisXYContainer
        className={s.timeSeriesModule}
        data={props.data}
        xScale={xScale}
        xDomain={selectedRange}
        duration={animationDuration}
        scaleByDomain={true}
      >
        <VisArea
          x={props.x}
          y={props.y}
          color={props.color}
        />
        <VisAxis type='x' numTicks={5} tickFormat={formatXTicks} tickTextAlign={TextAlign.Center}/>
        <VisAxis type='y' tickFormat={formatYTicks} label={props.yLabel}/>
        <VisTooltip />
        <VisCrosshair<Datum> template={formattedCrosshairTemplate}/>
      </VisXYContainer>
      <VisXYContainer className={s.navigationModule} duration={0} xScale={xScaleNav} data={props.data}>
        <VisArea x={props.x} y={props.y} />
        <VisBrush draggable={true} onBrushStart={onBrushStart} onBrushMove={onBrushMove} onBrushEnd={onBrushEnd} />
        <VisAxis type='x' numTicks={5} tickFormat={formatNavXTicks} tickTextAlign={TextAlign.Right} label={props.xLabel}/>
        <VisAxis type='y' tickFormat={formatYTicks} minMaxTicksOnly={true} label={props.yLabel ? ' ' : undefined}/>
      </VisXYContainer>
    </div>
  )
}

VisTimeSeries.defaultProps = {
  margin: { top: 10, bottom: 10, left: 10, right: 10 },
  autoMargin: true,
  padding: {},

  x: (d: VisTimeSeriesDatum) => d.timestamp,
  y: (d: VisTimeSeriesDatum) => d.value,
  id: (d: VisTimeSeriesDatum) => d.id,
  color: (d: VisTimeSeriesDatum[]) => null,

  formatYTicks: (d: number) => d.toFixed(1),

  crosshairTemplate: (d: VisTimeSeriesDatum) =>
    `<div>Date: ${new Date(d.timestamp).toLocaleDateString()}</div><div>Value: ${d.value?.toFixed(1)}</div>`,
}
