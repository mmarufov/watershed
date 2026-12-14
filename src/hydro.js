// A damped virtual-pipe model on a square height field. Each cell stores
// depth (volume / cell area) for both the water and its suspended load.
// All lengths are fractions of the map width. Times are simulation seconds.
export class Hydro {
  constructor(n, height) {
    if (!Number.isInteger(n) || n < 2 || height.length !== n * n) {
      throw new RangeError('Expected a square elevation grid')
    }
    this.n = n
    this.height = height
    this.water = Float32Array.from(height, (h) => Math.max(0, -h))
    this.flow = new Float32Array(n * n)
    this.sediment = new Float32Array(n * n)
    this._east = new Float32Array(n * n)
    this._south = new Float32Array(n * n)
    this._surface = new Float32Array(n * n)
    this._nextWater = new Float32Array(n * n)
    this._nextLoad = new Float32Array(n * n)
  }

  // Brush coordinates and radius are in grid cells, amount is peak depth.
  addWater(x, z, radius, amount) {
    if (!(radius > 0)) return
    const { n, water } = this
    const xMax = Math.min(n - 1, Math.floor(x + radius))
    const zMax = Math.min(n - 1, Math.floor(z + radius))
    for (let j = Math.max(0, Math.ceil(z - radius)); j <= zMax; j++) {
      for (let i = Math.max(0, Math.ceil(x - radius)); i <= xMax; i++) {
        const r2 = ((x - i) ** 2 + (z - j) ** 2) / (radius * radius)
        const index = i + j * n
        if (r2 < 1) water[index] = Math.max(0, water[index] + amount * (1 - r2) ** 2)
      }
    }
  }

  step(dt, { rain = 0, erosion = 0 } = {}) {
    if (!(dt > 0 && Number.isFinite(dt))) return
    const count = Math.ceil(dt * 30)
    for (let i = 0; i < count; i++) this._advance(dt / count, rain, erosion)
  }

  _advance(dt, rain, erosion) {
    const {
      n,
      water,
      height,
      sediment,
      flow,
      _surface: surface,
      _nextWater: depth,
      _nextLoad: load,
    } = this
    const rainfall = 0.00065 * dt * rain
    const tick = dt * 30
    const mix = 0.35 * tick
    const weathering = erosion * tick
    const size = n * n
    depth.fill(0)
    load.fill(0)
    for (let i = 0; i < size; i++) {
      if (height[i] >= 0) water[i] += rainfall
      surface[i] = height[i] + water[i]
    }

    // One signed momentum per edge, positive toward the east or south.
    // Pressure comes from the free surface. Clip at the higher bed so
    // a dry uphill cell cannot build momentum against the side of a dam.
    const east = this._east
    const south = this._south
    const drag = 1 - 0.055 * tick
    const force = 0.22 * tick
    for (let i = 0; i < size; i++) {
      const y = surface[i]
      const w = water[i]
      if (i % n !== n - 1) {
        const head = Math.min(w, Math.max(-water[i + 1], y - surface[i + 1]))
        const q = drag * east[i] + force * head
        const blocked = q > 0 ? y <= height[i + 1] : surface[i + 1] <= height[i]
        east[i] = blocked ? 0 : q
      }
      if (i < size - n) {
        const head = Math.min(w, Math.max(-water[i + n], y - surface[i + n]))
        const q = drag * south[i] + force * head
        const blocked = q > 0 ? y <= height[i + n] : surface[i + n] <= height[i]
        south[i] = blocked ? 0 : q
      }
    }

    // Scatter into fresh buffers. Only the exporting cell limits a pipe,
    // so the neighbor never spends this tick's incoming water twice.
    for (let i = 0; i < size; i++) {
      const w = water[i]
      const s = sediment[i]
      const qL = i % n !== 0 ? Math.max(0, -east[i - 1]) : 0
      const qR = Math.max(0, east[i])
      const qU = i >= n ? Math.max(0, -south[i - n]) : 0
      const qD = Math.max(0, south[i])
      const sum = qL + qR + qU + qD
      const scale = sum > 0 ? Math.min(1, (0.94 * w) / sum) : 0
      const discharge = sum * scale
      const velocity = w > 0 ? discharge / w : 0
      const signal = (discharge * Math.min(1, velocity * 5)) / 0.0025
      flow[i] += mix * (Math.min(1, signal) - flow[i])

      // A fast stream can carry more sediment. Exchange only the
      // deficit with the bed, then advect at the water concentration.
      const capacity = 0.12 * discharge * velocity
      const exchange =
        capacity > s
          ? Math.min(Math.max(0, height[i] + 0.1), 0.12 * weathering * (capacity - s))
          : (w === 0 ? 1 : 0.2) * weathering * (capacity - s)
      height[i] -= exchange
      const mobile = s + exchange
      const concentration = w > 0 ? mobile / w : 0
      const out = discharge * tick
      depth[i] += w - out
      load[i] += mobile - out * concentration
      if (qL > 0) {
        east[i - 1] = -qL * scale
        depth[i - 1] += tick * qL * scale
        load[i - 1] += tick * qL * scale * concentration
      }
      if (qR > 0) {
        east[i] = qR * scale
        depth[i + 1] += tick * qR * scale
        load[i + 1] += tick * qR * scale * concentration
      }
      if (qU > 0) {
        south[i - n] = -qU * scale
        depth[i - n] += tick * qU * scale
        load[i - n] += tick * qU * scale * concentration
      }
      if (qD > 0) {
        south[i] = qD * scale
        depth[i + n] += tick * qD * scale
        load[i + n] += tick * qD * scale * concentration
      }
    }

    // Submerged boundary cells exchange water and sediment with the sea.
    // A landlocked depression below sea level is free to drain or fill.
    for (let j = 0; j < n; j++) {
      this._tide(j)
      this._tide(size - 1 - j)
      this._tide(j * n)
      this._tide(j * n + n - 1)
    }
    water.set(depth)
    sediment.set(load)
  }

  _tide(i) {
    if (this.height[i] < 0) {
      this._nextWater[i] = -this.height[i]
      this._nextLoad[i] = 0
    }
  }
}
