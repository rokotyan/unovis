import { min, max } from 'd3-array'

// Types
import type { NumericAccessor } from '@/types/accessor'

// Utils
import { getNumber, isFiniteNumber, isNotNil } from '@/utils/data'

export function getLatLon<D> (datum: D, latitude: NumericAccessor<D>, longitude: NumericAccessor<D>, index?: number): { lat: number; lon: number } | undefined {
  const lat = getNumber(datum, latitude, index)
  const lon = getNumber(datum, longitude, index)
  if (isFiniteNumber(lat) && isFiniteNumber(lon)) return { lat, lon }
}

export function getDataLatLngBounds<D> (
  data: D[] | undefined,
  pointLatitude: NumericAccessor<D>,
  pointLongitude: NumericAccessor<D>,
  paddingDegrees = 1
): [[number, number], [number, number]] {
  const coordinates = (data ?? []).map(d => getLatLon(d, pointLatitude, pointLongitude)).filter(isNotNil)
  const north = max(coordinates, d => d.lat)
  const west = min(coordinates, d => d.lon)
  const south = min(coordinates, d => d.lat)
  const east = max(coordinates, d => d.lon)

  return [
    [north === undefined ? 90 : north + paddingDegrees, west === undefined ? -180 : west - paddingDegrees],
    [south === undefined ? -70 : south - paddingDegrees, east === undefined ? 180 : east + paddingDegrees],
  ]
}
