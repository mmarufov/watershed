import assert from 'node:assert/strict'
import test from 'node:test'
import { Hydro } from '../src/hydro.js'

function grid(n, elevation) {
  const height = Float32Array.from({ length: n * n }, (_, i) => elevation(i % n, Math.floor(i / n)))
  return new Hydro(n, height)
}

function sum(field) {
  return field.reduce((total, v) => total + v, 0)
}

function near(actual, expected, tolerance) {
  assert.ok(
    Math.abs(actual - expected) < tolerance,
    `Expected ${expected} ± ${tolerance}, got ${actual}`,
  )
}

test('still water remains level over an irregular bed and dry peaks stay dry', () => {
  const sim = grid(16, (x, z) => 0.05 * Math.cos(x + z))
  const initial = sim.water.slice()
  sim.step(2, { erosion: 1 })
  assert.deepEqual(sim.water, initial)
  assert.equal(sum(sim.flow), 0)
  assert.equal(sum(sim.sediment), 0)
})

test('an edge brush is clipped at the boundary and never wraps to a different row', () => {
  const sim = grid(8, () => 0.1)
  sim.addWater(0, 4, 2, 0.1)
  near(sim.water[32], 0.1, 1e-7)
  near(sim.water[33], 0.05625, 1e-7)
  assert.equal(sim.water[31], 0)
  assert.equal(sim.water[34], 0)
  sim.addWater(0, 4, 2, -0.2)
  assert.equal(sum(sim.water), 0)
})

test('water moves downhill, carrying suspended material, without losing mass in a closed basin', () => {
  const sim = grid(32, (x, z) => 0.32 - 0.008 * x + 0.003 * Math.abs(z - 16))
  sim.addWater(4, 16, 4, 0.012)
  const water = sum(sim.water)
  const earth = sum(sim.height)
  sim.step(0.5, { erosion: 1 })
  assert.ok(Math.max(...sim.flow) > 0.1)
  assert.ok(sim.sediment.some((s, i) => i % 32 > 8 && s > 0))
  assert.ok(sim.height[16 * 32 + 4] < 0.288)
  near(sum(sim.water), water, 1e-6)
  near(sum(sim.height) + sum(sim.sediment), earth, 1e-5)
  sim.step(3, { erosion: 1 })
  assert.ok(sim.water.some((w, i) => i % 32 === 31 && w > 0.001))
  near(sum(sim.water), water, 1e-6)
  near(sum(sim.height) + sum(sim.sediment), earth, 1e-5)
})

test('submerged edges hold sea level and drain a surplus', () => {
  const sim = grid(12, () => -0.05)
  const original = sum(sim.water)
  sim.addWater(5, 5, 4, 0.02)
  sim.step(12)
  near(sim.water[0], 0.05, 1e-7)
  near(sum(sim.water), original, 0.001)
})

test('substeps match individual updates and preserve the terrain when erosion is off', () => {
  const slope = (x) => 0.15 - x * 0.004
  const a = grid(22, slope)
  const b = grid(22, slope)
  const original = a.height.slice()
  a.step(1, { rain: 1 })
  for (let i = 0; i < 30; i++) b.step(1 / 30, { rain: 1 })
  assert.deepEqual(a.water, b.water)
  assert.deepEqual(a.height, original)
  assert.ok(sum(a.water) > 0)
})

test('repeated storms and a sudden dam break keep the solution bounded', () => {
  const sim = grid(40, (x, z) => 0.09 + 0.17 * Math.cos(x * 0.34) + 0.04 * Math.sin(z))
  sim.addWater(20, 18, 12, 0.35)
  for (let frame = 0; frame < 350; frame++) {
    sim.step(1 / 30, { rain: frame < 150 ? 1 : 0, erosion: 1 })
  }
  assert.ok(sim.height.every((v) => Number.isFinite(v)))
  for (const field of [sim.water, sim.sediment, sim.flow]) {
    assert.ok(field.every((v) => v >= 0 && v <= 1))
  }
})

test('a newly raised dry dam blocks momentum from an existing stream', () => {
  const sim = grid(18, (x) => 0.2 - 0.008 * x)
  sim.addWater(4, 9, 3, 0.016)
  sim.step(0.2)
  for (let z = 0; z < 18; z++) {
    const i = z * 18 + 8
    sim.height[i] = 0.4
    sim.water[i] = 0
  }
  sim.step(1 / 30)
  for (let z = 0; z < 18; z++) assert.equal(sim.water[z * 18 + 8], 0)
})
