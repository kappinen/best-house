# best_house

An OpenLayers map of Finnish postal code areas, coloured by a statistical formula you write. It loads Statistics Finland Paavo 2022 data (each area carries fields such as `ko_ika18y`, `te_omis_as`) and scores every polygon live.

## Commands

```
npm install
npm start      # dev server on http://localhost:5173
npm run build  # production build into dist/
npm run serve  # preview the built dist/
```

## Interactions

- Type a formula in the box and press Enter to rescore. The query is saved in a cookie per browser.
- Click a polygon to show its score and all Paavo properties in the info bar.
- Press `i` to list areas ranked by normalized score.
- Press `?` to open the Paavo 2022 variable reference (PDF).
- Search an address in the geocoder to pan there.

## Query syntax

- `$field` references a Paavo variable, e.g. `($ko_yliop + $ko_yl_kork) / $ko_ika18y`.
- Operators: `+ - * / ( )`, numbers, and decimal / exponent forms (`.5`, `5.`, `1e3`).
- A missing or non-numeric field counts as `0`.
- Anything outside the grammar scores `NaN`, which is clamped to `0`.

## Data

Postal code polygons come from `https://geo.stat.fi/geoserver/postialue/wfs` (GeoServer WFS, EPSG:3067). A network connection to `geo.stat.fi` is required; the layer is empty offline. The request is CORS-open (`Access-Control-Allow-Origin: *`).

## Data and licences

- Postcode polygons and statistics: Statistics Finland (Tilastokeskus), Paavo 2022, licence CC BY 4.0.
  Citation: `Postinumeroaluerajat, Tilastokeskus. Aineisto on ladattu Tilastokeskuksen rajapintapalvelusta 2026-12-13 lisenssillä CC BY 4.0.`
- Basemap tiles: © OpenStreetMap contributors, ODbL.
- Application code: GNU GPL-3.0, see `LICENSE`.
