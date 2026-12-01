import { describe, expect, it } from 'vitest'

import { GraphDataModel } from '@/data-models/graph'

import { GraphDefaultConfig } from '../config'
import { applyELKLayout } from './layout'

describe('Graph layout', () => {
  it('reads positions from the computed ELK output', async () => {
    const model = new GraphDataModel()
    model.data = {
      nodes: [{ id: 'a' }, { id: 'b' }],
      links: [{ source: 'a', target: 'b' }],
    }

    await applyELKLayout(model, GraphDefaultConfig, 400)
    expect(model.nodes.every(node => Number.isFinite(node.x) && Number.isFinite(node.y))).toBe(true)
    expect([model.nodes[0].x, model.nodes[0].y]).not.toEqual([model.nodes[1].x, model.nodes[1].y])
  })
})
