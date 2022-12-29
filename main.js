import './style.css';
import {Map, View} from 'ol';
import TileLayer from 'ol/layer/Tile';
import OSM from 'ol/source/OSM';
import TileWMS from 'ol/source/TileWMS.js';
import * as proj from 'ol/proj';
import * as olproj4 from 'ol/proj/proj4';
import proj4 from 'proj4'

proj4.defs('EPSG:3067', '+proj=utm +zone=35 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs');
olproj4.register(proj4)
//newProj.setExtent([-3670733.46, 4601971.85, 642319.78, 9362767.00]);

//https://github.com/oskariorg/oskari-frontend/blob/d2107eddf525dced89c4f8ccd6cd83447e0521ea/bundles/mapping/mapmodule/plugin/getinfo/GetInfoPlugin.js
const wmsSource = new TileWMS({
  url: 'https://geo.stat.fi/geoserver/postialue/wms',
  params: {'LAYERS': 'pno_tilasto_2022', 'STYLES': 'postialue:postialue_medi2022', 'TILED': true},
  crossOrigin: 'anonymous',
  serverType: 'geoserver',
})

//https://geo.stat.fi/geoserver/wms?&version=1.3.0&service=wms&request=GetCapabilities
//Request URL: https://geo.stat.fi/geoserver/postialue/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&FORMAT=image%2Fpng&TRANSPARENT=true&LAYERS=pno_tilasto_2022&STYLES=postialue%3Apostialue_medi2022&WIDTH=256&HEIGHT=256&CRS=EPSG%3A3067&BBOX=-548576%2C7864320%2C-24288%2C8388608
const layers = [
  new TileLayer({
    source: new OSM(),
  }),
  new TileLayer({
    opacity: 0.5,
    source: wmsSource,
  }),
];

const viewStats = new View({
  projection: proj.get('EPSG:3067'),
  center: [385308.7145491943, 6675872.437975463],
  zoom: 13
});

const map = new Map({
  layers: layers,
  target: 'map',
  view: viewStats
});


//map.on('click', function(evt){
//  console.log(JSON.stringify(evt.coordinate));
//  console.log(proj.transform(evt.coordinate, 'EPSG:3857', 'EPSG:4326'));
//});

//https://gis.stackexchange.com/questions/310689/making-wms-getfeatureinfo-request-gives-invalidpoint-response
//https://www.stat.fi/static/media/uploads/tup/paavo/paavo2020_pitkakuvaus_fi.pdf
//postialue:pno_tilasto_2022
map.on('singleclick', function (evt) {
  document.getElementById('info').innerHTML = '';
  const viewResolution = /** @type {number} */ (viewStats.getResolution());
  const url = wmsSource.getFeatureInfoUrl(
    evt.coordinate,
    viewResolution,
    'EPSG:3067',
    {'STYLES': 'postialue:postialue_medi2022'}
  );

  if (url) {
    fetch(url)
      .then((response) => response.text())
      .then((html) => {

        console.log(html);
        document.getElementById('info').innerHTML = html;
      });
  }
});

