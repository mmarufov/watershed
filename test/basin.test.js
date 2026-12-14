import test from 'node:test'
import assert from 'node:assert/strict'
import { Basin } from '../src/basin.js'

function setup() {
  return new Basin(40, 42, 'alpine', { rain: 0.04, spring: 0.7, erosion: 0.4 })
}

function snapshot(basin) {
  const { height, water, sediment, flow, _east, _south } = basin.model
  return structuredClone({
    height,
    water,
    sediment,
    flow,
    _east,
    _south,
    ticks: basin.ticks,
    trace: basin.trace,
  })
}

test('undo restores both momentum components and allows identical replay', () => {
  const b = setup()
  const before = snapshot(b)
  assert.ok(before._east.some(Boolean) && before._south.some(Boolean))
  function stroke() {
    b.paint('pour', 20, 14, 7, 2)
    b.paint('lower', 19, 16, 4, 1)
    for (let i = 0; i < 35; i++) b.advance()
  }
  b.checkpoint()
  stroke()
  const after = snapshot(b)
  assert.notDeepEqual(after._east, before._east)
  assert.notDeepEqual(after._south, before._south)
  b.undo()
  assert.deepEqual(snapshot(b), before)
  stroke()
  assert.deepEqual(snapshot(b), after)
})

test('raise, lower and pour taper at the edge and clamp to the map', () => {
  const b = setup()
  const { height, water } = b.model
  height.fill(0.1)
  water.fill(0)
  b.paint('raise', 0, 0, 2, 1)
  assert.ok(height[0] > height[1] && height[1] > height[2])
  assert.equal(height[2], height[39])
  b.paint('lower', 0, 0, 2, 2)
  assert.ok(height[0] < height[1] && height[1] < height[2])
  const original = height.slice()
  b.paint('pour', 0, 0, 2, 1)
  assert.deepEqual(height, original)
  assert.ok(water[0] > water[1] && water[1] > 0)
  assert.equal(water[2] + water[39], 0)
  for (let i = 0; i < 200; i++) b.paint('raise', 0, 0, 18, 1)
  assert.equal(height[0], Math.fround(0.46))
  for (let i = 0; i < 200; i++) b.paint('lower', 0, 0, 18, 1)
  assert.equal(height[0], Math.fround(-0.098))
})

test('smooth spreads a peak symmetrically from the original terrain', () => {
  const b = setup()
  const h = b.model.height
  h.fill(0.1)
  const center = 20 * 40 + 20
  h[center] = 0.3
  b.paint('smooth', 20, 20, 4, 1)
  assert.ok(h[center] < 0.3 && h[center] > 0.1)
  for (const offset of [1, -1, 40, -40]) {
    assert.ok(h[center + offset] > 0.1)
    assert.equal(h[center + offset], h[center + 1])
  }
  assert.equal(h[center + 2], Math.fround(0.1))
})

test('live settings control spring inflow, rainfall and erosion independently', () => {
  const b = setup()
  const { height, water, _east, _south, sediment } = b.model
  height.fill(0.1)
  for (const field of [water, _east, _south, sediment]) field.fill(0)
  Object.assign(b.settings, { spring: 0, rain: 0, erosion: 0 })
  b.advance()
  assert.equal(b.coverage(), 0)
  assert.ok(water.every((v) => v === 0))
  b.settings.rain = 1
  b.advance()
  assert.ok(water.every((v) => v > 0))
  b.settings.rain = 0
  b.settings.spring = 1
  b.advance()
  assert.ok(b.coverage() > 0 && b.coverage() < 100)
  assert.ok(sediment.every((v) => v === 0))
  b.settings.erosion = 1
  b.advance()
  assert.ok(sediment.some((v) => v > 0))
})

test('undo history drops old entries and tolerates an empty stack', () => {
  const b = setup()
  for (let i = 0; i < 22; i++) {
    b.checkpoint()
    b.advance()
  }
  assert.equal(b.history.length, 20)
  for (let i = 0; i < 21; i++) b.undo()
  assert.equal(b.ticks, 2)
  assert.equal(b.history.length, 0)
})

test('rewind holds one minute, forks the timeline and reproduces the future exactly', () => {
  const b = setup()
  for (let i = 0; i < 62 * 30; i++) b.advance()
  assert.equal(b.timeline.length, 61)
  assert.equal(b.timeline[0].ticks, 60)
  const future = snapshot(b)
  b.checkpoint()
  b.restore(b.timeline.at(-6))
  b.fork()
  assert.equal(b.history.length, 0)
  assert.equal(b.timeline.length, 56)
  for (let i = 0; i < 150; i++) b.advance()
  assert.deepEqual(snapshot(b), future)
})
