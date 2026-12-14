import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

// Both the wet and dry surface use the same dynamic grid. Interpolating depth
// across its faces avoids cracks, z-fighting and a second transparent pass.
const noise = /* glsl */ `
float hash2(vec2 p) {
  vec3 d = fract(p.xyx * vec3(.1031,.1030,.0973));
  d += dot(d,d.yzx+33.33);
  return fract((d.x+d.y)*d.z);
}
float field(vec2 p) {
  vec2 i=floor(p), u=fract(p);
  u=u*u*(3.-2.*u);
  return mix(mix(hash2(i),hash2(i+vec2(1,0)),u.x),
             mix(hash2(i+vec2(0,1)),hash2(i+1.),u.x),u.y);
}
`

const shade = /* glsl */ `
  vec3 facet = normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
  normal = normalize(mix(normal,facet,0.52));
  float up = (vec4(normal,0.) * viewMatrix).y;
  vec2 p = site.xz;
  float h = site.y-hydro.x;
  vec2 rockUV = p + h*vec2(.61,.49);
  float coarse = field(26.*rockUV);
  float detail = field(150.*rockUV);
  float grain = hash2(floor((p+site.y*.4)*880.));
  float mottling = coarse*.57 + detail*.33 + grain*.10;
  float altitude = h + (mottling-.5)*.06;
  float cliff = 1.-smoothstep(.52,.80,up+(mottling-.5)*.36);
  vec3 grass = mix(vec3(.073,.184,.082),vec3(.49,.57,.19),mottling);
  grass *= 1.14-.28*smoothstep(.045,.17,h);
  vec3 rock = mix(vec3(.093,.099,.097),vec3(.55,.48,.39),mottling);
  vec3 land = mix(grass,rock,max(cliff,smoothstep(.105,.19,altitude)));
  land = mix(land,vec3(.80,.65,.38),1.-smoothstep(.003,.018,h+.009*(detail-.5)));
  float snow = smoothstep(.177,.216,altitude-.064*(1.-up));
  land = mix(land,vec3(.81,.89,.97),snow);
  land *= .9+.13*grain+.07*detail;

  float wet = smoothstep(.00027,.00125,hydro.x);
  float running = clamp(hydro.y,0.,1.);
  float wave = field(p*vec2(112.,285.)+vec2(tick*1.4,tick*.72));
  float glint = smoothstep(.83,.99,wave)*(.44+.56*grain);
  vec3 liquid = mix(vec3(.016,.46,.52),vec3(.009,.205,.34),smoothstep(.001,.066,hydro.x));
  liquid *= .88 + .2*wave;
  liquid += vec3(.45,.54,.57)*(glint+.75*running*smoothstep(.48,.88,wave));
  if (displayMode==1) {
    float band = h*66.6667;
    float line = abs(fract(band+.5)-.5);
    float px = clamp(fwidth(band),.003,.55);
    land = mix(vec3(.93,.894,.736),vec3(.43,.59,.30),smoothstep(.0,.3,h));
    land *= 1. - .61*(1.-smoothstep(0.,px*.92,line));
  }
  if (displayMode==2) {
    land = mix(vec3(.072,.099,.128),vec3(.32,.39,.46),smoothstep(.0,.32,h));
    liquid = mix(vec3(.0,.28,.84),vec3(.02,.95,.88),smoothstep(.0,.55,running));
    liquid = mix(liquid,vec3(1.,.58,.025),smoothstep(.5,.98,running));
    wet = max(wet,smoothstep(.01,.09,running));
  }
  diffuseColor.rgb = mix(land,liquid,wet);
  totalEmissiveRadiance += liquid*wet*.15;
  float radius = distance(p,brush.xy);
  float edge = max(.0006,fwidth(radius));
  float ring = 1.-smoothstep(edge*.51,edge*1.65,abs(radius-brush.z));
  if (brush.z>0.) {
    float outline = 1.-smoothstep(edge*1.5,edge*2.8,abs(radius-brush.z));
    diffuseColor.rgb *= 1.-outline*.78;
    totalEmissiveRadiance += vec3(ring+.091*step(radius,brush.z));
  }
`

const wallShade = /* glsl */ `
  float s = site.x+site.z;
  float d = hydro.x-site.y;
  float y = site.y+.019*field(vec2(s*5.,1.))+.003*field(vec2(s*23.,site.y*21.));
  float strata = field(vec2(y*93.,s*.94))*.6+field(vec2(y*234.,s*2.))*.4;
  float grit = hash2(floor(vec2(s,site.y)*642.));
  vec3 earth = mix(vec3(.15,.108,.095),vec3(.53,.352,.207),strata);
  earth *= .9+.2*grit;
  earth *= .74+.26*smoothstep(-.11,.02,site.y);
  earth = mix(earth,vec3(.133,.094,.059),1.-smoothstep(.003,.022,d));
  diffuseColor.rgb = d < -.0001 ? mix(vec3(.011,.165,.235),vec3(.044,.52,.57),exp(d*47.)) : earth;
`

function surfaceMaterial(uniforms, wall = false) {
  const m = new THREE.MeshLambertMaterial({ side: wall ? THREE.DoubleSide : THREE.FrontSide })
  m.customProgramCacheKey = () => (wall ? 'strata' : 'surface')
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    const varyings = 'varying vec3 site; varying vec2 hydro;\n'
    shader.vertexShader =
      varyings +
      'attribute vec2 waterData;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n site=position; hydro=waterData;',
      )
    shader.fragmentShader =
      varyings +
      'uniform vec3 brush; uniform float tick; uniform int displayMode;\n' +
      noise +
      shader.fragmentShader.replace('#include <normal_fragment_maps>', wall ? wallShade : shade)
  }
  return m
}

const bottom = -0.115
export class Renderer {
  constructor(canvas, n) {
    this.canvas = canvas
    this.n = n
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio))
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.scene = new THREE.Scene()
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.025, 10)
    this.controls = new OrbitControls(this.camera, canvas)
    Object.assign(this.controls, {
      enableDamping: true,
      dampingFactor: 0.14,
      minZoom: 0.56,
      maxZoom: 6,
      maxPolarAngle: Math.PI * 0.465,
      minPolarAngle: 0.035,
      enablePan: false,
    })
    this.resetCamera()
    this.ray = new THREE.Raycaster()
    this.uniforms = {
      tick: { value: 0 },
      brush: { value: new THREE.Vector3(0, 0, -1) },
      displayMode: { value: 0 },
    }
    const sun = new THREE.DirectionalLight(0xfff5df, 2.1)
    sun.position.set(-0.75, 1.1, 0.35)
    sun.castShadow = true
    sun.shadow.mapSize.set(1536, 1536)
    Object.assign(sun.shadow.camera, {
      left: -0.74,
      right: 0.74,
      top: 0.74,
      bottom: -0.74,
      near: 0.3,
      far: 2.5,
    })
    sun.shadow.normalBias = 0.0012
    sun.shadow.bias = -0.00024
    this.scene.add(sun, new THREE.HemisphereLight(0xf1f9ff, 0xbab2a6, 1.8))

    const surface = new THREE.PlaneGeometry(1, 1, n - 1, n - 1).rotateX(-Math.PI / 2)
    surface.setAttribute('waterData', new THREE.BufferAttribute(new Float32Array(n * n * 2), 2))
    this.ground = new THREE.Mesh(surface, surfaceMaterial(this.uniforms))
    this.ground.castShadow = this.ground.receiveShadow = true
    this.scene.add(this.ground)

    // Four strips, each with a separate pair of vertices at each corner.
    const walls = new THREE.BufferGeometry()
    const pos = new THREE.BufferAttribute(new Float32Array(n * 8 * 3), 3)
    const indices = []
    this.edges = []
    for (const [start, stride] of [
      [0, 1],
      [n - 1, n],
      [n * n - 1, -1],
      [n * n - n, -n],
    ]) {
      for (let i = 0; i < n; i++) {
        const k = this.edges.length * 2
        const j = start + stride * i
        this.edges.push(j)
        const x = surface.attributes.position.getX(j)
        const z = surface.attributes.position.getZ(j)
        pos.setXYZ(k, x, 0, z)
        pos.setXYZ(k + 1, x, bottom, z)
        if (i < n - 1) indices.push(k, k + 2, k + 1, k + 2, k + 3, k + 1)
      }
    }
    walls.setIndex(indices)
    walls.setAttribute('position', pos)
    walls.setAttribute('waterData', new THREE.BufferAttribute(new Float32Array(n * 8 * 2), 2))
    walls.computeVertexNormals()
    this.walls = new THREE.Mesh(walls, surfaceMaterial(this.uniforms, true))
    this.scene.add(this.walls)

    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.72, 1.72),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        vertexShader: `varying vec2 pt;
        void main(){ pt=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
        fragmentShader: `varying vec2 pt;
        void main(){
          vec2 d=max(abs(pt)-.447,vec2(0.));
          float r=dot(d,d);
          gl_FragColor=vec4(.09,.116,.102,.23*exp(-94.*r)+.12*exp(-32.*r));
        }`,
      }),
    )
    shadow.rotation.x = -Math.PI / 2
    shadow.position.set(0.022, bottom - 0.013, -0.006)
    this.scene.add(shadow)
  }

  resetCamera() {
    // Flush any damping left by the previous drag before returning home.
    this.controls.enableDamping = false
    this.controls.update()
    this.controls.enableDamping = true
    this.camera.position.set(0.55, 0.65, 1.05)
    this.controls.target.set(0, 0.042, 0)
    this.camera.zoom = 1
    this.camera.updateProjectionMatrix()
    this.controls.update()
  }

  update(height, water, flow) {
    const n = this.n
    const mesh = this.ground.geometry
    const { position, waterData, normal } = mesh.attributes
    const v = position.array
    for (let j = 0; j < n * n; j++) {
      v[j * 3 + 1] = height[j] + water[j]
      waterData.setXY(j, water[j], flow[j])
    }
    // Central differences keep lighting continuous across triangle diagonals.
    for (let j = 0; j < n * n; j++) {
      const i = 3 * j + 1
      const dx = v[j % n ? i - 3 : i] - v[j % n < n - 1 ? i + 3 : i]
      const dz = v[j >= n ? i - n * 3 : i] - v[j < n * n - n ? i + n * 3 : i]
      const dy = 2 / (n - 1)
      const l = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz)
      normal.setXYZ(j, dx * l, dy * l, dz * l)
    }
    position.needsUpdate = waterData.needsUpdate = normal.needsUpdate = true
    mesh.boundingSphere = mesh.boundingSphere || new THREE.Sphere()
    mesh.boundingSphere.radius = 2
    const wall = this.walls.geometry.attributes
    this.edges.forEach((j, i) => {
      wall.position.setY(i * 2, v[j * 3 + 1])
      wall.waterData.setX(i * 2, height[j])
      wall.waterData.setX(i * 2 + 1, height[j])
    })
    wall.position.needsUpdate = wall.waterData.needsUpdate = true
  }

  setView(view) {
    this.uniforms.displayMode.value = { natural: 0, contours: 1, flow: 2 }[view] ?? 0
  }

  setBrush(x, z, radius) {
    const b = this.uniforms.brush.value
    const k = this.n - 1
    if (x == null) b.z = -1
    else b.set(x / k - 0.5, z / k - 0.5, radius / k)
  }

  pick(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect()
    this.ray.setFromCamera(
      { x: ((clientX - r.left) / r.width) * 2 - 1, y: 1 - ((clientY - r.top) / r.height) * 2 },
      this.camera,
    )
    const hit = this.ray.intersectObject(this.ground, false)[0]
    if (!hit) return null
    const { x, z } = hit.point
    return [(x + 0.5) * (this.n - 1), (z + 0.5) * (this.n - 1)]
  }

  render(seconds) {
    const { clientWidth: w, clientHeight: h } = this.canvas
    if (!w || !h) return
    if (w !== this.width || h !== this.height) {
      this.width = w
      this.height = h
      this.renderer.setSize(w, h, false)
      // Reserve room for the floating tool palette and playback bar.
      const compact = w <= 650
      const gutter = compact ? 0 : 72
      const scale = Math.max(1.42 / (w - gutter), 0.99 / Math.max(h - (compact ? 175 : 165), h * 0.65))
      const halfW = (scale * w) / 2
      const halfH = (scale * h) / 2
      const dx = -scale * gutter * 0.4
      const dy = -scale * (compact ? 27 : 12)
      Object.assign(this.camera, {
        left: dx - halfW,
        right: dx + halfW,
        top: dy + halfH,
        bottom: dy - halfH,
      })
      this.camera.updateProjectionMatrix()
    }
    this.uniforms.tick.value = seconds
    this.controls.update()
    this.renderer.render(this.scene, this.camera)
  }
}
