import './style.css'
import 'ol-geocoder/dist/ol-geocoder.css'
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
import Overlay from 'ol/Overlay.js';
import Geocoder from 'ol-geocoder/dist/ol-geocoder'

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

// The one default query. Used by the QueryControl and by the reset button.
const DEFAULT_QUERY = '($ko_yliop + $ko_yl_kork) / $ko_ika18y'

// The one default colour range. Used by RangeControl init and by the reset button.
const DEFAULT_RANGE = Object.freeze({ worst: 0, best: 1 })

// One − / + step of the colour range handles.
const RANGE_STEP = 0.05

function readQueryCookie() {
  const match = document.cookie.match(/(?:^|;\s*)query=([^;]*)/)
  if (!match) return undefined
  try {
    return decodeURIComponent(match[1])
  } catch {
    return undefined
  }
}

function writeQueryCookie(value) {
  document.cookie = `query=${encodeURIComponent(value)}; path=/; max-age=31536000`
}

// The colour-range popover: closed on load, opened by #range-toggle, closed by
// Escape or a second toggle click. State lives in the class `open` and in
// `aria-expanded`: ol re-renders the control elements (wiping the `hidden`
// attribute), so the class plus a display rule is what keeps them in sync.
const FRESH_DOCUMENT = document.readyState === 'loading'
let panelOpen = !FRESH_DOCUMENT

function setRangeOpen(open) {
  panelOpen = open
  const panel = document.getElementById('range-panel')
  const toggle = document.getElementById('range-toggle')
  if (!panel || !toggle) return
  panel.classList.toggle('open', open)
  toggle.setAttribute('aria-expanded', String(open))
}

// One row holds the query textarea and the reset button as siblings: the row
// is a full-width strip (.query-row), the textarea is absolutely centred at
// 33% of the viewport and the button sits at the far right. Position CSS only.
class QueryControl extends Control {

  constructor(opt_options) {
    const options = opt_options || {}

    const row = document.createElement('div')
    row.className = 'query-row ol-unselectable ol-control'

    const textarea = document.createElement('textarea')
    textarea.id = 'search-criteria'
    textarea.value = readQueryCookie() ?? options.query
    textarea.className = 'search-bar'
    textarea.setAttribute('aria-label', 'query formula')

    const rangeToggle = document.createElement('button')
    rangeToggle.type = 'button'
    rangeToggle.id = 'range-toggle'
    rangeToggle.textContent = 'range'
    rangeToggle.className = 'range-toggle toolbar-button'
    rangeToggle.setAttribute('aria-controls', 'range-panel')
    rangeToggle.setAttribute('aria-expanded', 'false')

    const button = document.createElement('button')
    button.type = 'button'
    button.id = 'reset-query'
    button.textContent = 'reset'
    button.className = 'reset-button toolbar-button'

    row.append(textarea, rangeToggle, button)

    super({
      element: row,
      target: options.target,
    })

    // The button owns its state; the panel is updated by id, once it exists.
    rangeToggle.addEventListener('click', () => setRangeOpen(!panelOpen))

    textarea.addEventListener('keydown', this.handleRotateNorth.bind(this), false)

    button.addEventListener('click', () => {
      const textarea = document.getElementById('search-criteria')
      const map = this.getMap()
      if (textarea && map) {
        textarea.value = DEFAULT_QUERY
        // updateLayers reads the textarea, writes the query cookie and recolours.
        map.updateLayers()
      }
      reset()
      // updateLayers only recolours when the range elements exist; this
      // second pass makes the range+formula result explicit.
      applyRange()
    })
  }

  handleRotateNorth(event) {
    if(event.key === 'Enter'){
      event.preventDefault()
      const map = this.getMap()
      if (map) map.updateLayers()
    }  
  }
}

// Puts both sliders and both number boxes back on DEFAULT_RANGE.
function reset() {
  for (const [sliderId, numId, value] of [
    ['range-worst', 'range-worst-value', DEFAULT_RANGE.worst],
    ['range-best', 'range-best-value', DEFAULT_RANGE.best],
  ]) {
    const slider = document.getElementById(sliderId)
    const num = document.getElementById(numId)
    if (slider) slider.value = String(value)
    if (num) num.value = String(value)
  }
}

// Two stacked zoom buttons pinned bottom-right, above the attribution strip.
// The click reads the view from the map that owns this control.
class ZoomButtons extends Control {
  constructor(opt_options) {
    const options = opt_options || {}

    const panel = document.createElement('div')
    panel.className = 'zoom-buttons ol-unselectable ol-control'
    panel.setAttribute('role', 'group')
    panel.setAttribute('aria-label', 'zoom')

    const make = (delta, label, text) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.id = label === 'zoom in' ? 'zoom-in' : 'zoom-out'
      button.textContent = text
      button.className = 'zoom-button'
      button.setAttribute('aria-label', label)
      // View owns the zoom; ignore while an animation is running so a
      // double click cannot queue two steps.
      button.addEventListener('click', () => {
        const view = this.getMap()?.getView()
        if (!view || view.getAnimating()) return
        const current = view.getZoom() ?? 0
        const next = Math.min(Math.max(current + delta, view.getMinZoom()), view.getMaxZoom())
        view.animate({ zoom: next })
      })
      return button
    }

    panel.append(make(1, 'zoom in', '+'), make(-1, 'zoom out', '−'))

    super({
      element: panel,
      target: options.target,
    })
  }
}

class HelpDocument extends Control {
  constructor(opt_options) {
    const options = opt_options || {}

    const button = document.createElement('button');
    button.innerHTML = '?';
    button.className = 'help-button ol-unselectable ol-control';
    button.setAttribute('aria-label', 'open Paavo variable reference');

    super({
      element: button,
      target: options.target,
    })

    button.addEventListener('click', this.getHelp.bind(this), false)
  }

  getHelp() {
    const url = "https://media.stat.fi/A7H6ohk0S8qafyCM4bfDaz/cmlt7369qn7nx06vzp7h3ka26"
    window.open(url, '_blank', 'noopener').focus();
  }
}

// Maps a normalized score to the 0..1 input of colorScale using the
// worst/best handles. A non-positive span (handles crossed or equal) uses the
// worst handle as the single value: 0 -> red, 1 -> green.
function rangeToT(nscore, worst, best) {
  const span = best - worst
  if (!(span > 0)) return Math.min(Math.max(worst, 0), 1)
  const t = (nscore - worst) / span
  return t < 0 ? 0 : t > 1 ? 1 : t
}

class RangeControl extends Control {

  constructor(opt_options) {
    const options = opt_options || {}

    const panel = document.createElement('div')
    panel.id = 'range-panel'
    panel.className = 'range-panel ol-unselectable ol-control'
    panel.setAttribute('role', 'group')
    panel.setAttribute('aria-label', 'Score colour range')

    const worst = document.createElement('input')
    worst.type = 'range'
    worst.id = 'range-worst'
    worst.min = '0'
    worst.max = '1'
    worst.step = '0.01'
    worst.value = String(DEFAULT_RANGE.worst)
    worst.setAttribute('aria-label', 'worst score')

    const best = document.createElement('input')
    best.type = 'range'
    best.id = 'range-best'
    best.min = '0'
    best.max = '1'
    best.step = '0.01'
    best.value = String(DEFAULT_RANGE.best)
    best.setAttribute('aria-label', 'best score')

    for (const [input, text, numId] of [[worst, 'worst', 'range-worst-value'], [best, 'best', 'range-best-value']]) {
      const label = document.createElement('label')
      label.htmlFor = input.id
      label.textContent = text

      const num = document.createElement('input')
      num.type = 'text'
      num.inputMode = 'decimal'
      num.autocomplete = 'off'
      num.id = numId
      num.min = '0'
      num.max = '1'
      num.step = '0.01'
      num.value = input.value
      num.setAttribute('aria-label', `${text} score value`)

      panel.append(label, input, num)

      // − / + steppers: the slider stays the source of truth, so a step is
      // the same write path as dragging it. Ends are no-ops, never errors.
      for (const [delta, sign, name] of [[-1, '−', 'decrease'], [1, '+', 'increase']]) {
        const stepper = document.createElement('button')
        stepper.type = 'button'
        stepper.id = `range-${text}-${delta < 0 ? 'dec' : 'inc'}`
        stepper.textContent = sign
        stepper.className = 'range-step'
        stepper.setAttribute('aria-label', `${name} ${text} score`)
        stepper.addEventListener('click', () => {
          const next = Math.min(Math.max(Number(input.value) + delta * RANGE_STEP, 0), 1)
          input.value = String(next)
          num.value = String(next)
          applyRange()
        })
        panel.append(stepper)
      }

      // Slider is the source of truth; the number only mirrors it.
      input.addEventListener('input', () => {
        num.value = input.value
        applyRange()
      })

      // Typing moves the slider live only when the text is a complete number
      // inside 0..1. Partial ("0.", "-"), empty or out-of-range text is left
      // alone, both in the field and on the map, so the user's keystrokes survive.
      num.addEventListener('input', () => {
        const text = num.value.trim()
        if (text === '' || !/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(text)) return
        const parsed = Number(text)
        if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1) return
        input.value = String(parsed)
        applyRange({ sync: false })
      })

      // A committed value (Enter, arrows, blur) is clamped and written into
      // both controls; an unusable field falls back to the slider's value.
      const commit = () => {
        const parsed = Number(num.value.trim())
        const clamped = num.value.trim() !== '' && Number.isFinite(parsed)
          ? Math.min(Math.max(parsed, 0), 1)
          : Number(input.value)
        input.value = String(clamped)
        num.value = String(clamped)
        applyRange()
      }
      num.addEventListener('change', commit)
      num.addEventListener('blur', commit)
    }

    super({
      element: panel,
      target: options.target,
    })

    // Escape closes the popover, anywhere on the page.
    const onKeydown = (event) => {
      if (event.key === 'Escape' && panelOpen) setRangeOpen(false)
    }
    document.addEventListener('keydown', onKeydown)
    panel.addEventListener('ol-dispose', () => document.removeEventListener('keydown', onKeydown))
  }
}

// Info bar visibility: the textarea itself carries `hidden`, as before this
// round. Escape closes it, anywhere on the page.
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

    const onKeydown = (event) => {
      const bar = document.getElementById('info-bar')
      if (event.key === 'Escape' && bar && !bar.hidden) bar.hidden = true
    }
    document.addEventListener('keydown', onKeydown)
    textarea.addEventListener('ol-dispose', () => document.removeEventListener('keydown', onKeydown))
  }
}

const vectorSource = new VectorSource({
  format: new GeoJSON(),
  url: function (extent) {
    return (
      'https://geo.stat.fi/geoserver/postialue/wfs?' +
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
  controls: defaultControls({ zoom: false }).extend([new QueryControl({query: DEFAULT_QUERY}), new HelpDocument(), new InfoBar(), new RangeControl(), new ZoomButtons()]),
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

// After every control is attached: ol re-renders the control elements, so the
// popover state (class `open` + `aria-expanded`) is written here, once, and the
// panel is closed on load.
setRangeOpen(false)

const VARIABLE_PATTERN = /\$([A-Za-z0-9_]+)/g
const NUMBER_PATTERN = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/
const NUMBER_TOKEN_PATTERN = /(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|[-+*/()]/g

// Resolves $field references by number, then evaluates arithmetic only.
// Anything outside numbers, + - * / ( ) and $field yields NaN (never throws).
function evaluateCriteria(criteria, getField) {
  const expr = criteria.replace(VARIABLE_PATTERN, (_, name) => {
    const value = Number(getField(name))
    return Number.isFinite(value) ? String(value) : '0'
  })

  const tokens = expr.match(NUMBER_TOKEN_PATTERN) || []
  if (tokens.length === 0 || tokens.join('') !== expr.replace(/\s+/g, '')) {
    return NaN
  }

  let index = 0
  const peek = () => tokens[index]

  function parseFactor() {
    const token = peek()
    if (token === '-') {
      index++
      return -parseFactor()
    }
    if (token === '+') {
      index++
      return parseFactor()
    }
    if (token === '(') {
      index++
      const value = parseSum()
      if (peek() !== ')') return NaN
      index++
      return value
    }
    const value = Number(token)
    if (token === undefined || !NUMBER_PATTERN.test(token)) return NaN
    index++
    return value
  }

  function parseProduct() {
    let value = parseFactor()
    while (peek() === '*' || peek() === '/') {
      const op = tokens[index++]
      const rhs = parseFactor()
      value = op === '*' ? value * rhs : value / rhs
    }
    return value
  }

  function parseSum() {
    let value = parseProduct()
    while (peek() === '+' || peek() === '-') {
      const op = tokens[index++]
      const rhs = parseProduct()
      value = op === '+' ? value + rhs : value - rhs
    }
    return value
  }

  const result = parseSum()
  if (index !== tokens.length) {
    return NaN
  }
  return result
}

function safe(value, defaultValue) {
  return (value == undefined || !Number.isFinite(value)) ? defaultValue : value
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

  writeQueryCookie(criteria)

  const features = vectorSource.getFeatures()

  var min = undefined
  var max = undefined

  features.forEach(feature=> {
    const score = evaluateCriteria(criteria, (name) => feature.get(name))
    feature.score = Math.max(safe(score, 0), 0)

    min = Math.min(feature.score, safe(min, feature.score))
    max = Math.max(feature.score, safe(max, feature.score))
  })

  features.forEach(feature => {
    feature.nscore = max === min ? 0 : (feature.score - min) / (max - min)
  })
  applyRange()
}

// Point each number field at its slider value (sliders stay the source of truth).
function syncRangeNumbers() {
  for (const [sliderId, numId] of [['range-worst', 'range-worst-value'], ['range-best', 'range-best-value']]) {
    const slider = document.getElementById(sliderId)
    const num = document.getElementById(numId)
    if (slider && num) num.value = slider.value
  }
}

// Recolour every feature from its stored nscore and the range handles.
// Never refetches and never writes the query cookie. `sync: false` leaves the
// number fields alone, so typing into one is not overwritten.
function applyRange({ sync = true } = {}) {
  const worstEl = document.getElementById('range-worst')
  const bestEl = document.getElementById('range-best')
  if (!worstEl || !bestEl) return
  if (sync) syncRangeNumbers()

  // Treat the two handles as unordered bounds.
  const lo = Math.min(Number(worstEl.value), Number(bestEl.value))
  const hi = Math.max(Number(worstEl.value), Number(bestEl.value))

  vectorSource.getFeatures().forEach(feature => {
    const n = Number.isFinite(feature.nscore) ? feature.nscore : 0
    feature.setStyle(colorScale(rangeToT(n, lo, hi)))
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
    textarea.textContent = `score: ${feature.score} normalized: ${feature.nscore}\n\n${properties}`
    textarea.hidden = false
    textarea.focus()
  } else {
    textarea.hidden = true
  }
})

const overlay = new Overlay({
  element: document.getElementById('popup'),
  autoPan: {
    animation: {
      duration: 250,
    },
  },
});
map.addOverlay(overlay);

//Instantiate with some options and add the Control
var geocoder = new Geocoder('nominatim', {
  provider: 'osm',
  lang: 'en',
  placeholder: 'Search for ...',
  limit: 5,
  debug: false,
  autoComplete: true,
  keepOpen: true
});
map.addControl(geocoder);
  
geocoder.on('addresschosen', function(evt){
  var feature = evt.feature,
      coord = evt.coordinate,
      address = evt.address;

  // address.formatted is an HTML fragment; render it as plain text, never on a live element.
  const parsed = document.implementation.createHTMLDocument('').createElement('div');
  parsed.innerHTML = address.formatted;
  overlay.getElement().textContent = parsed.textContent;
  overlay.setPosition(coord);
});

document.onkeyup  =  (event) => {
  if (event.key === "i") {
    const textarea = document.getElementById('info-bar')
    textarea.textContent = vectorSource.getFeatures()
                          .sort((a,b) => b.nscore - a.nscore)
                          .map(f => `${f.get("postinumeroalue")}, ${f.get("nimi")}, ${f.nscore}`)
                          .join('\n')
    textarea.hidden = false
    textarea.focus()
  }
}
