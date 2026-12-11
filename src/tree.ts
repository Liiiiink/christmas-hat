import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import './style.css'
import './tree.css'
import { HAT_STYLES } from './hats'
import { buildOrnamentCanvas, ORNAMENT_ASPECT, BODY_KINDS, type BodyKind } from './ornament'
import { loadPhoto } from './loadImage'

/*
 * 一棵挂满圣诞帽的 3D 树。
 *
 * 灵感来自 https://github.com/xjsbx8/mochi-tree（MIT）—— 自己重写了一遍，
 * 只保留"树 + 挂件 + 捏一下 + 人浪"这几件事，挂件换成本项目自己的 SVG 帽子，
 * 没有用原作的任何代码和美术资源。
 */

const COUNT = 48
const TREE_H = 5.6
const TREE_R = 2.4
const ORN_W = 0.52

interface Ornament {
  sprite: THREE.Sprite
  /** 摇摆相位，让每个挂件各摇各的 */
  phase: number
  /** 被捏的程度，0 = 原样 */
  squish: number
  vel: number
  /** 人浪里的触发次序（按绕树角度排的） */
  waveOrder: number
  baseY: number
}

const container = document.getElementById('scene') as HTMLDivElement
const statusEl = document.getElementById('status') as HTMLElement

// ---------------------------------------------------------------- 场景

const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100)
camera.position.set(0, 3.6, 12)

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
container.appendChild(renderer.domElement)

const controls = new OrbitControls(camera, renderer.domElement)
controls.target.set(0, 3.2, 0)
controls.enableDamping = true
controls.dampingFactor = 0.08
controls.minDistance = 4
controls.maxDistance = 18
controls.maxPolarAngle = Math.PI * 0.52
controls.update()

// 树干
const trunk = new THREE.Mesh(
  new THREE.CylinderGeometry(0.17, 0.26, 1.1, 20),
  new THREE.MeshBasicMaterial({ color: '#6b4b2f' }),
)
trunk.position.y = 0.55
scene.add(trunk)

// 螺旋彩带：挂件就挂在这条线上，有了它才像棵"树"而不是一堆悬空的帽子
const spiralPts: THREE.Vector3[] = []
for (let i = 0; i <= 600; i++) {
  const t = i / 600
  const a = t * Math.PI * 2 * 7
  const r = TREE_R * (1 - t) + 0.08
  spiralPts.push(new THREE.Vector3(Math.cos(a) * r, 1.0 + t * TREE_H, Math.sin(a) * r))
}
const spiral = new THREE.Line(
  new THREE.BufferGeometry().setFromPoints(spiralPts),
  new THREE.LineBasicMaterial({ color: '#4a6b4e', transparent: true, opacity: 0.55 }),
)
scene.add(spiral)

// 树顶星星
const star = new THREE.Mesh(
  new THREE.OctahedronGeometry(0.3),
  new THREE.MeshBasicMaterial({ color: '#f0c860' }),
)
star.position.y = 1.0 + TREE_H + 0.95
scene.add(star)

// 地上的一圈淡光，给树一个"落点"
const halo = new THREE.Mesh(
  new THREE.CircleGeometry(3.6, 48),
  new THREE.MeshBasicMaterial({ color: '#1b2a20', transparent: true, opacity: 0.55 }),
)
halo.rotation.x = -Math.PI / 2
halo.position.y = 0.01
scene.add(halo)

// ---------------------------------------------------------------- 挂件

const ornaments: Ornament[] = []
/** 每款帽子一个材质，64 个挂件只用 6 张贴图 */
let materials: THREE.SpriteMaterial[] = []
let faceCanvas: HTMLCanvasElement | null = null
let styleMode: 'mix' | number = 'mix'
let bodyKind: BodyKind = 'mascot'

function styleIndexFor(i: number): number {
  return styleMode === 'mix' ? i % HAT_STYLES.length : styleMode
}

async function buildMaterials(): Promise<void> {
  const next = await Promise.all(
    HAT_STYLES.map(async (style) => {
      const cv = await buildOrnamentCanvas(style, faceCanvas, bodyKind)
      const tex = new THREE.CanvasTexture(cv)
      tex.colorSpace = THREE.SRGBColorSpace
      tex.minFilter = THREE.LinearFilter
      return new THREE.SpriteMaterial({ map: tex, transparent: true })
    }),
  )
  const old = materials
  materials = next
  for (let i = 0; i < ornaments.length; i++) {
    ornaments[i].sprite.material = materials[styleIndexFor(i)]
  }
  // 换完再释放旧的，避免中间有一帧没贴图
  old.forEach((m) => { m.map?.dispose(); m.dispose() })
}

function buildOrnaments(): void {
  // 按绕树的角度排人浪次序，这样波是"绕着树跑"的，不是从上到下
  const angles: { i: number; a: number }[] = []

  for (let i = 0; i < COUNT; i++) {
    const t = i / (COUNT - 1)
    const a = i * 2.39996 // 黄金角，避免挂件在某个方向上排成一条直线
    const r = TREE_R * (1 - t * 0.92) + 0.18
    const y = 1.15 + t * TREE_H * 0.97

    const sprite = new THREE.Sprite(materials[styleIndexFor(i)])
    sprite.scale.set(ORN_W, ORN_W / ORNAMENT_ASPECT, 1)
    sprite.position.set(Math.cos(a) * r, y, Math.sin(a) * r)
    sprite.userData.index = i
    scene.add(sprite)

    ornaments.push({ sprite, phase: Math.random() * Math.PI * 2, squish: 0, vel: 0, waveOrder: 0, baseY: y })
    angles.push({ i, a: Math.atan2(Math.sin(a), Math.cos(a)) })
  }

  angles.sort((p, q) => p.a - q.a).forEach((e, order) => { ornaments[e.i].waveOrder = order })
}

// ---------------------------------------------------------------- 交互

/** 捏一下：给它一个初速度，后面用弹簧回弹 */
function poke(o: Ornament, strength = 7.5): void {
  o.vel = strength
}

const raycaster = new THREE.Raycaster()
const pointer = new THREE.Vector2()
let downAt = { x: 0, y: 0, t: 0 }

renderer.domElement.addEventListener('pointerdown', (e) => {
  downAt = { x: e.clientX, y: e.clientY, t: performance.now() }
})
renderer.domElement.addEventListener('pointerup', (e) => {
  // 拖动视角时不要误触发捏
  const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y)
  if (moved > 6 || performance.now() - downAt.t > 500) return

  const rect = renderer.domElement.getBoundingClientRect()
  pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
  pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
  raycaster.setFromCamera(pointer, camera)
  const hit = raycaster.intersectObjects(ornaments.map((o) => o.sprite))[0]
  if (hit) poke(ornaments[hit.object.userData.index as number])
})

/** 人浪：按绕树角度依次捏过去 */
let waveStart = -1
function startWave(): void {
  // 必须用 clock 的时间轴，不能用 performance.now() —— 下面比较的是同一套时钟
  waveStart = clock.elapsedTime
  ornaments.forEach((o) => { o.sprite.userData.waveFired = false })
}

// ---------------------------------------------------------------- 循环

const clock = new THREE.Clock()

function animate(): void {
  requestAnimationFrame(animate)
  // getDelta() 会把时间往前推，elapsedTime 直接读属性就行，不要再调 getElapsedTime()
  const dt = Math.min(clock.getDelta(), 0.05)
  const t = clock.elapsedTime

  if (waveStart >= 0) {
    const elapsed = t - waveStart
    for (const o of ornaments) {
      if (o.sprite.userData.waveFired) continue
      if (elapsed >= o.waveOrder * 0.045) {
        o.sprite.userData.waveFired = true
        poke(o, 6)
      }
    }
    if (elapsed > COUNT * 0.045 + 1.5) waveStart = -1
  }

  for (const o of ornaments) {
    // 弹簧回弹：捏下去以后晃两下回到原样
    o.vel += (-o.squish * 150 - o.vel * 11) * dt
    o.squish += o.vel * dt

    const sway = Math.sin(t * 0.9 + o.phase) * 0.05
    o.sprite.material.rotation = sway
    o.sprite.position.y = o.baseY + Math.sin(t * 1.3 + o.phase) * 0.02 - o.squish * 0.06

    const w = ORN_W * (1 + o.squish * 0.3)
    const h = (ORN_W / ORNAMENT_ASPECT) * (1 - o.squish * 0.26)
    o.sprite.scale.set(w, h, 1)
  }

  star.rotation.y += dt * 0.6
  const pulse = 1 + Math.sin(t * 2) * 0.06
  star.scale.setScalar(pulse)

  controls.update()
  renderer.render(scene, camera)
}

function resize(): void {
  const w = container.clientWidth
  const h = container.clientHeight
  if (w === 0 || h === 0) return
  camera.aspect = w / h
  camera.updateProjectionMatrix()
  // 第三个参数（updateStyle）必须让它默认为 true：传 false 的话 canvas 只设了
  // width/height 属性、没有 CSS 尺寸，会按 2560 这种设备像素数当 CSS 像素铺开，
  // 结果就是画面被放大好几倍、树跑到视口外面去
  renderer.setSize(w, h)
}
new ResizeObserver(resize).observe(container)

// ---------------------------------------------------------------- 界面

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!
const faceInput = $<HTMLInputElement>('#face-input')

$('#btn-face').addEventListener('click', () => faceInput.click())
$('#btn-wave').addEventListener('click', () => startWave())

faceInput.addEventListener('change', async () => {
  const file = faceInput.files?.[0]
  faceInput.value = ''
  if (!file) return
  statusEl.textContent = '抠脸中…首次要下载约 470KB 模型'
  try {
    const src = await loadPhoto(file)
    const { cutoutFaces } = await import('./faceCutout')
    const faces = await cutoutFaces(src.canvas, { padBottom: 0.06, fadeBottom: 0.22 })
    if (faces.length === 0) {
      statusEl.textContent = '没检测到人脸，换一张正面一点的试试'
      return
    }
    faceCanvas = faces.reduce((a, b) =>
      b.canvas.width * b.canvas.height > a.canvas.width * a.canvas.height ? b : a).canvas
    await buildMaterials()
    $('#btn-clear-face').hidden = false
    statusEl.textContent = `${COUNT} 个挂件都换成你了`
  } catch (e) {
    statusEl.textContent = e instanceof Error ? e.message : '出了点问题'
  }
})

$('#btn-clear-face').addEventListener('click', async () => {
  faceCanvas = null
  await buildMaterials()
  $('#btn-clear-face').hidden = true
  statusEl.textContent = ''
})

const styleRow = $('#style-row')
const STYLE_OPTIONS: ('mix' | number)[] = ['mix', ...HAT_STYLES.map((_, i) => i)]
for (const opt of STYLE_OPTIONS) {
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.className = 'style-btn' + (opt === styleMode ? ' active' : '')
  btn.textContent = opt === 'mix' ? '混搭' : HAT_STYLES[opt].name
  btn.addEventListener('click', () => {
    styleMode = opt
    styleRow.querySelectorAll('.style-btn').forEach((b) => b.classList.remove('active'))
    btn.classList.add('active')
    ornaments.forEach((o, i) => { o.sprite.material = materials[styleIndexFor(i)] })
  })
  styleRow.appendChild(btn)
}

// 挂件造型：小球 / 团子
const bodyRow = $('#body-row')
for (const b of BODY_KINDS) {
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.className = 'style-btn' + (b.kind === bodyKind ? ' active' : '')
  btn.textContent = b.name
  btn.addEventListener('click', async () => {
    if (bodyKind === b.kind) return
    bodyKind = b.kind
    bodyRow.querySelectorAll('.style-btn').forEach((x) => x.classList.remove('active'))
    btn.classList.add('active')
    await buildMaterials()
  })
  bodyRow.appendChild(btn)
}

// ---------------------------------------------------------------- 启动

async function init(): Promise<void> {
  await buildMaterials()
  buildOrnaments()
  resize()
  animate()
}
void init()
