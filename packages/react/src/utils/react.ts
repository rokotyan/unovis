import { Children, forwardRef, memo } from 'react'
import type { ForwardedRef, ReactElement, ReactNode, RefAttributes } from 'react'
import { isEqual } from '@unovis/ts/utils/data'

// React's exotic component types erase generic props. Keep only the call signatures
// here so TypeScript can propagate a render function's type parameters to the wrapper.
export const forwardComponentRef = forwardRef as <Instance, Props>(
  render: (props: Props, ref: ForwardedRef<Instance>) => ReactElement | null
) => (props: Props & RefAttributes<Instance>) => ReactElement | null

export const memoComponent = memo as <Props>(
  render: (props: Props) => ReactElement | null,
  compare?: (prevProps: Readonly<Props>, nextProps: Readonly<Props>) => boolean
) => (props: Props) => ReactElement | null

// Compares two prop objects, skipping `children` and comparing `data` by reference:
// datasets can be large, so deep-comparing them on every render is too expensive
function arePropValuesEqual<PropTypes> (prevProps: PropTypes, nextProps: PropTypes): boolean {
  const propKeys = Array.from(new Set([...Object.keys(prevProps ?? {}), ...Object.keys(nextProps ?? {})])) as (keyof PropTypes)[]
  for (const key of propKeys) {
    if (key === 'children') continue
    if (key === 'data') {
      if (prevProps?.[key] !== nextProps?.[key]) return false
      continue
    }
    if (!(isEqual(prevProps?.[key], nextProps?.[key]))) return false
  }

  return true
}

export function arePropsEqual (prevProps: object, nextProps: object): boolean {
  const { children: prevChildNodes } = prevProps as { children?: ReactNode }
  const { children: nextChildNodes } = nextProps as { children?: ReactNode }
  if (typeof prevChildNodes !== typeof nextChildNodes) return false

  if (prevChildNodes && nextChildNodes) {
    const prevChildren = Children.toArray(prevChildNodes) as ReactElement[]
    const nextChildren = Children.toArray(nextChildNodes) as ReactElement[]
    if (prevChildren.length !== nextChildren.length) return false

    for (let i = 0; i < nextChildren.length; i += 1) {
      if (!arePropValuesEqual(prevChildren[i]?.props, nextChildren[i]?.props)) return false
    }
  }

  return arePropValuesEqual(prevProps, nextProps)
}
