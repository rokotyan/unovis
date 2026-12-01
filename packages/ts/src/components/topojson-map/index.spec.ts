import { describe, expect, it } from 'vitest'
import { geoAlbersUsa } from 'd3-geo'

import { MapGraphDataModel } from '@/data-models/map-graph'
import { getDataLatLngBounds } from '@/utils/map'

import { TopoJSONMap } from './index'

describe('TopoJSONMap coordinates', () => {
  it.each([false, true])('skips invalid or clipped points with clustering set to %s', (clustering) => {
    const map = new TopoJSONMap({
      clustering,
      disableZoom: true,
      projection: geoAlbersUsa(),
    }, {
      points: [
        { id: 'valid', longitude: -100, latitude: 39 },
        { id: 'clipped', longitude: 0, latitude: 0 },
        { id: 'invalid', longitude: null, latitude: 39 },
      ],
    })

    try {
      map.render(0)
      expect(map.g.selectAll(`.${TopoJSONMap.selectors.point}`).size()).toBe(1)
      map.selectPointById('valid')
      expect(map.getSelectedPointId()).toBe('valid')
    } finally {
      map.destroy()
    }
  })

  it('includes zero coordinates in bounds and omits incomplete coordinate pairs', () => {
    const data = [{ lat: 0, lng: 0 }, { lat: 60, lng: null }, { lat: undefined, lng: 45 }]
    expect(getDataLatLngBounds(data, d => d.lat, d => d.lng, 0)).toEqual([[0, 0], [0, 0]])
  })
})

describe('MapGraphDataModel links', () => {
  it('preserves original link fields while resolving point references', () => {
    const model = new MapGraphDataModel<never, { id: string }, { source: string; target: string; thickness: number }>()
    const link = { source: 'start', target: 'end', thickness: 4 }
    model.data = { points: [{ id: 'start' }, { id: 'end' }], links: [link] }

    expect(model.links).toEqual([{ source: { id: 'start' }, target: { id: 'end' }, thickness: 4 }])
    expect(link).toEqual({ source: 'start', target: 'end', thickness: 4 })
  })
})
