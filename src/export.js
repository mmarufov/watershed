import * as THREE from 'three'

function bakeSurface(renderer) {
  const geometry = renderer.ground.geometry.clone()
  const { position, normal, waterData } = geometry.attributes
  const colors = new Float32Array(position.count * 3)
  const color = new THREE.Color()
  const rock = new THREE.Color(0x948d82)
  const snow = new THREE.Color(0xeef6ff)
  const ocean = new THREE.Color(0x115888)
  const smooth = THREE.MathUtils.smoothstep
  for (let i = 0; i < position.count; i++) {
    const depth = waterData.getX(i)
    const h = position.getY(i) - depth
    const up = normal.getY(i)
    color.setHex(h < 0.012 ? 0xe5cf91 : 0x8ca856)
    color.lerp(rock, Math.max(1 - smooth(up, 0.55, 0.83), smooth(h, 0.105, 0.19)))
    color.lerp(snow, smooth(h - 0.064 * (1 - up), 0.177, 0.216))
    if (depth > 0.00075) {
      color.setHex(0x20b8bd).lerp(ocean, smooth(depth, 0.001, 0.065))
      color.lerp(snow, 0.19 * waterData.getY(i))
    }
    color.toArray(colors, 3 * i)
  }
  geometry.deleteAttribute('waterData')
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true }))
  mesh.name = 'Watershed'
  return mesh
}

// Split the exposed face at the waterline, keeping a crisp boundary.
function cutaway(renderer, water) {
  const geometry = renderer.walls.geometry.clone()
  const { position, waterData } = geometry.attributes
  for (let i = 0; i < position.count; i += 2) {
    position.setY(water ? i + 1 : i, waterData.getX(i))
  }
  geometry.deleteAttribute('waterData')
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({
      color: water ? 0x197e91 : 0x805b42,
      side: THREE.DoubleSide,
    }),
  )
  mesh.name = water ? 'Water' : 'Bedrock'
  return mesh
}

export async function exportModel(renderer, filename) {
  // Capture mutable buffers synchronously so all meshes represent one step.
  const scene = new THREE.Scene()
  const earth = cutaway(renderer, false)
  const base = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), earth.material)
  base.rotation.x = Math.PI / 2
  base.position.y = earth.geometry.attributes.position.getY(1)
  base.name = 'Base'
  scene.add(bakeSurface(renderer), earth, cutaway(renderer, true), base)
  const forest = renderer.scene.children.find((m) => m.isInstancedMesh)
  if (forest?.count) {
    const trees = new THREE.InstancedMesh(
      forest.geometry,
      new THREE.MeshStandardMaterial(),
      forest.count,
    )
    trees.name = 'Forest'
    trees.instanceMatrix.array.set(forest.instanceMatrix.array.subarray(0, forest.count * 16))
    trees.instanceColor = new THREE.InstancedBufferAttribute(
      forest.instanceColor.array.slice(0, forest.count * 3),
      3,
    )
    scene.add(trees)
  }
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js')
  const data = await new GLTFExporter().parseAsync(scene, { binary: true })
  const a = document.createElement('a')
  a.download = filename.endsWith('.glb') ? filename : filename + '.glb'
  a.href = URL.createObjectURL(new Blob([data], { type: 'model/gltf-binary' }))
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
