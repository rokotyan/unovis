import React, { useState } from 'react'
import { VisSingleContainer, VisTopoJSONMap } from '@unovis/react'
import { TopoJSONMap } from '@unovis/ts/components/topojson-map'
import { MapProjection } from '@unovis/ts/components/topojson-map/types'
import type { MapFeature } from '@unovis/ts/components/topojson-map/types'
import { WorldMapTopoJSON, ChinaTopoJSON, FranceTopoJSON, GermanyTopoJSON, IndiaTopoJSON, UKTopoJSON, USATopoJSON } from '@unovis/ts/maps'

export const title = 'Country maps'
export const subTitle = 'Click on country to show its map'

type Country = { id: string }

export const component = (): React.ReactNode => {
  const countries: Country[] = ['CN', 'FR', 'DE', 'IN', 'GB', 'US'].map(id => ({ id }))
  const [selectedCountry, setSelectedCountry] = useState<string | null>(null)

  return (
    <div>
      <code>Selected country: <b>{selectedCountry ?? 'none'}</b></code>
      <div style={{ margin: '20px auto', minHeight: '300px', minWidth: '300px' }}>
        {selectedCountry &&
      <VisSingleContainer data={{}}>
        {selectedCountry === 'US' && <VisTopoJSONMap topojson={USATopoJSON} mapFeatureName='states' projection={MapProjection.AlbersUsa()}/>}
        {selectedCountry === 'GB' && <VisTopoJSONMap topojson={UKTopoJSON} mapFeatureName='regions'/>}
        {selectedCountry === 'IN' && <VisTopoJSONMap topojson={IndiaTopoJSON} mapFeatureName='regions'/>}
        {selectedCountry === 'DE' && <VisTopoJSONMap topojson={GermanyTopoJSON} mapFeatureName='regions'/>}
        {selectedCountry === 'FR' && <VisTopoJSONMap topojson={FranceTopoJSON} mapFeatureName='regions'/>}
        {selectedCountry === 'CN' && <VisTopoJSONMap topojson={ChinaTopoJSON} mapFeatureName='provinces'/>}
      </VisSingleContainer>}
      </div>
      <VisSingleContainer data={{ areas: countries }}>
        <VisTopoJSONMap<Country, unknown, unknown>
          topojson={WorldMapTopoJSON}
          duration={0}
          areaColor={a => a.id === selectedCountry ? '#17a2b8' : '#b1d4e0'}
          areaCursor={'pointer'}
          events={{
            [TopoJSONMap.selectors.feature]: {
              click: (feature: MapFeature<Country | undefined>) => setSelectedCountry(feature.data?.id ?? null),
            },
          }}
        />
      </VisSingleContainer>
    </div>
  )
}
