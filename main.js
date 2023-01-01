import './style.css'
import {Map, View} from 'ol'
import TileLayer from 'ol/layer/Tile'
import OSM from 'ol/source/OSM'
import * as proj from 'ol/proj'
import * as olproj4 from 'ol/proj/proj4'
import proj4 from 'proj4'
import {bbox as bboxStrategy} from 'ol/loadingstrategy.js'
import {Vector as VectorLayer} from 'ol/layer.js'
import VectorSource from 'ol/source/Vector.js'
import GeoJSON from 'ol/format/GeoJSON.js'
import {Control, defaults as defaultControls} from 'ol/control.js'
import {Style, Fill, Stroke} from 'ol/style'

// https://geo.stat.fi/geoserver/wms?&version=1.3.0&service=wms&request=GetCapabilities
// http://geo.stat.fi/geoserver/postialue/wfs?service=WFS&request=GetCapabilities&version=1.0.0

//TODO: put center and zoom level to cookes and restore at start
//TODO: Weighted sum model with Min-max feature scaling
//TODO: popup ? https://openlayers.org/en/latest/examples/popup.html
//https://laji.fi/map geocoder

proj4.defs('EPSG:3067', '+proj=utm +zone=35 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs')
olproj4.register(proj4)
//newProj.setExtent([-3670733.46, 4601971.85, 642319.78, 9362767.00])

// Omistus asuntoja: ($te_omis_as) / $te_taly
// Ylämpä tuloluokka: ($tr_hy_tul) / $tr_kuty
// ($ko_yliop + $ko_yl_kork) / $ko_ika18y
class QueryControl extends Control {
  
  constructor(opt_options) {
    const options = opt_options || {}

    const textarea = document.createElement('textarea')
    textarea.id = 'search-criteria'
    textarea.innerHTML = (document.cookie || options.query).replace('query=', '')
    textarea.className = 'search-bar ol-unselectable ol-control'

    textarea.onkeydown = (event) =>
      event.key === 'Enter' ? false : true

    super({
      element: textarea,
      target: options.target,
    })

    textarea.addEventListener('keydown', this.handleRotateNorth.bind(this), false)
  }

  handleRotateNorth(event) {
    if(event.key === 'Enter'){
      this.getMap().updateLayers()
    }  
  }
}

class HelpDocument extends Control {
  constructor(opt_options) {
    const options = opt_options || {}

    const button = document.createElement('button');
    button.innerHTML = '?';
    button.className = 'help-button ol-unselectable ol-control';

    super({
      element: button,
      target: options.target,
    })

    button.addEventListener('click', this.getHelp.bind(this), false)
  }

  getHelp() {
    const url = "https://www.stat.fi/static/media/uploads/tup/paavo/paavo2022_pitkakuvaus_fi.pdf"
    window.open(url, '_blank').focus();
  }
}

class InfoBar extends Control {

  constructor(opt_options) {
    const options = opt_options || {}
    const textarea = document.createElement('textarea')
    textarea.id = 'info-bar'
    textarea.className = 'info-bar ol-unselectable ol-control'
    textarea.readOnly = true
    textarea.hidden = true

    super({
      element: textarea,
      target: options.target,
    })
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
    )
  },
  strategy: bboxStrategy,
})


const vectorLayer = new VectorLayer({
  source: vectorSource,
  style: {
    'stroke-width': 0.95,
    'stroke-color': 'blue',
    'fill-color': 'rgba(100,100,100,0.5)',
  },
})

const map = new Map({
  controls: defaultControls().extend([new QueryControl({query: '($ko_yliop + $ko_yl_kork) / $ko_ika18y'}), new HelpDocument(), new InfoBar()]),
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

function isVariableChar(c) {
  const n = (c || '').charCodeAt(0)
  return (n > 47 && n < 58) || (n > 64 && n < 91) || (n > 96 && n < 123) || n === 95
}

function safe(value, defaultValue) {
  return (value == undefined || isNaN(value)) ? defaultValue : value
}

function colorScale(perc) {
  var r,g = 0
  if (perc < 0.5) {
      r = 255
      g = 255 * perc
  } else {
      g = 255
      r = 255 * (1 - perc)
  }

  return new Style({
    fill: new Fill({
      color: `rgba(${r},${g},0,0.7)`
    }),
    stroke: new Stroke({
      color: 'rgba(0,0,0,1)',
      width: 1.25,
    })
  })
}

map.updateLayers = function() {
  const criteria = (document.getElementById('search-criteria').value || '')

  document.cookie = `query=${criteria}; path=/`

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
        variableName = ''
      } else {
        fullQuery = fullQuery.concat(c)
      }
    })
    
    if (variableName !== '') {
      fullQuery = fullQuery.concat(feature.get(variableName))
    }

    const score = eval(fullQuery)
    feature.score = Math.max(safe(score, 0), 0)

    min = Math.min(feature.score, safe(min, feature.score))
    max = Math.max(feature.score, safe(max, feature.score))
  })

  features.forEach(feature => {
    feature.nscore = (feature.score - min) / (max - min)
    feature.setStyle(colorScale(feature.nscore))
  })
}

map.on('loadend', function () {
  document.getElementById('search-criteria').dispatchEvent(new KeyboardEvent('keydown', {'key': 'Enter'}))
})

map.on('singleclick', function (evt) {
  const feature = map.forEachFeatureAtPixel(evt.pixel, function (feature) {
    return feature;
  });
  
  const textarea = document.getElementById('info-bar')
  if (feature !== undefined) {
    const properties = Object.entries(feature.getProperties()).map(key => `${key[0]}=${key[1]}`).join('\n')
    textarea.innerHTML = `score: ${feature.score} normilized: ${feature.nscore}\n\n${properties}`
    textarea.hidden = false
    textarea.focus()
  } else {
    textarea.hidden = true
  }
})

document.onkeyup  =  (event) => {
  if (event.key === "i") {
    const textarea = document.getElementById('info-bar')
    textarea.innerHTML = vectorSource.getFeatures()
                          .sort((a,b) => b.nscore - a.nscore)
                          .map(f => `${f.get("postinumeroalue")}, ${f.get("nimi")}, ${f.nscore}`)
                          .join('\n')
    textarea.hidden = false
    textarea.focus()
  }
}
