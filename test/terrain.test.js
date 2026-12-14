import test from 'node:test'
import assert from 'node:assert/strict'
import { generate, prime } from '../src/terrain.js'

const n = 160
const presets = ['alpine', 'caldera', 'delta']

function drainsToSea(height, water, start) {
  const reachable = new Set([start])
  for (const i of reachable) {
    if (height[i] < 0) return true
    for (const j of [i - n, i + n, i - 1, i + 1]) {
      if (Math.abs((i % n) - (j % n)) > 1) continue
      if (water[j] > 0 && height[j] <= height[i]) reachable.add(j)
    }
  }
  return false
}

for (const preset of presets) {
  test(preset + ' is deterministic, has relief and responds to the seed', () => {
    const a = generate(n, 42, preset)
    const b = generate(n, 42, preset)
    const c = generate(n, 43, preset)
    assert.deepEqual(a, b)
    assert.notDeepEqual(a.height, c.height)
    assert.equal(a.height.length, n * n)
    const min = Math.min(...a.height),
      max = Math.max(...a.height)
    assert.ok(min < 0 && min > -0.091)
    assert.ok(max > 0.1 && max <= 0.38)
  })

  test(preset + ' primes connected downhill channels without lowering seawater', () => {
    for (const seed of [42, 191, 13575]) {
      const { height, springs } = generate(n, seed, preset)
      const water = Float32Array.from(height, (h) => Math.max(0, -h))
      prime(n, seed, preset, water)
      assert.ok(springs.length > 0)
      assert.ok(water.every((w, i) => w >= Math.max(0, -height[i])))
      assert.ok(water.some((w, i) => w === 0 && height[i] > 0))
      for (const [x, z] of springs) {
        const i = z * n + x
        assert.ok(height[i] > 0 && water[i] > 0)
        assert.ok(drainsToSea(height, water, i), 'seed ' + seed + ' from ' + [x, z])
      }
    }
  })
}
