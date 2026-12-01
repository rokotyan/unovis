import { max, min, mean, bisectLeft, bisectRight } from 'd3-array'
import { throttle as _throttle } from 'throttle-debounce'

// Types
import { NumericAccessor, StringAccessor, BooleanAccessor, ColorAccessor, GenericAccessor } from '@/types/accessor'
import { FindNearestDirection, StackValuesRecord } from '@/types/data'
import { ContinuousScale } from '@/types/scale'
import { DefaultedKeysOf, NoExtraKeys, WithDefaults } from '@/types/misc'

export const isNumber = <T>(a: T): a is T extends number ? T : never => typeof a === 'number'
export const isFiniteNumber = (a: unknown): a is number => Number.isFinite(a)
// eslint-disable-next-line @typescript-eslint/ban-types
export const isFunction = <T>(a: T): a is T extends Function ? T : never => typeof a === 'function'
export const isUndefined = <T>(a: T): a is T extends undefined ? T : never => a === undefined
export const isNil = (a: unknown): a is null | undefined => a == null
export const isNotNil = <T>(a: T): a is NonNullable<T> => a != null
export const isString = <T>(a: T): a is T extends string ? T : never => typeof a === 'string'
export const isArray = <T>(a: T): a is T extends any[] ? T : never => Array.isArray(a)
export const isObject = <T>(a: T): boolean => (a instanceof Object)
export const isAClassInstance = <T>(a: T): boolean => !!a?.constructor?.name && a.constructor.name !== 'Function' && a.constructor.name !== 'Object'
export const isPlainObject = <T>(a: T): boolean => isObject(a) && !isArray(a) && !isFunction(a) && !isAClassInstance(a)

export const isEmpty = <T>(obj: T): boolean => {
  return [Object, Array].includes((obj || {}).constructor as ArrayConstructor | ObjectConstructor) &&
    !Object.entries((obj || {})).length
}

// Based on https://github.com/maplibre/maplibre-gl-js/blob/e78ad7944ef768e67416daa4af86b0464bd0f617/src/style-spec/util/deep_equal.ts, 3-Clause BSD license
// `visited` holds the `a`-side references that are currently *on the recursion stack*, so that
// `visited.has(a)` means "we've re-entered a cycle" and nothing else. Entries are removed on the
// way out: a reference that merely appears twice in `a` (a repeated sibling, not a cycle) has to be
// compared against its own counterpart in `b` both times.
export const isEqual = (
  a: unknown | null | undefined,
  b: unknown | null | undefined,
  skipKeys: string[] = [],
  visited: Set<any> = new Set()
): boolean => {
  if (a === b) return true

  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false

    if (visited.has(a)) return true
    else visited.add(a)

    for (let i = 0; i < a.length; i++) {
      if (!isEqual(a[i], b[i], skipKeys, visited)) return false
    }

    visited.delete(a)
    return true
  }

  if (a instanceof Date && b instanceof Date) {
    return a.getTime() === b.getTime()
  }

  if (typeof a === 'object' && a !== null && b !== null) {
    if (!(typeof b === 'object')) return false

    const keysA = Object.keys(a).filter(key => !skipKeys.includes(key))
    const keysB = Object.keys(b).filter(key => !skipKeys.includes(key))

    if (keysA.length !== keysB.length) return false

    if (visited.has(a)) return true
    else visited.add(a)

    for (const key of keysA) {
      if (!isEqual((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key], skipKeys, visited)) return false
    }

    visited.delete(a)
    return true
  }

  return a === b
}

export const areArraysShallowEqual = (a: unknown[], b: unknown[]): boolean =>
  Boolean(a) && Boolean(b) && (a.length === b.length) && a.every((item, i) => item === b[i])

export const without = <T>(arr: Array<T>, ...args: T[]): Array<T> => arr.filter(item => !args.includes(item))
export const flatten = <T>(arr: Array<T | T[]>): Array<T> => arr.flat() as T[]
export const cloneDeep = <T>(obj: T, stack: Map<any, any> = new Map()): T => {
  if (typeof obj !== 'object' || obj === null) {
    return obj
  }

  if (obj instanceof Date) {
    return new Date(obj.getTime()) as unknown as T
  }

  if (obj instanceof Array) {
    const clone: unknown[] = []
    stack.set(obj, clone)
    for (const item of obj) {
      clone.push(stack.has(item) ? stack.get(item) : cloneDeep(item, stack))
    }
    return clone as unknown as T
  }

  // Class instances will be copied without cloning
  if (isAClassInstance(obj)) {
    const clone = obj
    return clone
  }

  if (obj instanceof Object) {
    const clone = {} as T
    stack.set(obj, clone)
    const objAsRecord = obj as Record<string | number, unknown>
    Object.keys(obj)
      .reduce((newObj: typeof objAsRecord, key: string | number): typeof objAsRecord => {
        newObj[key] = stack.has(objAsRecord[key]) ? stack.get(objAsRecord[key]) : cloneDeep(objAsRecord[key], stack)
        return newObj
      }, clone as typeof objAsRecord)

    return clone
  }

  return obj
}


export const merge = <T, K>(obj1: T, obj2: K, visited: Map<any, any> = new Map()): T & K => {
  type Rec = Record<string | number, unknown>

  // Clone `obj1` even when there's nothing to merge, so that callers never get a reference
  // to the original object (e.g. a shared default config) that they could accidentally mutate
  if (!obj1 || !obj2) return (obj1 ? cloneDeep(obj1) : obj1) as T & K
  if ((obj1 as unknown) === (obj2 as unknown)) return obj1 as T & K

  const newObj = (isAClassInstance(obj1 as Rec) ? obj1 : cloneDeep(obj1)) as T & K

  // Taking care of recursive structures
  if (visited.has(obj2)) return visited.get(obj2)
  else visited.set(obj2, newObj)

  Object.keys(obj2 as Rec).forEach(key => {
    // Preventing prototype pollution
    if (key === '__proto__' || key === 'constructor') return

    if (isPlainObject((obj1 as Rec)[key]) && isPlainObject((obj2 as Rec)[key])) {
      (newObj as Rec)[key] = merge((obj1 as Rec)[key], (obj2 as Rec)[key], visited)
    } else {
      // `cloneDeep` copies class instances and primitives by reference, and clones plain objects / arrays
      (newObj as Rec)[key] = cloneDeep((obj2 as Rec)[key])
    }
  })

  return newObj
}

/** Merges two objects into a new one, assigning the values by reference (unlike `merge`, which clones them).
 * Plain-object values present in both sources are merged recursively into new objects; `obj2` values
 * take precedence when defined. A supplied `undefined` retains a defined default. Intended for building
 * component configs from the immutable default configs:
 * it avoids deep-cloning the whole default config (and all the provided values) on every
 * configuration update, which is expensive when configs are updated frequently */
export const mergeByReference = <T, K>(obj1: T, obj2: K): T & K => {
  type Rec = Record<string | number, unknown>
  const result = { ...(obj1 as Rec) }

  for (const key of Object.keys((obj2 as Rec) ?? {})) {
    // Preventing prototype pollution
    if (key === '__proto__' || key === 'constructor') continue

    const value1 = (obj1 as Rec)?.[key]
    const value2 = (obj2 as Rec)[key]
    if (value2 === undefined && value1 !== undefined) continue
    result[key] = (isPlainObject(value1) && isPlainObject(value2)) ? mergeByReference(value1, value2) : value2
  }

  return result as T & K
}

/** Types a default config object as `T` with the defaulted properties (the ones that aren't `undefined`) marked as
 * required, e.g. `defineDefaults<LineConfigInterface<unknown>>()({ ... })`. Rejects unknown keys, including nested ones.
 * Curried because TypeScript can't infer the object's type when `T` is set explicitly. The return type is spelled out
 * (instead of `ResolvedConfig`) so that the emitted declarations contain the list of keys rather than the whole object type */
export function defineDefaults<T> (): <Defaults extends T>(defaults: Defaults & NoExtraKeys<T, Defaults>) => WithDefaults<T, DefaultedKeysOf<Defaults, T>> {
  return defaults => defaults as never
}

export const omit = <T extends Record<string | number | symbol, unknown>>(obj: T, props: Array<keyof T>): Partial<T> => {
  obj = { ...obj }
  props.forEach(prop => delete obj[prop])
  return obj
}

export const groupBy = <T> (arr: T[], accessor: (a: T, index: number) => string | number): Record<string | number, T[]> => {
  return arr.reduce(
    (grouped, v, i, a, k = accessor(v, i)) => (((grouped[k] || (grouped[k] = [])).push(v), grouped)),
    {} as Record<string | number, T[]>
  )
}

export const sortBy = <T>(arr: Array<T>, accessor: (a: T) => string | number): Array<T> => {
  return arr.concat() // The native sort method modifies the array in place. We use `.concat()` to copy the array first
    .sort((a, b): number => {
      return (accessor(a) > accessor(b)) ? 1 : ((accessor(b) > accessor(a)) ? -1 : 0)
    })
}

export const throttle = <T extends (...args: any[]) => any>(
  f: T,
  delay: number,
  options?: {
    noTrailing?: boolean;
    noLeading?: boolean;
    debounceMode?: boolean;
  }
): _throttle<T> => _throttle(delay, f, options)

export function getValue<T, ReturnType> (
  d: T,
  accessor: NumericAccessor<T> | StringAccessor<T> | BooleanAccessor<T> | ColorAccessor<T> | GenericAccessor<ReturnType, T>,
  index?: number
): ReturnType | null | undefined {
  // eslint-disable-next-line @typescript-eslint/ban-types
  if (isFunction(accessor)) return (accessor as Function)(d, index) as (ReturnType | null | undefined)
  else return accessor as unknown as (ReturnType | null | undefined)
}

export function getString<T> (d: T, accessor: StringAccessor<T>, i?: number): string | null | undefined {
  return getValue<T, string>(d, accessor, i)
}

export function getNumber<T> (d: T, accessor: NumericAccessor<T>, i?: number): number | null | undefined {
  return getValue<T, number>(d, accessor, i)
}

export function getBoolean<T> (d: T, accessor: BooleanAccessor<T>, i?: number): boolean | null | undefined {
  return getValue<T, boolean>(d, accessor, i)
}

export function clean<T> (data: T[]): NonNullable<T>[] {
  return data.filter((d): d is NonNullable<T> => !!d && !isNumber(d))
}

export function clamp (d: number, min: number, max: number): number {
  return Math.min(Math.max(d, min), max)
}

export function unique<T> (array: T[]): T[] {
  return Array.from(new Set(array))
}

export function countUnique<T> (array: T[], accessor = (d: unknown) => d): number {
  return new Set(array.map(d => accessor(d))).size
}

export function arrayOfIndices (n: number): number[] {
  return [...Array(n).keys()]
}

export function shallowDiff (o1: Record<string, unknown> = {}, o2: Record<string, unknown> = {}): Record<string, unknown> {
  return Object.keys(o2).reduce((diff, key) => {
    if (o1[key] === o2[key]) return diff
    return {
      ...diff,
      [key]: o2[key],
    }
  }, {})
}

/**
 * Extent of the data stacked along the y direction, starting from `baseline` instead of zero.
 * Used for floating bars and waterfall charts, and for `Area`'s `baseline` config property.
 */
export function getStackedExtentWithBaseline<Datum> (
  data: Datum[],
  baseline: NumericAccessor<Datum>,
  ...acs: NumericAccessor<Datum>[]
): [number | undefined, number | undefined] {
  if (!data) return [undefined, undefined]
  // The extent has to be derived from the stack bounds, not from the raw sums: with a non-zero
  // baseline both stacks start at the baseline, so a negative stack can still sit above zero
  // (and vice versa). Accumulating the same way `getStackedData` does keeps the two in sync.
  let minValue: number | undefined
  let maxValue: number | undefined
  data.forEach((d, i) => {
    const baselineValue = getNumber(d, baseline, i) || 0
    let positiveStack = baselineValue
    let negativeStack = baselineValue
    for (const a of acs as NumericAccessor<Datum>[]) {
      const value = getNumber(d, a, i) || 0
      if (value >= 0) positiveStack += value
      else negativeStack += value
    }

    if (maxValue === undefined || positiveStack > maxValue) maxValue = positiveStack
    if (minValue === undefined || negativeStack < minValue) minValue = negativeStack
  })
  // Both stacks start at the baseline, so a zero baseline always keeps 0 within the extent,
  // matching the pre-baseline behaviour. An empty dataset falls back to a zero extent.
  return [minValue ?? 0, maxValue ?? 0]
}

/**
 * Extent of the data stacked along the y direction, growing from zero.
 *
 * The baseline stays fixed at zero here so the trailing accessors can remain a rest parameter:
 * a `NumericAccessor` can be a bare number or null, so a positional baseline could never be told
 * apart from a leading accessor. Use `getStackedExtentWithBaseline` for a non-zero baseline.
 */
export function getStackedExtent<Datum> (data: Datum[], ...acs: NumericAccessor<Datum>[]): [number | undefined, number | undefined] {
  return getStackedExtentWithBaseline(data, 0, ...acs)
}

export function getStackedValues<Datum> (d: Datum, index: number, ...acs: NumericAccessor<Datum>[]): number[] {
  const values = []

  let positiveStack = 0
  let negativeStack = 0
  for (const a of acs as NumericAccessor<Datum>[]) {
    const value = getNumber(d, a, index) || 0
    if (value >= 0) {
      values.push(positiveStack += value)
    } else {
      values.push(negativeStack += value)
    }
  }

  return values
}

export function getStackedData<Datum> (
  data: Datum[],
  baseline: NumericAccessor<Datum>,
  acs: NumericAccessor<Datum>[],
  prevNegative?: boolean[] // to help guessing the stack direction (positive/negative) when the values are 0 or null
): StackValuesRecord[] {
  const baselineValues = data.map((d, i) => getNumber(d, baseline, i) || 0)
  const stackedData = acs.map((a, j): StackValuesRecord => {
    const average = mean(data, (d, i) => getNumber(d, a, i) || 0)
    const isMostlyNegative = average === 0 && prevNegative ? prevNegative[j] : average !== undefined && average < 0
    return Object.assign([] as [number, number][], { isMostlyNegative })
  })
  data.forEach((d, i) => {
    let positiveStack = baselineValues[i]
    let negativeStack = baselineValues[i]
    acs.forEach((a, j) => {
      const value = getNumber(d, a, i) || 0
      if (value >= 0) {
        stackedData[j].push([positiveStack, positiveStack += value])
      } else {
        stackedData[j].push([negativeStack, negativeStack += value])
      }
    })
  })

  return stackedData
}

export function getMin<Datum> (data: Datum[], ...acs: NumericAccessor<Datum>[]): number | undefined {
  if (!data) return undefined
  const minValue = min(data, (d, i) => min(acs as NumericAccessor<Datum>[], a => getNumber(d, a, i)))
  return minValue
}

export function getMax<Datum> (data: Datum[], ...acs: NumericAccessor<Datum>[]): number | undefined {
  if (!data) return undefined
  const maxValue = max(data, (d, i) => max(acs as NumericAccessor<Datum>[], a => getNumber(d, a, i)))
  return maxValue
}

export function getExtent<Datum> (data: Datum[], ...acs: NumericAccessor<Datum>[]): [number | undefined, number | undefined] {
  return [getMin(data, ...acs), getMax(data, ...acs)]
}

export function getSortedNumericValues<Datum> (data: Datum[], accessor: NumericAccessor<Datum>): { values: number[]; indices: number[] } {
  const entries: { value: number; index: number }[] = []
  data.forEach((datum, index) => {
    const raw = getNumber(datum, accessor, index)
    if (raw == null) return

    const value = Number(raw)
    if (Number.isFinite(value)) entries.push({ value, index })
  })
  entries.sort((a, b) => a.value - b.value)
  return { values: entries.map(d => d.value), indices: entries.map(d => d.index) }
}

export function findNearestNumericIndex (values: number[], value: number, direction: FindNearestDirection): number | undefined {
  if (!values.length || !Number.isFinite(value)) return undefined
  if (values.length === 1) return 0

  const index = direction === FindNearestDirection.Right
    ? bisectLeft(values, value, 0, values.length - 1)
    : bisectRight(values, value, 1, values.length)

  if (direction === FindNearestDirection.Right) return index
  if (direction === FindNearestDirection.Left) return index - 1
  if (index === values.length) return index - 1

  return value - values[index - 1] > values[index] - value ? index : index - 1
}

export function getNearest<Datum> (
  data: Datum[],
  value: number,
  accessor: NumericAccessor<Datum>,
  direction: FindNearestDirection = FindNearestDirection.Auto
): Datum | undefined {
  const { values, indices } = getSortedNumericValues(data, accessor)
  const index = findNearestNumericIndex(values, value, direction)
  return index === undefined ? undefined : data[indices[index]]
}

/** Finds the datum nearest to a point in the scaled (pixel) space, considering all the provided Y accessors
 * (regular and stacked) so that multi-series charts pick the nearest series point.
 * Returns the datum, its index and the squared distance to it, or `undefined` when there's nothing to snap to */
export function getNearest2D<Datum> (
  data: Datum[],
  point: [number, number],
  xScale: ContinuousScale,
  yScale: ContinuousScale,
  xAccessor: NumericAccessor<Datum>,
  yAccessors: NumericAccessor<Datum>[] = [],
  yStackedAccessors: NumericAccessor<Datum>[] = [],
  baselineAccessor?: NumericAccessor<Datum>
): { datum: Datum; index: number; distanceSq: number } | undefined {
  if (!data?.length || !xAccessor) return undefined

  const [pointX, pointY] = point
  let nearestIndex = -1
  let minDistanceSq = Infinity

  // Linear scan using squared distances (no `sqrt`, no sorting): O(n) per call, which is fast enough
  // for tens of thousands of points. If a dataset ever outgrows this, a quadtree built in the scaled
  // space (and invalidated on data / scale changes) would bring the lookup down to O(log n)
  for (let i = 0; i < data.length; i++) {
    const datum = data[i]
    const xValue = getNumber(datum, xAccessor, i)
    if (xValue == null) continue
    const x = xScale(xValue)
    if (!isFinite(x)) continue
    const distanceXSq = (x - pointX) ** 2

    // Stacked series (e.g. StackedBar, Area)
    if (yStackedAccessors.length) {
      const baselineValue = getNumber(datum, baselineAccessor, i) || 0
      const stackedValues = getStackedValues(datum, i, ...yStackedAccessors)
      for (let j = 0; j < stackedValues.length; j++) {
        if (!isNumber(getNumber(datum, yStackedAccessors[j], i))) continue
        const y = yScale(stackedValues[j] + baselineValue)
        const distanceSq = distanceXSq + (y - pointY) ** 2
        if (distanceSq < minDistanceSq) {
          minDistanceSq = distanceSq
          nearestIndex = i
        }
      }
    }

    // Regular series
    for (let j = 0; j < yAccessors.length; j++) {
      const value = getNumber(datum, yAccessors[j], i)
      if (!isNumber(value)) continue
      const y = yScale(value)
      const distanceSq = distanceXSq + (y - pointY) ** 2
      if (distanceSq < minDistanceSq) {
        minDistanceSq = distanceSq
        nearestIndex = i
      }
    }
  }

  if (nearestIndex === -1) return undefined
  return { datum: data[nearestIndex], index: nearestIndex, distanceSq: minDistanceSq }
}

export function filterDataByRange<Datum> (
  data: Datum[],
  range: [number, number],
  accessor: NumericAccessor<Datum>,
  includeNeighbors = false
): Datum[] {
  if (!accessor) return []

  const filteredData = data.filter((d, i) => {
    const value = getNumber(d, accessor, i)
    return value != null && (value >= range[0]) && (value <= range[1])
  })

  if (includeNeighbors) {
    // If `filteredData` is empty and `includeNeighbors` is true, try to find nearest points
    if (filteredData.length === 0) {
      const nearestLeft = getNearest(data, range[0], accessor, FindNearestDirection.Left)
      const nearestRight = getNearest(data, range[1], accessor, FindNearestDirection.Right)
      return [nearestLeft, nearestRight].filter(isNotNil)
    }

    // Find indices of first and last filtered points in original data
    const firstFilteredItem = filteredData[0]
    const lastFilteredItem = filteredData[filteredData.length - 1]

    const firstFilteredIndex = data.findIndex((d: Datum) => d === firstFilteredItem)
    const lastFilteredIndex = data.findIndex((d: Datum) => d === lastFilteredItem)

    // Include neighbors (if they exist)
    const startIndex = Math.max(0, firstFilteredIndex - 1)
    const endIndex = Math.min(data.length - 1, lastFilteredIndex + 1)

    // Return data from startIndex to endIndex (inclusive)
    return data.slice(startIndex, endIndex + 1)
  }
  return filteredData
}

export function isNumberWithinRange (value: number, range: [number, number]): boolean {
  return (value >= range[0] && value <= range[1]) || (value >= range[1] && value <= range[0])
}

export const ensureArray = <T>(value: T | T[] | null | undefined): T[] => {
  if (value === null || value === undefined) {
    return []
  }

  if (Array.isArray(value)) {
    return value
  }

  return [value]
}

/** Data join keys for the series of an XY component: a series' `colorKeys` entry when it's unique among the series, its index otherwise.
 * The two kinds are prefixed so a colour key can't collide with another series' index */
export function getSeriesKeys (seriesCount: number, colorKeys?: string[]): string[] {
  const keys = colorKeys?.slice(0, seriesCount) ?? []
  return Array.from({ length: seriesCount }, (_, i) => {
    const key = keys[i]
    const isUnique = !isUndefined(key) && keys.indexOf(key) === keys.lastIndexOf(key)
    return isUnique ? `key:${key}` : `index:${i}`
  })
}
