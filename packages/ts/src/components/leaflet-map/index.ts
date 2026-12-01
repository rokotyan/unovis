import { select, Selection } from 'd3-selection'
import { packSiblings } from 'd3-hierarchy'
import type L from 'leaflet'
import Supercluster, { ClusterFeature, PointFeature } from 'supercluster'
import { StyleSpecification } from '@maplibre/maplibre-gl-style-spec'

// Core
import { ComponentCore } from '@/core/component'

// Model
import { MapDataModel } from '@/data-models/map'

// Types
import { ComponentType } from '@/types/component'
import { GenericDataRecord } from '@/types/data'

// Utils
import { clamp, isNil, getString, isString } from '@/utils/data'
import { isDarkThemeEnabled } from '@/utils/style'
import { TopLevelSelection } from '@/utils/d3'
import { constraintMapViewThrottled } from './renderer/mapboxgl-utils'
import {
  projectPoint,
  bBoxMerge,
  calculateClusterIndex,
  getNextZoomLevelOnClusterClick,
  findPointAndClusterByPointId,
  geoJsonPointToScreenPoint,
  getClusterRadius,
  getClustersAndPoints,
  getNodeRelativePosition,
  getPointRadius,
  shouldClusterExpand,
  toGeoJSONPoint,
} from './modules/utils'

// Local Types
import {
  Bounds,
  LeafletMapClusterDatum,
  LeafletMapPoint,
  LeafletMapPointDatum,
  LeafletMapRenderer,
  LeafletMapExpandedCluster,
  MapZoomState,
  PointExpandedClusterProperties,
} from './types'

// Config
import { LeafletMapDefaultConfig, LeafletMapConfigInterface, LeafletMapResolvedConfig } from './config'

// Constants
import { LEAFLET_MAP_CLUSTERING_CONFIG_KEYS } from './constants'

// Styles
import * as s from './style'

// Modules
import { initialMapCenter, initialMapZoom, setupMap, updateTopoJson } from './modules/map'
import type { LeafletMapState } from './modules/map'
import { collideLabels, createNodes, removeNodes, updateNodes } from './modules/node'
import { createNodeSelectionRing, updateNodeSelectionRing } from './modules/selectionRing'
import { createBackgroundNode, updateBackgroundNode } from './modules/clusterBackground'

export class LeafletMap<Datum extends GenericDataRecord> extends ComponentCore<Datum[], LeafletMapConfigInterface<Datum>> {
  static selectors = s
  static cssVariables = s.variables
  protected _defaultConfig = LeafletMapDefaultConfig as LeafletMapResolvedConfig<Datum>
  public config: LeafletMapResolvedConfig<Datum> = this._defaultConfig

  declare g: Selection<HTMLElement, unknown, null, undefined>
  type = ComponentType.HTML
  declare element: HTMLElement
  datamodel: MapDataModel<Datum> = new MapDataModel()
  protected _container: HTMLElement
  protected _containerSelection: Selection<HTMLElement, unknown, null, undefined>
  public _onMapMoveEndInternal?: (leaflet: L.Map) => void // Internal callback needed by Leaflet Flow Map
  private _map?: LeafletMapState

  private _clusterIndex?: Supercluster<Datum>
  private _expandedCluster: LeafletMapExpandedCluster<Datum> | null = null
  private _cancelBackgroundClick = false
  private _hasBeenMoved = false
  private _hasBeenZoomed = false
  private _isMoving = false
  private _isZooming = false
  private _eventInitiatedByComponent = false
  private _triggerBackgroundClick = false
  private _externallySelectedPoint: LeafletMapPoint<Datum> | PointFeature<Datum> | null = null
  private _zoomingToExternallySelectedPoint = false
  private _forceExpandCluster = false
  private _pointGroup?: TopLevelSelection<SVGGElement>
  private _pointSelectionRing?: TopLevelSelection<SVGGElement>
  private _clusterBackground?: TopLevelSelection<SVGGElement>
  private _clusterBackgroundRadius = 0
  private _selectedPoint: LeafletMapPoint<Datum> | null = null
  private _currentZoomLevel: number | null = null
  private _firstRender = true
  private _isDarkThemeActive = false
  private resizeObserver: ResizeObserver | undefined
  private themeObserver?: MutationObserver
  private _renderDataAnimationFrameId: number | null = null
  private _flyToBoundsAnimationFrameId: number | null = null
  readonly _leafletInitializationPromise: Promise<L.Map>

  // eslint-disable-next-line @typescript-eslint/naming-convention
  static DEFAULT_CONTAINER_HEIGHT = 600

  protected events: ComponentCore<unknown>['events'] = {
    [LeafletMap.selectors.point]: {
      mouseup: this._onPointMouseUp.bind(this),
      mousedown: this._onPointMouseDown.bind(this),
      click: this._onPointClick.bind(this),
    },
  }

  constructor (container: HTMLElement, config?: LeafletMapConfigInterface<Datum>, data?: Datum[]) {
    super(ComponentType.HTML)
    this._container = container
    this._containerSelection = select(this._container).attr('role', 'figure')

    this._container.appendChild(this.element)
    this.g
      .attr('class', s.root)
      .attr('aria-hidden', true)

    this.setConfig(config)

    if (!this._container.clientWidth) {
      console.warn('Unovis | Leaflet Map: The width of the container is not set. Setting to 100%.')
      this._containerSelection.style('width', '100%')
    }

    if (!this._container.clientHeight) {
      console.warn(`Unovis | Leaflet Map: The height of the container is not set. Setting to ${LeafletMap.DEFAULT_CONTAINER_HEIGHT}px.`)
      this._containerSelection.style('height', `${LeafletMap.DEFAULT_CONTAINER_HEIGHT}px`)
    }

    // Initialize map asynchronously
    this._leafletInitializationPromise = setupMap(this.element, this.config).then(map => {
      if (this.isDestroyed()) {
        map.leaflet.remove()
        throw new DOMException('Leaflet Map was destroyed during initialization', 'AbortError')
      }
      // Apply the `s.map` class to `tilePane` to allow tooltip interactions
      select(map.leaflet.getPanes().tilePane).classed(s.map, true)
      this._map = map
      map.leaflet.on('drag', this._onMapDragLeaflet.bind(this))
      map.leaflet.on('move', this._onMapMove.bind(this))
      map.leaflet.on('movestart', this._onMapMoveStart.bind(this))
      map.leaflet.on('moveend', this._onMapMoveEnd.bind(this))
      map.leaflet.on('zoom', this._onMapZoom.bind(this))
      map.leaflet.on('zoomstart', this._onMapZoomStart.bind(this))
      map.leaflet.on('zoomend', this._onMapZoomEnd.bind(this))

      // We need to handle background click in a special way to deal
      //   with d3 svg overlay that might have smaller size than the map itself
      //   (see this._onNodeMouseDown() and this this._onNodeMouseDown())
      map.leaflet.on('mousedown', () => {
        if (!this._cancelBackgroundClick) this._triggerBackgroundClick = true
      })

      map.leaflet.on('mouseup', (e) => {
        if (this._triggerBackgroundClick) {
          this._triggerBackgroundClick = false
          const originalEvent = (e as any).originalEvent
          this._onBackgroundClick(originalEvent.target, originalEvent)
        }
      })

      map.svgOverlay
        .attr('class', s.svgOverlay)
        .insert('rect', ':first-child')
        .attr('class', s.backgroundRect)
        .attr('width', '100%')
        .attr('height', '100%')

      const pointGroup = map.svgGroup.append('g').attr('class', s.points)
      this._pointGroup = pointGroup
      this._clusterBackground = pointGroup.append('g')
        .attr('class', s.clusterBackground)
        .call(createBackgroundNode)
      this._pointSelectionRing = pointGroup.append('g')
        .attr('class', s.pointSelectionRing)
        .call(createNodeSelectionRing)

      map.leaflet.setView(initialMapCenter, initialMapZoom)

      if (isDarkThemeEnabled() && this.config.styleDarkTheme) {
        this._isDarkThemeActive = true
        this.setTheme(this.config.styleDarkTheme)
      }

      this.config.onMapInitialized?.()
      return map.leaflet
    })

    this._leafletInitializationPromise.catch(error => {
      if (!this.isDestroyed()) console.error(error)
    })

    // Set data and render the map when it's ready
    this.setData(data ?? [])

    // When the container size changes we have to initiate map resize in order to update its dimensions
    if (globalThis.ResizeObserver) {
      this.resizeObserver = new ResizeObserver(() => {
        this._map?.leaflet?.invalidateSize()
        this.config.tooltip?.hide()
      })
      this.resizeObserver.observe(container)
    }

    // If dark theme is enabled, update map's style when document body's class list changes
    if (this.config.styleDarkTheme) {
      this.themeObserver = new MutationObserver((mutations) => {
        mutations.forEach(change => {
          if (change.attributeName === 'class') {
            const isDarkTheme = isDarkThemeEnabled(change.target as HTMLElement)
            // Before the map is initialized there's no style to switch; the initialization applies the current theme
            if (this._map && this._isDarkThemeActive !== isDarkTheme) {
              const theme = isDarkTheme ? this.config.styleDarkTheme : this.config.style
              if (theme) this.setTheme(theme)
              this._isDarkThemeActive = isDarkTheme
            }
          }
        })
      })
      this.themeObserver.observe(document.body, { attributes: true })
      this.themeObserver.observe(document.documentElement, { attributes: true })
    }
  }

  setConfig (config?: LeafletMapConfigInterface<Datum>): void {
    super.setConfig(config)

    // The cluster index is built in `setData`, so it has to be rebuilt when the options it depends on change
    const prevConfig = this.prevConfig as LeafletMapConfigInterface<Datum>
    const clusteringChanged = prevConfig && LEAFLET_MAP_CLUSTERING_CONFIG_KEYS.some(key => prevConfig[key] !== this.config[key])
    if (clusteringChanged && this.datamodel.data) this.setData(this.datamodel.data)

    if (config?.width) this._containerSelection.style('width', isString(config.width) ? config.width : `${config.width}px`)
    if (config?.height) this._containerSelection.style('height', isString(config.height) ? config.height : `${config.height}px`)

    if (this._map && config?.renderer === LeafletMapRenderer.MapLibre) {
      const layer = this._map.layer as any // Using any because the typings are not full
      const maplibreMap = layer.getMaplibreMap()
      if (maplibreMap.isStyleLoaded()) updateTopoJson(maplibreMap, this.config)
    }

    if (this.config.tooltip) {
      this.config.tooltip.setContainer(this._container)
      this.config.tooltip.setComponents([this])
      this.config.tooltip.update()
    }

    // Apply the `aria-label` attribute
    this._containerSelection.attr('aria-label', this.config.ariaLabel)
  }

  setData (data: Datum[]): void {
    const { config, datamodel } = this

    const dataValid: Datum[] = []
    const geoJSONPoints: PointFeature<Datum>[] = []
    for (const datum of data) {
      const point = toGeoJSONPoint(datum, dataValid.length, config.pointLatitude, config.pointLongitude)
      if (point) {
        dataValid.push(datum)
        geoJSONPoints.push(point)
      } else console.warn('Unovis | Leaflet Map: Invalid point coordinates', datum)
    }

    datamodel.data = dataValid
    this._clusterIndex = calculateClusterIndex(geoJSONPoints, config)

    // If there was an expanded cluster, try to find its successor and expand it too
    const map = this._map
    if (this._expandedCluster && map) {
      // Reset expanded cluster before calling `_getPointData()` to get data with all clusters collapsed
      const expandedCluster = this._expandedCluster
      this._resetExpandedCluster()
      const pointData = this._getPointData()

      const expandedClusterCenterPx = projectPoint(expandedCluster.cluster, map.leaflet)
      const expandedClusterRadiusPx = expandedCluster.cluster.radius
      const cluster = pointData.find((c) => {
        if (!c.isCluster) return false
        const pos = projectPoint(c, map.leaflet)
        const r = c.radius
        const distance = Math.sqrt((expandedClusterCenterPx.x - pos.x) ** 2 + (expandedClusterCenterPx.y - pos.y) ** 2)
        return distance < (expandedClusterRadiusPx + r)
      })

      if (cluster) this._expandCluster(cluster, true)
    }

    // Render
    this._leafletInitializationPromise.then(() => this.render(), () => undefined)
  }

  setTheme (theme: StyleSpecification | string): void {
    if (!this._map) return
    const layer = this._map.layer as any // Using any because the typings are not full
    if (this.config.renderer === LeafletMapRenderer.MapLibre) {
      const maplibreMap = layer.getMaplibreMap()
      maplibreMap.setStyle?.(theme)
      if (maplibreMap.isStyleLoaded()) updateTopoJson(maplibreMap, this.config)
      else maplibreMap.once('style.load', () => updateTopoJson(maplibreMap, this.config))
    } else {
      if (!isString(theme)) {
        console.warn('Unovis | Leaflet Map: Invalid style. Provide a URL string for raster rendering mode.')
        return
      }
      layer.setUrl(theme)
    }
  }

  // We redefine the ComponentCore render function to bind event to newly created elements in this._renderData(),
  // which is being called after almost every map interaction
  render (): void {
    const { config } = this
    if (!this._map) return

    this._renderData()
    if (this._firstRender) {
      if (config.initialBounds) this.fitToBounds(config.initialBounds)
      else if (config.fitViewOnInit) this.fitToPoints(0, config.fitViewPadding)
    } else {
      if (config.fitViewOnUpdate) this.fitToPoints(0, config.fitViewPadding)
      else if (config.fitBoundsOnUpdate) this.fitToBounds(config.fitBoundsOnUpdate)
    }

    this._firstRender = false
  }

  public getLeafletInstancePromise (): Promise<L.Map> {
    return this._leafletInitializationPromise
  }

  public fitToPoints (duration = this.config.flyToDuration, padding = this.config.fitViewPadding): void {
    const { config, datamodel, datamodel: { data } } = this

    if (!this._map) return
    if (!data?.length) return
    const bounds = datamodel.getDataLatLngBounds(config.pointLatitude, config.pointLongitude)
    this._flyToBoundsAnimationFrameId = requestAnimationFrame(() => this._flyToBounds(bounds, duration, padding))
  }

  public fitToBounds (bounds: Bounds, duration = this.config.flyToDuration, padding = this.config.fitViewPadding): void {
    const { northEast, southWest } = bounds
    if (isNil(northEast) || isNil(southWest)) return
    if (isNil(northEast.lat) || isNil(northEast.lng)) return
    if (isNil(southWest.lat) || isNil(southWest.lng)) return
    if (!this._map) return
    this._flyToBoundsAnimationFrameId = requestAnimationFrame(() => this._flyToBounds([
      [northEast.lat, southWest.lng],
      [southWest.lat, northEast.lng],
    ], duration, padding))
  }

  /* Select a point by id and optionally center the map view.
   * This method was designed to be used mainly with the `[LeafletMap.selectors.point]` click events
   * (when the user actually clicks on a point) and the specified point is inside one of the collapsed
   * clusters it won't be selected. You can use the `zoomToPointById` method to achieve that.
   */
  public selectPointById (id: string, centerView = false): void {
    const { config, _map: map } = this
    const pointData = this._getPointData()
    const foundPoint = pointData.find(d => (d.properties as LeafletMapPointDatum<Datum>).id === id)

    if (!foundPoint) {
      console.warn(`Unovis | Leaflet Map: Node with id ${id} can not be found`)
      return
    }

    if ((foundPoint.properties as LeafletMapClusterDatum<Datum>)?.cluster) {
      console.warn('Unovis | Leaflet Map: Cluster can\'t be selected')
      return
    }

    this._selectedPoint = foundPoint

    const isPointInsideExpandedCluster = this._expandedCluster?.points?.find(d => getString(d.properties, config.pointId) === id)
    if (!isPointInsideExpandedCluster) this._resetExpandedCluster()

    if (centerView && map) {
      const coordinates = foundPoint.geometry.coordinates

      const zoomLevel = map.leaflet.getZoom()
      this._eventInitiatedByComponent = true
      map.leaflet.flyTo([coordinates[1], coordinates[0]], zoomLevel, { duration: 0 })
    } else {
      this._renderData()
    }
  }

  /* Get the id of the selected point */
  public getSelectedPointId (): string | number | undefined {
    return this._selectedPoint?.id
  }

  /* Unselect point if it was selected before */
  public unselectPoint (): void {
    this._selectedPoint = null
    this._externallySelectedPoint = null
    this.render()
  }

  /** Get the currently expanded cluster */
  public getExpandedCluster (): { id: string; points: Datum[] } | undefined {
    if (!this._expandedCluster) return
    const id = this._expandedCluster.cluster?.id as string
    const data = this.datamodel.data ?? []
    const points = (this._expandedCluster.cluster.clusterPoints ?? []).map(d => data[(d as LeafletMapPointDatum<Datum>)._index])
    return { id, points }
  }

  /* Zoom to a point by id and optionally select it.
   * If the point is inside a cluster, it'll be automatically expanded to show the enclosed point.
   * You can also force set the zoom level by providing the `customZoomLevel` argument.
   */
  public zoomToPointById (id: string, selectPoint = false, customZoomLevel?: number): void {
    const { config, datamodel } = this
    if (!this._map) return
    if (!datamodel.data?.length) {
      console.warn('Unovis | Leaflet Map: There are no points on the map')
      return
    }
    const dataBoundsAll = datamodel.getDataLatLngBounds(config.pointLatitude, config.pointLongitude)
    const bounds: [number, number, number, number] = [dataBoundsAll[0][1], dataBoundsAll[1][0], dataBoundsAll[1][1], dataBoundsAll[0][0]]
    const pointDataAll = this._getPointData(bounds)

    let foundPoint: LeafletMapPoint<Datum> | PointFeature<Datum> | undefined = pointDataAll
      .find((d: LeafletMapPoint<Datum>) => getString(d.properties as LeafletMapPointDatum<Datum>, config.pointId) === id)

    // If point was found and it's a cluster -> do nothing
    if ((foundPoint?.properties as LeafletMapClusterDatum<Datum>)?.cluster) {
      console.warn('Unovis | Leaflet Map: Cluster can\'t be zoomed in')
      return
    }

    // If point was not found -> search for it in all collapsed clusters
    if (!foundPoint) {
      const { point } = findPointAndClusterByPointId(pointDataAll, id, config.pointId)
      foundPoint = point
    }

    if (foundPoint) {
      // If point was found and it's inside an expanded cluster -> simply select it
      const isPointInsideExpandedCluster = this._expandedCluster?.points?.find(d => getString(d.properties, config.pointId) === id)
      if (isPointInsideExpandedCluster && selectPoint) {
        this._selectedPoint = foundPoint as LeafletMapPoint<Datum>
        this._renderData()
        return
      }

      // Else - trigger zoom
      this._externallySelectedPoint = foundPoint
      this._zoomingToExternallySelectedPoint = true

      this._forceExpandCluster = !isNil(customZoomLevel)
      if (selectPoint) this._selectedPoint = foundPoint as LeafletMapPoint<Datum>

      const zoomLevel = isNil(customZoomLevel) ? this._map.leaflet.getZoom() : customZoomLevel
      const [longitude, latitude] = foundPoint.geometry.coordinates
      this._eventInitiatedByComponent = true
      this._map.leaflet.flyTo([latitude, longitude], zoomLevel, { duration: 0 })
    } else {
      console.warn(`Unovis | Leaflet Map: Node with id ${id} can not be found`)
    }
  }

  public getNodeRelativePosition (node: LeafletMapPoint<Datum>): { x: number; y: number } {
    if (!this._map) throw new Error('Unovis | Leaflet Map: The map is unavailable')
    return getNodeRelativePosition(node, this._map.leaflet)
  }

  public hasBeenZoomed (): boolean {
    return this._hasBeenZoomed
  }

  public hasBeenMoved (): boolean {
    return this._hasBeenMoved
  }

  public isZooming (): boolean {
    return this._isZooming
  }

  public isMoving (): boolean {
    return this._isMoving
  }


  private _flyToBounds (bounds: [[number, number], [number, number]], durationMs: number, paddingPx?: [number, number]): void {
    if (!this._map) return
    this._eventInitiatedByComponent = true
    const duration = durationMs / 1000
    const padding: [number, number] | undefined = paddingPx ? [
      paddingPx[0] < this._container.clientWidth / 2 ? paddingPx[0] : this._container.clientWidth / 2,
      paddingPx[1] < this._container.clientHeight / 2 ? paddingPx[1] : this._container.clientHeight / 2,
    ] : undefined
    if (duration) {
      this._map.leaflet.flyToBounds(bounds, { duration, padding })
    } else {
      this._map.leaflet.fitBounds(bounds, { padding })
    }
  }

  private _renderData (mapMoveZoomUpdateOnly = false): void {
    const { config, _map: map, _pointGroup: pointGroup, _clusterBackground: clusterBackground, _pointSelectionRing: pointSelectionRing } = this
    if (!map || !pointGroup || !clusterBackground || !pointSelectionRing) return

    const pointData = this._getPointData()
    const contentBBox = pointData.length ? bBoxMerge(pointData.map(d => d.bbox)) : { x: 0, y: 0, width: 0, height: 0 }

    // Set SVG size to match Leaflet transform
    const svgExtraPadding = 40 + this._clusterBackgroundRadius // We need it to fit point labels and expanded cluster background circle
    const dx = contentBBox.x - svgExtraPadding
    const dy = contentBBox.y - svgExtraPadding
    map.svgOverlay
      .attr('width', contentBBox.width + 2 * svgExtraPadding)
      .attr('height', contentBBox.height + 2 * svgExtraPadding)
      .style('left', `${dx}px`)
      .style('top', `${dy}px`)

    map.svgGroup
      .attr('transform', `translate(${-dx},${-dy})`)

    // Render content
    const points = pointGroup.selectAll<SVGGElement, LeafletMapPoint<Datum>>(`.${s.point}:not(.exit)`)
      .data(pointData, (d: LeafletMapPoint<Datum>, i) => `${d.id || d.geometry.coordinates.join('')}`)

    points.exit<LeafletMapPoint<Datum>>().classed('exit', true).call(removeNodes)
    const pointsEnter = points.enter().append('g').attr('class', s.point)
      .call(createNodes)

    const pointsMerged = points.merge(pointsEnter)
    pointsEnter.call(updateNodes, config, map.leaflet, false)
    points.call(updateNodes, config, map.leaflet, mapMoveZoomUpdateOnly)
    pointsMerged.call(collideLabels, map.leaflet)

    clusterBackground.call(updateBackgroundNode, this._expandedCluster, config, map.leaflet, this._clusterBackgroundRadius)
    if (this._expandedCluster && config.clusterBackground) {
      pointData.forEach((d, i) => { d._zIndex = (d.properties as LeafletMapPointDatum<Datum>)?.expandedClusterPoint ? 2 : 0 })
      pointGroup
        .selectAll<SVGGElement, LeafletMapPoint<Datum>>(`.${s.point}, .${s.clusterBackground}, .${s.pointSelectionRing}`)
        .sort((a: LeafletMapPoint<Datum>, b: LeafletMapPoint<Datum>) => a._zIndex - b._zIndex)
    }

    // Show selection border and hide it when the node
    // is out of visible box
    if (config.selectedPointId) {
      const foundPoint = pointData.find(d => getString(d.properties as LeafletMapPointDatum<Datum>, config.pointId) === config.selectedPointId)
      const { cluster } = findPointAndClusterByPointId(pointData, config.selectedPointId, config.pointId)
      if (foundPoint) this._selectedPoint = foundPoint
      else this._selectedPoint = cluster ?? null
    }
    pointSelectionRing.call(updateNodeSelectionRing, this._selectedPoint, pointData, config, map.leaflet)

    // Set up events and attributes for the rendered points
    this._setUpComponentEventsThrottled()
    this._setCustomAttributesThrottled()

    // Tooltip
    config.tooltip?.update()
  }

  private _zoomToExternallySelectedPoint (): void {
    const { config } = this
    if (!this._externallySelectedPoint || !this._map) return

    const externallySelectedPointDatum = this._externallySelectedPoint.properties as LeafletMapPointDatum<Datum>
    const externallySelectedPointId = getString(externallySelectedPointDatum, config.pointId)
    if (isNil(externallySelectedPointId)) return
    const pointData = this._getPointData()
    const foundPoint = pointData.find(
      d => getString(d.properties as Datum, config.pointId) === externallySelectedPointId
    )

    if (foundPoint) {
      this._zoomingToExternallySelectedPoint = false
      this._currentZoomLevel = null
    } else {
      const { cluster } = findPointAndClusterByPointId(pointData, externallySelectedPointId, config.pointId)
      if (!cluster) return

      const zoomLevel = this._map.leaflet.getZoom()
      // Expand cluster or fly further
      if (this._forceExpandCluster || shouldClusterExpand(cluster, zoomLevel, 8, 13)) {
        this._expandCluster(cluster)
      } else {
        const newZoomLevel = getNextZoomLevelOnClusterClick(zoomLevel)
        const [longitude, latitude] = this._externallySelectedPoint.geometry.coordinates
        if (this._currentZoomLevel !== newZoomLevel) {
          this._currentZoomLevel = newZoomLevel
          this._eventInitiatedByComponent = true
          this._map.leaflet.flyTo([latitude, longitude], newZoomLevel, { duration: 0 })
        }
      }
    }
  }

  private _expandCluster (clusterPoint: LeafletMapPoint<Datum>, preventRender?: boolean): void {
    const { config, config: { clusterBackground } } = this
    const padding = 1

    config.tooltip?.hide()

    this._forceExpandCluster = false
    const map = this._map
    if (clusterPoint.clusterIndex && map) {
      const points: PointFeature<PointExpandedClusterProperties<Datum>>[] =
        clusterPoint.clusterIndex.getLeaves((clusterPoint.properties as LeafletMapClusterDatum<Datum>).cluster_id as number, Infinity)
      const packPoints = points.map<{ x: number; y: number; r: number }>(p => ({
        x: 0,
        y: 0,
        r: getPointRadius(p, config.pointRadius, map.leaflet.getZoom()) + padding,
      }))
      packSiblings(packPoints)

      points.forEach((p, i) => {
        p.properties.expandedClusterPoint = clusterPoint
        p.properties.r = packPoints[i].r
        p.properties.dx = packPoints[i].x
        p.properties.dy = packPoints[i].y
      })

      this._resetExpandedCluster()
      this._expandedCluster = {
        cluster: clusterPoint,
        points,
      }

      if (clusterBackground) this._clusterBackgroundRadius = getClusterRadius(this._expandedCluster)

      if (!preventRender) this._renderData()
    }

    this._zoomingToExternallySelectedPoint = false
  }

  private _resetExpandedCluster (): void {
    this._expandedCluster?.points?.forEach(d => { delete d.properties.expandedClusterPoint })
    this._expandedCluster = null
  }

  private _getPointData (customBounds?: [number, number, number, number]): LeafletMapPoint<Datum>[] {
    const { config, datamodel: { data } } = this

    const { _map: map, _expandedCluster: expandedCluster } = this
    if (!data || !this._clusterIndex || !map) return []

    let geoJSONPoints: (ClusterFeature<LeafletMapClusterDatum<Datum>> | PointFeature<PointExpandedClusterProperties<Datum>>)[] =
      getClustersAndPoints<Datum>(this._clusterIndex, map.leaflet, customBounds)

    if (expandedCluster) {
      // Remove expanded cluster from the data
      geoJSONPoints = geoJSONPoints.filter(c => (c as ClusterFeature<LeafletMapClusterDatum<Datum>>).properties.cluster_id !== (expandedCluster.cluster.properties as LeafletMapClusterDatum<Datum>).cluster_id)
      // Add points from the expanded cluster
      geoJSONPoints = geoJSONPoints.concat(expandedCluster.points)
    }

    const pointData = geoJSONPoints
      // Todo: Remove explicitly set ClusterFeature<LeafletMapPointDatum<Datum>> type
      .map((d, i: number) => {
        return geoJsonPointToScreenPoint(d as ClusterFeature<LeafletMapPointDatum<Datum>>, i, map.leaflet, config)
      })
      // .sort((a, b) => getPointDisplayOrder(a, config.pointStatus, config.colorMap) - getPointDisplayOrder(b, config.pointStatus, config.colorMap))

    return pointData
  }

  private _getMapZoomState (map: LeafletMapState): MapZoomState {
    const leafletBounds = map.leaflet.getBounds()
    const southWest = leafletBounds.getSouthWest()
    const northEast = leafletBounds.getNorthEast()

    return {
      mapCenter: map.leaflet.getCenter(),
      zoomLevel: map.leaflet.getZoom(),
      bounds: { southWest, northEast },
      userDriven: !this._eventInitiatedByComponent,
    }
  }

  private _onMapDragLeaflet (): void {
    this._cancelBackgroundClick = true
  }

  private _onMapMove (): void {
    const { config } = this
    if (!this._map) return
    this._hasBeenMoved = true
    this._renderDataAnimationFrameId = requestAnimationFrame(() => {
      this._renderData(true)
    })
    config.onMapMoveZoom?.(this._getMapZoomState(this._map))
  }

  private _onMapMoveStart (): void {
    const { config } = this
    if (!this._map) return
    this._isMoving = true
    config.onMapMoveStart?.(this._getMapZoomState(this._map))
  }

  private _onMapMoveEnd (event: L.LeafletEvent): void {
    const { config, _map: map } = this
    if (!map) return
    this._onMapMoveEndInternal?.(map.leaflet)
    config.onMapMoveEnd?.(this._getMapZoomState(map))
    if (this.isDestroyed()) return

    constraintMapViewThrottled(map.leaflet)
    map.layer.getEvents?.()?.zoomend?.call(map.layer, event)

    if (this._externallySelectedPoint || this._zoomingToExternallySelectedPoint) {
      this._zoomToExternallySelectedPoint()
    }

    this._isMoving = false
    this._eventInitiatedByComponent = false
  }

  private _onMapZoomStart (): void {
    const { config } = this
    if (!this._map) return
    this._isZooming = true
    config.onMapZoomStart?.(this._getMapZoomState(this._map))
  }

  private _onMapZoomEnd (): void {
    const { config } = this
    if (!this._map) return
    config.onMapZoomEnd?.(this._getMapZoomState(this._map))
    this._isZooming = false
    if (!this._isMoving) this._eventInitiatedByComponent = false
  }

  private _onMapZoom (): void {
    const { config } = this
    if (!this._map) return
    this._hasBeenZoomed = true

    if (!this._externallySelectedPoint) this._resetExpandedCluster()
    else if (!this._zoomingToExternallySelectedPoint) {
      this._externallySelectedPoint = null
    }

    config.tooltip?.hide()
    config.onMapMoveZoom?.(this._getMapZoomState(this._map))
  }

  private _onBackgroundClick (el: HTMLElement, event: MouseEvent): void {
    const { config } = this
    if (!this._map) return

    if (this._cancelBackgroundClick) {
      this._cancelBackgroundClick = false
      return
    }

    this._externallySelectedPoint = null
    this._resetExpandedCluster()
    this._renderData()
    config.onMapClick?.(this._getMapZoomState(this._map))
  }

  private _onPointClick (d: LeafletMapPoint<Datum>, event: MouseEvent): void {
    const { config: { flyToDuration, clusterExpandOnClick } } = this
    if (!this._map) return
    this._externallySelectedPoint = null
    event.stopPropagation()

    if ((d.properties as LeafletMapClusterDatum<Datum>).cluster) {
      const zoomLevel = this._map.leaflet.getZoom()
      const coordinates = { lng: d.geometry.coordinates[0], lat: d.geometry.coordinates[1] }

      if (clusterExpandOnClick && shouldClusterExpand(d, zoomLevel)) this._expandCluster(d)
      else {
        const newZoomLevel = getNextZoomLevelOnClusterClick(zoomLevel)
        this._eventInitiatedByComponent = true
        this._map.leaflet.flyTo(coordinates, newZoomLevel, { duration: flyToDuration / 1000 })
      }
    }
  }

  private _onPointMouseDown (d: LeafletMapPoint<Datum>, event: MouseEvent): void {
    this._cancelBackgroundClick = true
  }

  private _onPointMouseUp (d: LeafletMapPoint<Datum>, event: MouseEvent): void {
    this._cancelBackgroundClick = false
  }

  public zoomIn (increment = 1): void {
    if (!this._map?.leaflet) return
    this.setZoom(this._map.leaflet.getZoom() + increment)
  }

  public zoomOut (increment = 1): void {
    if (!this._map?.leaflet) return
    this.setZoom(this._map.leaflet.getZoom() - increment)
  }

  public setZoom (zoomLevel: number): void {
    const leaflet = this._map?.leaflet
    if (!leaflet) return

    this._eventInitiatedByComponent = true
    leaflet.flyTo(
      leaflet.getCenter(),
      clamp(zoomLevel, leaflet.getMinZoom(), leaflet.getMaxZoom()),
      { duration: this.config.zoomDuration / 1000 }
    )
  }

  public fitView (): void {
    this.fitToPoints()
  }

  protected _onDestroy (): void {
    constraintMapViewThrottled.cancel()
    if (this._renderDataAnimationFrameId !== null) cancelAnimationFrame(this._renderDataAnimationFrameId)
    if (this._flyToBoundsAnimationFrameId !== null) cancelAnimationFrame(this._flyToBoundsAnimationFrameId)
    const map = this._map?.leaflet
    this._map = undefined

    map?.stop()
    map?.remove()
    this.resizeObserver?.disconnect()
    this.themeObserver?.disconnect()
  }
}
