import {
  createIcons,
  Hand,
  MountainSnow,
  Mountain,
  Shovel,
  Blend,
  Droplets,
  Undo2,
  Camera,
  Shuffle,
  Scan,
  Pause,
  Play,
  RotateCcw,
  CircleHelp,
  Map,
  Waves,
  ChevronDown,
  CloudRain,
  Droplet,
  Wind,
  Box,
  History,
  SlidersHorizontal,
} from 'lucide'
import { Renderer } from './renderer.js'
import { Forest } from './forest.js'
import { Basin } from './basin.js'

const icons = {
  Hand,
  MountainSnow,
  Mountain,
  Shovel,
  Blend,
  Droplets,
  Undo2,
  Camera,
  Shuffle,
  Scan,
  Pause,
  Play,
  RotateCcw,
  CircleHelp,
  Map,
  Waves,
  ChevronDown,
  CloudRain,
  Droplet,
  Wind,
  Box,
  History,
  SlidersHorizontal,
}
createIcons({ icons })
const $ = (selector) => document.querySelector(selector)
const canvas = $('#scene')
const N = 160
if (!canvas.getContext('webgl2', { antialias: true, alpha: true })) {
  $('#loading').textContent = 'WebGL 2 is unavailable. Enable graphics acceleration and reload.'
  throw new Error('WebGL 2 required')
}
const renderer = new Renderer(canvas, N)
const trees = new Forest(renderer.scene, N)
const settings = {}
let basin,
  seed = 42,
  speed = 1,
  paused = false,
  tool = 'orbit',
  pointer = null,
  stroke = null
let dirty = true,
  last = performance.now(),
  accumulator = 0,
  graphTick = -1

for (const input of document.querySelectorAll('input[type=range]:not(#timeline)')) {
  input.oninput = () => {
    const percent = (100 * (input.value - input.min)) / ((+input.max || 100) - input.min)
    input.style.setProperty('--value', percent + '%')
    $('output[for=' + input.id + ']').textContent = input.value + (input.id === 'size' ? ' cells' : '%')
    settings[input.id] = input.id === 'size' ? +input.value : input.value / 100
  }
  input.oninput()
}

const slider = $('#timeline')
let present = null
function syncTimeline() {
  if (present) return
  slider.disabled = basin.ticks < 30
  slider.max = Math.max(1, basin.timeline.length)
  slider.value = slider.max
  slider.style.setProperty('--value', '100%')
  $('output[for=timeline]').textContent = 'Now'
}
function branch() {
  if (!present) return
  basin.fork()
  present = null
  $('#undo').disabled = !basin.history.length
  syncTimeline()
}
slider.oninput = () => {
  if (!paused) $('#pause').click()
  if (!present) present = basin.capture()
  const state = basin.timeline[+slider.value] || present
  basin.restore(state)
  slider.style.setProperty('--value', (slider.value / slider.max) * 100 + '%')
  const back = (present.ticks - state.ticks) / 30
  $('output[for=timeline]').textContent = back ? '−' + back.toFixed(1) + ' s' : 'Now'
  if (state === present) present = null
  graphTick = -1
  accumulator = 0
  dirty = true
}
function restart() {
  present = null
  basin = new Basin(N, seed, $('#preset').value, settings)
  $('#seed').textContent = 'Seed ' + seed
  $('#undo').disabled = true
  stroke = null
  graphTick = -1
  dirty = true
  accumulator = 0
  last = performance.now()
}
$('#new').onclick = () => {
  seed = 1 + Math.floor(Math.random() * 9999)
  restart()
}
$('#preset').onchange = restart
$('#reset').onclick = restart
$('#home').onclick = () => renderer.resetCamera()
$('#help').onclick = () => $('dialog').showModal()
$('#mobile').onclick = () => $('aside').classList.toggle('show')
$('#pause').onclick = () => {
  if (paused) branch()
  paused = !paused
  const button = $('#pause')
  button.title = paused ? 'Resume (Space)' : 'Pause (Space)'
  button.setAttribute('aria-label', paused ? 'Resume' : 'Pause')
  button.innerHTML = paused ? '<i data-lucide="play"></i>' : '<i data-lucide="pause"></i>'
  createIcons({ icons })
  $('#status').textContent = paused ? 'Paused' : 'Live'
  $('#status').classList.toggle('paused', paused)
}
$('#undo').onclick = () => {
  stroke = null
  branch()
  basin.undo()
  $('#undo').disabled = !basin.history.length
  graphTick = -1
  dirty = true
}
$('#export').onclick = async () => {
  const button = $('#export')
  button.disabled = true
  try {
    const { exportModel } = await import('./export.js')
    await exportModel(renderer, 'watershed-' + $('#preset').value + '-' + seed + '.glb')
  } catch (error) {
    console.error(error)
    alert('Could not export this model. Try saving a snapshot instead.')
  } finally {
    button.disabled = false
  }
}
$('#snapshot').onclick = () => {
  renderer.setBrush(null)
  renderer.render(basin.ticks / 30)
  const out = document.createElement('canvas')
  out.width = canvas.width
  out.height = canvas.height
  const ctx = out.getContext('2d')
  ctx.fillStyle = '#edf1ec'
  ctx.fillRect(0, 0, out.width, out.height)
  ctx.drawImage(canvas, 0, 0)
  const a = document.createElement('a')
  a.href = out.toDataURL()
  a.download = 'watershed-' + $('#preset').value + '-' + seed + '.png'
  a.click()
}
function choices(key, callback) {
  const group = document.querySelectorAll('[data-' + key + ']')
  for (const b of group) {
    b.setAttribute('aria-pressed', b.classList.contains('chosen'))
    b.onclick = () => {
      for (const item of group) {
        item.classList.toggle('chosen', item === b)
        item.setAttribute('aria-pressed', item === b)
      }
      callback(b.dataset[key], b)
    }
  }
}
choices('view', (view) => {
  renderer.setView(view)
  trees.mesh.visible = view === 'natural'
})
choices('speed', (s) => (speed = +s))
choices('tool', (value, b) => {
  tool = value
  stroke = null
  const orbit = tool === 'orbit'
  renderer.controls.enabled = orbit
  $('#brush').hidden = orbit
  canvas.style.cursor = orbit ? 'grab' : 'crosshair'
  $('#hint').textContent = orbit
    ? 'Drag to orbit · Scroll to zoom'
    : b.getAttribute('aria-label') + ' · Drag to paint'
  renderer.setBrush(null)
})
document.addEventListener('keydown', (e) => {
  if (
    $('dialog').open ||
    e.metaKey ||
    e.ctrlKey ||
    e.altKey ||
    e.target.matches('input, select') ||
    e.repeat
  )
    return
  if (e.code === 'Space') {
    e.preventDefault()
    $('#pause').click()
  }
  if (e.key.toLowerCase() === 'z') $('#undo').click()
  if (/^[1-5]$/.test(e.key)) document.querySelectorAll('[data-tool]')[+e.key - 1].click()
})
function aim(e) {
  pointer = tool === 'orbit' ? null : renderer.pick(e.clientX, e.clientY)
  if (pointer) renderer.setBrush(...pointer, settings.size)
  else renderer.setBrush(null)
}
canvas.onpointermove = aim
canvas.onpointerleave = () => {
  pointer = null
  renderer.setBrush(null)
}
canvas.onpointerdown = (e) => {
  $('aside').classList.remove('show')
  if (tool === 'orbit' || e.button !== 0 || stroke) return
  aim(e)
  if (!pointer) return
  canvas.setPointerCapture(e.pointerId)
  branch()
  basin.checkpoint()
  $('#undo').disabled = false
  stroke = { id: e.pointerId, prev: pointer }
  basin.paint(tool, ...pointer, settings.size, 1)
  dirty = true
}
canvas.onlostpointercapture =
  canvas.onpointerup =
  canvas.onpointercancel =
    (e) => {
      if (stroke?.id === e.pointerId) stroke = null
    }
function paint(dt) {
  const [x, z] = pointer,
    [u, v] = stroke.prev
  const samples = Math.max(1, Math.ceil((Math.hypot(x - u, z - v) * 2) / settings.size))
  for (let i = 1; i <= samples; i++) {
    basin.paint(
      tool,
      u + ((x - u) * i) / samples,
      v + ((z - v) * i) / samples,
      settings.size,
      (dt * 30) / samples,
    )
  }
  stroke.prev = pointer
  dirty = true
}

function drawGraph() {
  syncTimeline()
  const data = basin.trace
  $('#past').textContent = data.length > 1 ? '−' + (data.length - 1) / 2 + ' s' : '0 s'
  const ctx = $('#graph').getContext('2d')
  const w = ctx.canvas.width,
    h = ctx.canvas.height
  ctx.clearRect(0, 0, w, h)
  ctx.strokeStyle = '#dce5df'
  ctx.setLineDash([5, 6])
  for (const y of [12, 54, 96]) {
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(w, y)
    ctx.stroke()
  }
  ctx.setLineDash([])
  const max = Math.max(...data),
    min = Math.min(...data)
  const range = Math.max(0.25, max - min)
  const line = new Path2D()
  const x0 = data.length === 1 ? w - 6 : 4
  let y
  data.forEach((d, i) => {
    y = h / 2 - ((d - (max + min) / 2) / range) * (h - 24)
    line.lineTo(x0 + (i * (w - 10)) / Math.max(1, data.length - 1), y)
  })
  ctx.strokeStyle = '#198f80'
  ctx.lineWidth = 3
  ctx.stroke(line)
  line.lineTo(w - 6, h)
  line.lineTo(x0, h)
  const g = ctx.createLinearGradient(0, 0, 0, h)
  g.addColorStop(0, '#49bca94a')
  g.addColorStop(1, '#49bca900')
  ctx.fillStyle = g
  ctx.fill(line)
  ctx.fillStyle = '#198f80'
  ctx.beginPath()
  ctx.arc(w - 6, y, 6, 0, 2 * Math.PI)
  ctx.fill()
  $('#coverage').textContent = basin.coverage().toFixed(2) + '%'
  graphTick = basin.ticks
}
function frame(now) {
  const dt = Math.max(0, Math.min(0.1, (now - last) / 1000))
  last = now
  if (stroke && pointer) paint(dt)
  if (!paused) accumulator += dt * 30 * speed
  while (accumulator >= 1) {
    basin.advance()
    accumulator--
    dirty = true
  }
  if (dirty) {
    const { height, water, flow } = basin.model
    renderer.update(height, water, flow)
    trees.update(basin.model)
    const t = Math.floor(basin.ticks / 30)
    $('time').textContent = [Math.floor(t / 60), t % 60].map((x) => String(x).padStart(2, '0')).join(':')
    if (graphTick < 0 || paused || Math.floor(graphTick / 15) !== Math.floor(basin.ticks / 15))
      drawGraph()
    dirty = false
  }
  renderer.render(basin.ticks / 30)
  $('#compass').style.transform = 'rotate(' + -renderer.controls.getAzimuthalAngle() + 'rad)'
  requestAnimationFrame(frame)
}
restart()
$('#loading').remove()
frame(performance.now())
