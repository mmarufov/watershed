import { InstancedMesh, ConeGeometry, MeshLambertMaterial, Color, Matrix4 } from 'three'

// Deterministic groves. Each tree is one instanced, flat-shaded fir.
export class Forest {
  constructor(scene, n) {
    this.mesh = new InstancedMesh(
      new ConeGeometry(0.212, 1, 6).translate(0, 0.38, 0),
      new MeshLambertMaterial({ flatShading: true }),
      n * n,
    )
    this.mesh.receiveShadow = this.mesh.castShadow = true
    this.mesh.frustumCulled = false
    this.sites = []
    let s = 497
    const random = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296
    for (let j = 1; j < n - 1; j++)
      for (let i = 1; i < n - 1; i++) {
        const density =
          0.22 +
          0.17 * Math.sin(i * 0.22 + j * 0.11) +
          0.12 * Math.cos(j * 0.33 - i * 0.09) +
          0.08 * Math.sin(i * 0.6)
        if (random() > density) continue
        const x = (i + random() * 0.7 - 0.35) / (n - 1) - 0.5,
          z = (j + random() * 0.7 - 0.35) / (n - 1) - 0.5
        const color = new Color().setHSL(
          0.32 + random() * 0.09,
          0.28 + random() * 0.22,
          0.15 + random() * 0.17,
        )
        const size = 0.009 + random() * 0.017
        this.sites.push({
          k: j * n + i,
          m: new Matrix4().makeScale(size, size, size).setPosition(x, 0, z),
          color,
        })
      }
    scene.add(this.mesh)
  }
  update({ height: h, water: w, n }) {
    let count = 0
    for (const { k, m, color } of this.sites) {
      if (
        h[k] < 0.012 ||
        h[k] > 0.137 ||
        w[k] > 0.0006 ||
        Math.abs(h[k - 1] - h[k + 1]) + Math.abs(h[k - n] - h[k + n]) > 0.015
      )
        continue
      m.elements[13] = h[k]
      this.mesh.setMatrixAt(count, m)
      this.mesh.setColorAt(count++, color)
    }
    this.mesh.count = count
    this.mesh.instanceMatrix.needsUpdate = true
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
  }
}
