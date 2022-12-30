import './style.css';
import {Map, View} from 'ol';
import TileLayer from 'ol/layer/Tile';
import OSM from 'ol/source/OSM';
import * as proj from 'ol/proj';
import * as olproj4 from 'ol/proj/proj4';
import proj4 from 'proj4'
import {bbox as bboxStrategy} from 'ol/loadingstrategy.js';
import {Vector as VectorLayer} from 'ol/layer.js';
import VectorSource from 'ol/source/Vector.js';
import GeoJSON from 'ol/format/GeoJSON.js';
import {Control, defaults as defaultControls} from 'ol/control.js';
import {Style, Fill} from 'ol/style';


proj4.defs('EPSG:3067', '+proj=utm +zone=35 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs');
olproj4.register(proj4)
//newProj.setExtent([-3670733.46, 4601971.85, 642319.78, 9362767.00]);


class QueryControl extends Control {
  
  constructor(opt_options) {
    const options = opt_options || {};

    const textarea = document.createElement('textarea');
    textarea.id = 'search-criteria'
    textarea.innerHTML = (document.cookie || options.query).replace('query=', '')
    

    textarea.className = 'search-bar ol-unselectable ol-control';
    textarea.onkeydown = function(event) {
      if(event.key === 'Enter'){
        return false;
      } else {
        return true;
      }
    }

    const element = document.createElement('div');
    element.className = 'search-bar';
    element.appendChild(textarea);

    super({
      element: element,
      target: options.target,
    });

    textarea.addEventListener('keydown', this.handleRotateNorth.bind(this), false);
    
  }

  handleRotateNorth(event) {
    if(event.key === 'Enter'){
      this.getMap().updateLayers()
    }  
  }
}

const vectorSource = new VectorSource({
  format: new GeoJSON(),
  url: function (extent) {
    return (
      'http://geo.stat.fi/geoserver/postialue/wfs?' +
      'request=GetFeature&service=WFS&version=2.0.0&typeName=postialue:pno_tilasto_2022&outputFormat=application/json&srsname=EPSG:3067&' +
      'bbox=' +
      extent.join(',') +
      ',EPSG:3067'
    );
  },
  strategy: bboxStrategy,
});

const vectorLayer = new VectorLayer({
  source: vectorSource,
  style: {
    'stroke-width': 0.95,
    'stroke-color': 'blue',
    'fill-color': 'rgba(100,100,100,0.5)',
  },
})

const map = new Map({
  controls: defaultControls().extend([new QueryControl({query: '$ko_al_kork'})]),
  layers: [
    new TileLayer({
      source: new OSM(),
    }),
    vectorLayer
  ],
  target: 'map',
  view: new View({
    projection: proj.get('EPSG:3067'),
    center: [385308.7145491943, 6675872.437975463],
    zoom: 13
  })
})


function perc2color(perc) {
  const c = ((perc - 0) / (100 - 0)) * 255
  return `rgba(${c},0,0,0.7)`;
}

function isVariableChar(c) {
  const n = (c || '').charCodeAt(0);
  return (n > 47 && n < 58) || (n > 64 && n < 91) || (n > 96 && n < 123) || n === 95
}

map.updateLayers = function() {
  const criteria = (document.getElementById('search-criteria').value || '')

  document.cookie = `query=${criteria}; path=/`;

  const features = vectorSource.getFeatures()

  var min = undefined
  var max = undefined

  features.forEach(feature=> {

    var startRecord = false
    var variableName = ''
    var fullQuery = ''
    criteria.split('').forEach(c => {
      if (c === '$') {
        startRecord = true
        variableName = ''
      } else if (startRecord && isVariableChar(c)) {
        variableName = variableName.concat(c)
      } else if (startRecord && !isVariableChar(c)) {
        fullQuery = fullQuery.concat(feature.get(variableName)).concat(c)
        startRecord = false
      } else {
        fullQuery = fullQuery.concat(c)
      }
    })
    
    if (variableName !== '') {
      fullQuery = fullQuery.concat(feature.get(variableName))
    }

    feature.score = eval(fullQuery) || 0
    min = Math.min(feature.score, (min || feature.score))
    max = Math.max(feature.score, (max || feature.score))
  })

    features.forEach(feature => {
      feature.nscore = ((feature.score - min) / (max - min)) * 100
      
      const style = new Style({
        fill: new Fill({
          color: perc2color(feature.nscore)
        })
      })

      feature.setStyle(style)
    })


  console.log('criteria:' + criteria)
}

map.on('loadend', function () {
  document.getElementById('search-criteria').dispatchEvent(new KeyboardEvent('keydown', {'key': 'Enter'}));
});


//https://gis.stackexchange.com/questions/310689/making-wms-getfeatureinfo-request-gives-invalidpoint-response
//https://www.stat.fi/static/media/uploads/tup/paavo/paavo2020_pitkakuvaus_fi.pdf
//https://gis.stackexchange.com/questions/49247/how-to-change-color-of-a-feature-in-openlayers
map.on('singleclick', function (evt) {
  document.getElementById('info').innerHTML = '';
  const features = vectorSource.getFeatures()
  document.getElementById('info').innerHTML = features.map(a=> a.get('kunta')).join(",");
});