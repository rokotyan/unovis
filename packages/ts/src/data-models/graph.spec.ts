import { describe, expect, it, vi } from 'vitest'

import { GraphDataModel } from './graph'

describe('GraphDataModel', () => {
  it('excludes unresolved and self links from both rendering and node adjacency', () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    try {
      const model = new GraphDataModel()
      model.data = {
        nodes: [{ id: 'a' }, { id: 'b' }, { id: 0 }],
        links: [
          { id: 'missing', source: '0', target: 'missing' },
          { id: 'self', source: '0', target: '0' },
          { id: 'valid', source: 'a', target: 'b' },
        ],
      }

      expect(model.links.map(d => d.id)).toEqual(['valid'])
      expect(model.links[0]._indexGlobal).toBe(2)
      expect(model.getNodeById('a')?.links).toEqual(model.links)
      expect(model.getNodeById('b')?.links).toEqual(model.links)
      expect(model.nonConnectedNodes.map(d => d.id)).toEqual([0])
      expect(model.getNodeById(0)?.links).toEqual([])
      expect(warning).toHaveBeenCalledTimes(2)
    } finally {
      warning.mockRestore()
    }
  })
})
