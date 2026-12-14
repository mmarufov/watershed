// Coordinates here run from 0 (west / north) to 1 (east / south).
// Elevations are in the same units as the horizontal extent.
const { abs, sin, exp, min, max, hypot, floor, imul } = Math
const mix = (a, b, t) => a + (b - a) * t
const ease = (t) => t * t * (3 - 2 * t)
const ramp = (a, b, x) => ease(max(0, min(1, (x - a) / (b - a))))
const bell = (x, y) => exp(-x * x - y * y)

function noiseField(seed) {
  function hash(x, z) {
    let h = imul(x, 0x9e3779b1) ^ imul(z, 0x85ebca77) ^ seed
    h = imul(h ^ (h >>> 16), 0x7feb352d)
    h = imul(h ^ (h >>> 15), 0x846ca68b)
    return (h ^ (h >>> 16)) / 2147483648
  }

  return (x, z) => {
    const i = floor(x),
      j = floor(z)
    const u = ease(x - i),
      v = ease(z - j)
    return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v)
  }
}

// Rotating octaves keep the gullies from aligning with the mesh.
function ridges(noise, x, z) {
  let relief = 0,
    amplitude = 1
  for (let i = 0; i < 5; i++) {
    const ridge = 1 - abs(noise(x, z))
    relief += amplitude * (ridge * ridge - 0.46)
    amplitude *= 0.51
    const next = 1.63 * x - 1.24 * z + 16
    z = 1.24 * x + 1.63 * z + 71
    x = next
  }
  return relief
}

export function generate(n, seed = 42, preset = 'alpine') {
  return terrain(n, seed, preset)
}

// Fill only the carved channels. Retain the solver's existing ocean depths.
export function prime(n, seed = 42, preset = 'alpine', water) {
  terrain(n, seed, preset, water)
}

function terrain(n, seed, preset, water) {
  const height = water ? null : new Float32Array(n * n)
  const springs = []
  const noise = noiseField(seed)
  const phase = noise(17, 8) * 1.3
  const delta = preset === 'delta',
    caldera = preset === 'caldera'
  const last = n - 1
  const sourceRow = Math.round(last * (caldera ? 0.39 : 0.14))
  const tributaryRow = Math.round(last * (delta ? 0.17 : 0.27))

  for (let row = 0; row < n; row++) {
    const z = row / last
    let river = 0.47 + 0.079 * sin(11 * z + phase) + 0.025 * sin(21 * z + phase)
    let tributary = river + 0.24 * (1 - ramp(0.24, 0.5, z))
    let bed = 0.16 * (0.75 - z) + 0.102 * max(0, 0.54 - z) ** 2
    let bank = 0.012,
      width = 0.023 + 0.013 * z
    if (delta) {
      river = 0.47 + 0.074 * sin(14 * z + phase) - 0.19 * ramp(0.38, 0.82, z)
      tributary = 0.65 + 0.072 * sin(14 * z + phase + 2) + 0.065 * ramp(0.44, 0.85, z)
      bed = 0.061 * (0.7 - z)
      bank = 0.008
      width = 0.023 + 0.03 * z
    } else if (caldera) {
      river = 0.5 + 0.038 * sin(13 * (z - 0.39) + phase)
      bed = 0.135 * (0.82 - z)
    }
    if (row === sourceRow) springs.push([Math.round(river * last), row])
    if (!caldera && row === tributaryRow) springs.push([Math.round(tributary * last), row])

    width = max(width, 2.6 / last)
    const fork = delta
      ? mix(river, tributary, ramp(0.45, 0.67, z) * (0.49 + 0.18 * sin(17 * z + phase)))
      : 0
    for (let col = 0; col < n; col++) {
      const x = col / last
      let d = abs(x - river)
      if (!caldera) d = min(d, hypot(x - tributary, max(0, tributaryRow / last - z)))
      if (delta) d = min(d, abs(x - fork))

      // Flat strip in each row makes adjacent cross sections overlap even
      // where the thalweg runs diagonally across the four-neighbor stencil.
      const channel = bed + bank * ramp(1.3 / last, width, d)
      if (water) {
        const i = row * n + col
        const depth = bank * 0.65 + bed - channel
        if (row >= sourceRow) water[i] = max(water[i], depth)
        continue
      }

      const u = x + 0.048 * noise(5 * x, 5 * z) + 0.011 * noise(17 * x, 17 * z)
      const v = z + 0.047 * noise(5 * x + 7, 5 * z) + 0.012 * noise(16 * x + 9, 16 * z)
      const detail = ridges(noise, u * 8, v * 8)
      let h
      if (caldera) {
        const r = hypot(u - 0.5, v - 0.44)
        const rim = bell((r - 0.249) / 0.108, 0)
        const volcano =
          0.107 - 0.315 * r + rim * (0.193 + 0.076 * detail - 0.08 * (z - 0.44)) + 0.021 * detail
        const distance = hypot(d, max(0, 0.39 - z))
        h = mix(channel, volcano, ramp(width, 0.142, distance))
      } else if (delta) {
        const hills = (0.086 + 0.046 * detail) * (1 - ramp(0.04, 0.52, v))
        const coast = 0.019 * noise(x * 8, z * 8) + 0.009 * detail - 0.068 * ramp(0.69, 1, z)
        h = channel + (hills + coast) * ramp(width, 0.14, d)
      } else {
        const mass =
          0.18 * bell((u - 0.17) / 0.2, (v - 0.24) / 0.19) +
          0.11 * bell((u - 0.33) / 0.1, (v - 0.09) / 0.14) +
          0.18 * bell((u - 0.75) / 0.24, (v - 0.14) / 0.18) +
          0.082 * bell((u - 0.21) / 0.16, (v - 0.51) / 0.14) +
          0.084 * bell((u - 0.84) / 0.14, (v - 0.43) / 0.16)
        const slopes = mass + (0.028 + 0.35 * mass) * detail
        const coast = 0.035 * noise(4 * x, 4 * z) + 0.027 - 0.076 * ramp(0.64, 1, v)
        const valley = ramp(width, 0.19, d)
        h = channel + (coast + slopes) * valley
      }
      // Close the uphill end of each spring and submerge the river mouth.
      h += 0.023 * ramp(0, 0.08, sourceRow / last - z)
      h -= 0.048 * ramp(0.8, 1, z)
      // Let ridges crest inside the cutaway, with a soft cap on summits.
      if (!caldera) h -= 0.08 * (1 - ramp(0, 0.15, z)) * ramp(0.15, 0.3, h)
      if (h > 0.29) h = 0.29 + 0.09 * Math.tanh((h - 0.29) / 0.09)
      height[row * n + col] = max(-0.09, h)
    }
  }
  return { height, springs }
}
