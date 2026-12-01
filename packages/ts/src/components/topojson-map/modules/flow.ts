import { GeoProjection } from 'd3-geo'

// Utils
import { getNumber, getString, isObject } from '@/utils/data'
import { getColor } from '@/utils/color'
import { MapGraphDataModel } from '@/data-models/map-graph'
import type { NumericAccessor } from '@/types/accessor'
// Local types & config
import { FlowParticle, FlowSourcePoint, FlowUpdateContext } from '../types'
import { TopoJSONMapResolvedConfig } from '../config'
import { arc, getLonLat } from '../utils'

import * as s from '../style'

export interface FlowInitContext<AreaDatum, PointDatum, LinkDatum> {
  config: TopoJSONMapResolvedConfig<AreaDatum, PointDatum, LinkDatum>;
  datamodel: MapGraphDataModel<AreaDatum, PointDatum, LinkDatum>;
  _projection: GeoProjection;
  _flowParticles: FlowParticle[];
  _sourcePoints: FlowSourcePoint<LinkDatum>[];
}

function getFlowEndpoint<AreaDatum, PointDatum, LinkDatum> (
  link: LinkDatum,
  latitude: NumericAccessor<LinkDatum>,
  longitude: NumericAccessor<LinkDatum>,
  getPoint: (link: LinkDatum) => PointDatum | string | number,
  config: TopoJSONMapResolvedConfig<AreaDatum, PointDatum, LinkDatum>
): [number, number] | undefined {
  if (latitude != null && longitude != null) return getLonLat(link, longitude, latitude)
  const point = getPoint(link)
  if (isObject(point)) return getLonLat(point as PointDatum, config.longitude, config.latitude)
}

export function initFlowFeatures<AreaDatum, PointDatum, LinkDatum> (ctx: FlowInitContext<AreaDatum, PointDatum, LinkDatum>): void {
  const { config, datamodel } = ctx
  // Use raw links data instead of processed links to avoid point lookup issues for flows
  const rawLinks = datamodel.data?.links || []

  // Clear existing flow data
  ctx._flowParticles = []
  ctx._sourcePoints = []

  if (!rawLinks || rawLinks.length === 0) return

  // Create source points and flow particles for each link
  rawLinks.forEach((link, i) => {
    const source = getFlowEndpoint(link, config.sourceLatitude, config.sourceLongitude, config.linkSource, config)
    if (!source) return

    // Project the source marker even when there is no valid target.
    const sourceProj = ctx._projection(source)
    if (!sourceProj?.every(Number.isFinite)) return
    ctx._sourcePoints.push({
      x: sourceProj[0],
      y: sourceProj[1],
      radius: getNumber(link, config.sourcePointRadius) ?? 0,
      color: getColor(link, config.sourcePointColor, i),
      flowData: link,
    })
    const target = getFlowEndpoint(link, config.targetLatitude, config.targetLongitude, config.linkTarget, config)
    const targetProj = target && ctx._projection(target)
    if (!target || !targetProj?.every(Number.isFinite)) return

    // Generate SVG arc path string using the same arc() function
    const arcPath = arc(sourceProj, targetProj)
    // Create a temporary SVG path element for sampling
    const tempPath = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    tempPath.setAttribute('d', arcPath)
    const pathLength = tempPath.getTotalLength()

    const dist = Math.sqrt((target[1] - source[1]) ** 2 + (target[0] - source[0]) ** 2)
    const density = getNumber(link, config.flowParticleDensity)
    if (!Number.isFinite(density) && density !== null) return
    const numParticles = Math.max(1, Math.round(dist * (density ?? 0)))
    const velocity = getNumber(link, config.flowParticleSpeed)
    const radius = getNumber(link, config.flowParticleRadius)
    const color = getColor(link, config.flowParticleColor, i)

    for (let j = 0; j < numParticles; j += 1) {
      const progress = j / numParticles
      const pt = tempPath.getPointAtLength(progress * pathLength)
      const particle: FlowParticle = {
        x: pt.x,
        y: pt.y,
        velocity: velocity ?? 0,
        radius: radius ?? undefined,
        color: color ?? undefined,
        progress,
        arcPath,
        pathLength,
        id: `${getString(link, config.linkId, i) || i}-${j}`,
        flowData: undefined,
      }
      ctx._flowParticles.push(particle)
    }
  })
}

export function updateFlowParticles (ctx: FlowUpdateContext): void {
  if (ctx._flowParticles.length === 0) return

  const zoomLevel = ctx._currentZoomLevel || 1

  ctx._flowParticles.forEach(particle => {
    // Move particle along the arc path using progress
    particle.progress += particle.velocity * 0.01
    if (particle.progress > 1) particle.progress = 0

    // Use the stored SVG path and pathLength
    if (particle.arcPath && typeof particle.pathLength === 'number') {
      const tempPath = document.createElementNS('http://www.w3.org/2000/svg', 'path')
      tempPath.setAttribute('d', particle.arcPath)
      const pt = tempPath.getPointAtLength(particle.progress * particle.pathLength)
      particle.x = pt.x
      particle.y = pt.y
    }
  })

  // Update DOM elements directly without data rebinding (for performance)
  ctx._flowParticlesGroup
    .selectAll<SVGCircleElement, unknown>(`.${s.flowParticle}`)
    .attr('cx', (d, i) => ctx._flowParticles[i]?.x || 0)
    .attr('cy', (d, i) => ctx._flowParticles[i]?.y || 0)
    .attr('r', (d, i) => (ctx._flowParticles[i]?.radius || 1) / zoomLevel)
}

