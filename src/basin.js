import { Hydro } from './hydro.js'
import * as terrain from './terrain.js'

const fields = ['height', 'water', 'flow', 'sediment', '_east', '_south']
export class Basin {
  constructor(n, seed, preset, settings) {
    const { height, springs } = terrain.generate(n, seed, preset)
    this.springs = springs
    this.model = new Hydro(n, height)
    terrain.prime(n, seed, preset, this.model.water)
    this.history = []
    this.trace = []
    this.ticks = 0
    this.settings = settings
    for (let i = 0; i < 340; i++) this.advance()
    this.ticks = 0
    this.trace = [this.coverage()]
    this.timeline = [this.capture()]
  }

  advance() {
    for (const [x, z] of this.springs) this.model.addWater(x, z, 2, this.settings.spring * 0.0025)
    this.model.step(1 / 30, this.settings)
    if (++this.ticks % 15 === 0) {
      this.trace.push(this.coverage())
      if (this.trace.length > 121) this.trace.shift()
    }
    if (this.timeline && this.ticks % 30 === 0) {
      this.timeline.push(this.capture())
      if (this.timeline.length > 61) this.timeline.shift()
    }
  }

  coverage() {
    const { water } = this.model
    let count = 0
    for (let i = 0; i < water.length; i++) if (water[i] > 0.00075) count++
    return (100 * count) / water.length
  }

  capture() {
    return {
      trace: this.trace.slice(),
      ticks: this.ticks,
      data: fields.map((f) => this.model[f].slice()),
    }
  }

  checkpoint() {
    this.history.push(this.capture())
    if (this.history.length > 20) this.history.shift()
  }

  undo() {
    const state = this.history.pop()
    if (!state) return
    this.restore(state)
    this.fork()
  }

  restore(state) {
    this.ticks = state.ticks
    this.trace = state.trace.slice()
    fields.forEach((f, i) => this.model[f].set(state.data[i]))
  }

  // Discard the abandoned future only when the user edits or resumes.
  fork() {
    this.timeline = this.timeline.filter((s) => s.ticks <= this.ticks)
    this.history = this.history.filter((s) => s.ticks <= this.ticks)
    if (!this.timeline.length) this.timeline.push(this.capture())
  }

  paint(tool, x, z, radius, strength) {
    if (tool === 'pour') return this.model.addWater(x, z, radius, 0.004 * strength)
    const { height: h, n } = this.model
    const src = tool === 'smooth' ? h.slice() : h
    for (let j = Math.max(0, Math.ceil(z - radius)); j <= Math.min(n - 1, z + radius); j++) {
      for (let i = Math.max(0, Math.ceil(x - radius)); i <= Math.min(n - 1, x + radius); i++) {
        const d = ((x - i) ** 2 + (z - j) ** 2) / (radius * radius)
        if (d >= 1) continue
        const k = i + j * n
        const weight = strength * (1 - d) ** 2
        let delta = (tool === 'raise' ? 0.003 : -0.003) * weight
        if (tool === 'smooth') {
          const avg =
            (src[i ? k - 1 : k] +
              src[i < n - 1 ? k + 1 : k] +
              src[j ? k - n : k] +
              src[j < n - 1 ? k + n : k]) /
            4
          delta = (avg - src[k]) * Math.min(1, weight * 0.8)
        }
        h[k] = Math.max(-0.098, Math.min(0.46, h[k] + delta))
      }
    }
  }
}
