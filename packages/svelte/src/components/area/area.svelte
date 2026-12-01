<script lang="ts">
  // !!! This code was automatically generated. You should not change it !!!
  import { Area as AreaCore } from '@unovis/ts/components/area'
  import type { AreaConfigInterface } from '@unovis/ts/components/area/config'
  import type { NumericAccessor } from '@unovis/ts/types/accessor'
  import { cloneDeep } from '@unovis/ts/utils/data'
  import { onMount, getContext } from 'svelte'

  import type { Lifecycle } from '../../types/context'
  import { arePropsEqual } from '../../utils/props'
  // type defs
  type Datum = $$Generic

  // data and required props
  // eslint-disable-next-line no-undef-init
  export let data: Datum[] | undefined = undefined
  export let x: NumericAccessor<Datum>
  export let y: NumericAccessor<Datum> | NumericAccessor<Datum>[]

  // config
  let prevConfig: AreaConfigInterface<Datum> | undefined
  let config: AreaConfigInterface<Datum>
  $: config = { x, y, ...$$restProps }

  // component declaration
  let component: AreaCore<Datum> | undefined
  const lifecycle = getContext<Lifecycle>('component')
  // Notifies the container that this component's data or config has changed, so it can re-render
  const dirty = getContext<(() => void) | undefined>('dirty')

  onMount(() => {
    component = new AreaCore<Datum>(config)
    return () => component?.destroy()
  })
  $: if (data !== undefined) { component?.setData(data); dirty?.() }
  $: if (!arePropsEqual(prevConfig, config)) {
    component?.setConfig(config)
    prevConfig = cloneDeep(config)
    // Refresh the container action when configuration changes
    component = component
    dirty?.()
  }

  /** Returns the component after it has mounted. */
  export function getComponent (): AreaCore<Datum> {
    if (!component) throw new Error('The Unovis component has not mounted yet')
    return component
  }

</script>

<vis-component use:lifecycle={component}></vis-component>

