import type { ComponentCore } from '@unovis/ts/core/component'
import type { Tooltip } from '@unovis/ts/components/tooltip'
import type { Crosshair } from '@unovis/ts/components/crosshair'
import type { Axis } from '@unovis/ts/components/axis'
import type { AxisType } from '@unovis/ts/components/axis/types'
import type { Annotations } from '@unovis/ts/components/annotations'
import type { InjectionKey, Ref } from 'vue'

export const componentAccessorKey = Symbol('componentAccessorKey') as InjectionKey<{
  data: Ref<any>;
  update: (c: ComponentCore<any>) => void;
  destroy: () => void;
  dirty: () => void;
}>

export const tooltipAccessorKey = Symbol('tooltipAccessorKey') as InjectionKey<{
  data: Ref<any>;
  update: (c: Tooltip) => void;
  destroy: () => void;
  dirty: () => void;
}>

export const crosshairAccessorKey = Symbol('crosshairAccessorKey') as InjectionKey<{
  data: Ref<any>;
  update: (c: Crosshair<any>) => void;
  destroy: () => void;
  dirty: () => void;
}>

export const axisAccessorKey = Symbol('axisAccessorKey') as InjectionKey< {
  data: Ref<any>;
  update: (c: Axis<any>) => void;
  destroy: (type: `${AxisType}` | undefined) => void;
  dirty: () => void;
}>

export const annotationsAccessorKey = Symbol('annotationsAccessorKey') as InjectionKey<{
  data: Ref<any>;
  update: (c: Annotations) => void;
  destroy: () => void;
  dirty: () => void;
}>
