import { describe, expect, it } from 'vitest'

import { Sankey } from './index'

describe('Sankey strict configuration', () => {
  it('preserves the three link ordering modes', () => {
    const sankey = new Sankey()
    expect(sankey.config.linkSort).toBeTypeOf('function')

    sankey.setConfig({ linkSort: undefined })
    expect(sankey.config.linkSort).toBeUndefined()

    sankey.setConfig({ linkSort: null })
    expect(sankey.config.linkSort).toBeNull()

    sankey.setConfig()
    expect(sankey.config.linkSort).toBeTypeOf('function')
  })

  it('keeps pan finite when zooming a single axis', () => {
    const sankey = new Sankey({ duration: 0 })
    sankey.setZoomScale(2)
    expect(sankey.getZoomScale()).toEqual([2, 1])
    expect(sankey.getPan().every(Number.isFinite)).toBe(true)
  })
})
