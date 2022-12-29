import './style.css';
import {Map, View, Feature} from 'ol';
import TileLayer from 'ol/layer/Tile';
import OSM from 'ol/source/OSM';
import TileWMS from 'ol/source/TileWMS.js';
import * as proj from 'ol/proj';
import * as ol from 'ol';
import * as olproj4 from 'ol/proj/proj4';
import proj4 from 'proj4'

proj4.defs('EPSG:3067', '+proj=utm +zone=35 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs');
olproj4.register(proj4)

var extent = [-3670733.46, 4601971.85, 642319.78, 9362767.00];
var newProj = proj.get('EPSG:3067')
newProj.setExtent(extent);


//https://geo.stat.fi/geoserver/wms?&version=1.3.0&service=wms&request=GetCapabilities
//Request URL: https://geo.stat.fi/geoserver/postialue/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&FORMAT=image%2Fpng&TRANSPARENT=true&LAYERS=pno_tilasto_2022&STYLES=postialue%3Apostialue_medi2022&WIDTH=256&HEIGHT=256&CRS=EPSG%3A3067&BBOX=-548576%2C7864320%2C-24288%2C8388608
const layers = [
  new TileLayer({
    source: new OSM(),
  }),
  new TileLayer({
    //extent: [-13884991, 2870341, -7455066, 6338219],
    source: new TileWMS({
      url: 'https://geo.stat.fi/geoserver/postialue/wms',
      params: {'LAYERS': 'pno_tilasto_2022', 'STYLES': 'postialue:postialue_medi2022'},
      crossOrigin: 'anonymous',
      serverType: 'geoserver',
      // Countries have transparency, so do not fade tiles:
      //transition: 0,
    }),
  }),
];

//EPSG:3857 needed: EPSG:3067
const map = new Map({
  layers: layers,
  target: 'map',
  view: new View({
    //projection: newProj,
    center: [385275.02083417197,6675952.440753387],
    zoom: 9
  })
});

map.on('click', function(evt){
  console.log(JSON.stringify(evt.coordinate));
  console.log(proj.transform(evt.coordinate, 'EPSG:3857', 'EPSG:4326'));
});