import { describe, expect, it } from 'vitest'
import { conciseNominatimName } from '../nominatimName'

// Address objects as Nominatim returns them (addressdetails=1), trimmed.
describe('conciseNominatimName', () => {
  it('keeps the US state between county and country', () => {
    expect(
      conciseNominatimName('Rockford, Rockford Township, Winnebago County, Illinois, United States', {
        city: 'Rockford',
        municipality: 'Rockford Township',
        county: 'Winnebago County',
        state: 'Illinois',
        country: 'United States',
        country_code: 'us'
      })
    ).toBe('Rockford, Winnebago County, Illinois, United States')
    expect(
      conciseNominatimName('Algonquin, McHenry County, Illinois, 60102, United States', {
        town: 'Algonquin',
        county: 'McHenry County',
        state: 'Illinois',
        country: 'United States',
        country_code: 'us'
      })
    ).toBe('Algonquin, McHenry County, Illinois, United States')
  })

  it('keeps the state elsewhere too (province, Bundesland, voivodeship)', () => {
    expect(
      conciseNominatimName('Grenoble, Isère, Auvergne-Rhône-Alpes, Metropolitan France, France', {
        city: 'Grenoble',
        county: 'Isère',
        state: 'Auvergne-Rhône-Alpes',
        region: 'Metropolitan France',
        country: 'France',
        country_code: 'fr'
      })
    ).toBe('Grenoble, Isère, Auvergne-Rhône-Alpes, France')
    expect(
      conciseNominatimName('Toronto, Ontario, Canada', {
        city: 'Toronto',
        state: 'Ontario',
        country: 'Canada',
        country_code: 'ca'
      })
    ).toBe('Toronto, Ontario, Canada')
  })

  it('drops the Hungarian statistical region when the county is known', () => {
    expect(
      conciseNominatimName('Szilvásvárad, Bélapátfalvai járás, Heves, Great Plain and North, 3348, Hungary', {
        village: 'Szilvásvárad',
        municipality: 'Bélapátfalvai járás',
        county: 'Heves',
        state: 'Great Plain and North',
        country: 'Hungary',
        country_code: 'hu'
      })
    ).toBe('Szilvásvárad, Heves, Hungary')
  })

  it('still falls back to the state in Hungary when there is no county', () => {
    expect(
      conciseNominatimName('Budapest, Central Hungary, Hungary', {
        city: 'Budapest',
        state: 'Central Hungary',
        country: 'Hungary',
        country_code: 'hu'
      })
    ).toBe('Budapest, Central Hungary, Hungary')
  })

  it('keeps the feature itself and removes repeated levels', () => {
    expect(
      conciseNominatimName('Póstelek, Békéscsaba, Békéscsabai járás, Békés, Great Plain and North, 5600, Hungary', {
        hamlet: 'Póstelek',
        city: 'Békéscsaba',
        municipality: 'Békéscsabai járás',
        county: 'Békés',
        state: 'Great Plain and North',
        country: 'Hungary',
        country_code: 'hu'
      })
    ).toBe('Póstelek, Békéscsaba, Békés, Hungary')
    expect(
      conciseNominatimName('Munich, Bavaria, Germany', {
        city: 'Munich',
        state: 'Bavaria',
        country: 'Germany',
        country_code: 'de'
      })
    ).toBe('Munich, Bavaria, Germany')
  })

  it('returns the raw name when there are no address details', () => {
    expect(conciseNominatimName('Somewhere, Nowhere')).toBe('Somewhere, Nowhere')
    expect(conciseNominatimName('Somewhere, Nowhere', null)).toBe('Somewhere, Nowhere')
  })
})
