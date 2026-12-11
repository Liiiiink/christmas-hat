import './style.css'
import './cutout.css'
import { loadPhoto, type LoadedPhoto } from './loadImage'
import {
  cutoutFaces,
  warmUp,
  DEFAULT_CUTOUT_OPTIONS,
  type CutoutOptions,
  type CutoutResult,
} from './faceCutout'
import { downloadBlob, buildFileName } from './exportImage'

function $<T extends HTMLElement>(sel: string): T {
  const el = document.querySelector<T>(sel)
  if (!el) throw new Error(`找不到元素 ${sel}`)
  return el
}

const dropzone = $<HTMLElement>('#dropzone')
const lab = $<HTMLElement>('#lab')
const fileInput = $<HTMLInputElement>('#file-input')
const status = $<HTMLElement>('#status')
const cvSource = $<HTMLCanvasElement>('#cv-source')
const cvMask = $<HTMLCanvasElement>('#cv-mask')
const cvResult = $<HTMLCanvasElement>('#cv-result')
const facesBox = $<HTMLElement>('#faces')
const faceRow = $<HTMLElement>('#face-row')
const slidersBox = $<HTMLElement>('#sliders')
const btnDownload = $<HTMLButtonElement>('#btn-download')
const btnReset = $<HTMLButtonElement>('#btn-reset')
const toast = $<HTMLElement>('#toast')

let photo: LoadedPhoto | null = null
let results: CutoutResult[] = []
let activeIndex = 0
let running = false
let rerunQueued = false
let toastTimer = 0

const opts: CutoutOptions = { ...DEFAULT_CUTOUT_OPTIONS }

function showToast(text: string): void {
  toast.textContent = text
  toast.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => toast.classList.remove('show'), 2400)
}

function errText(e: unknown): string {
  return e instanceof Error ? e.message : '出了点问题，再试一次'
}

// ---- 调参滑块 ----
const SLIDERS: { key: keyof CutoutOptions; name: string; min: number; max: number; step: number }[] = [
  { key: 'padTop', name: '向上留白', min: 0, max: 1.5, step: 0.05 },
  { key: 'padSide', name: '左右留白', min: 0, max: 1, step: 0.05 },
  { key: 'padBottom', name: '向下留白', min: 0, max: 1, step: 0.05 },
  { key: 'feather', name: '边缘羽化', min: 0, max: 8, step: 0.5 },
  { key: 'fadeBottom', name: '底部渐隐', min: 0, max: 0.5, step: 0.02 },
]

for (const s of SLIDERS) {
  const row = document.createElement('label')
  row.className = 'slider'
  row.innerHTML = `
    <span class="slider-name">${s.name}</span>
    <input type="range" min="${s.min}" max="${s.max}" step="${s.step}" value="${opts[s.key]}">
    <span class="slider-val">${opts[s.key]}</span>`
  const input = row.querySelector('input')!
  const val = row.querySelector('.slider-val')!
  input.addEventListener('input', () => {
    opts[s.key] = Number(input.value)
    val.textContent = input.value
    scheduleRun()
  })
  slidersBox.appendChild(row)
}

/** 滑块拖动时会连发事件，这里保证同一时刻只跑一次，期间的变更合并成一次重跑 */
function scheduleRun(): void {
  if (running) {
    rerunQueued = true
    return
  }
  void run()
}

async function run(): Promise<void> {
  if (!photo) return
  running = true
  status.textContent = '处理中…'

  try {
    const t0 = performance.now()
    results = await cutoutFaces(photo.canvas, opts)
    const ms = Math.round(performance.now() - t0)

    if (results.length === 0) {
      status.textContent = '没检测到人脸。换一张正面一点、光线好一点的试试'
      clearCanvas(cvMask)
      clearCanvas(cvResult)
      drawSource()
      facesBox.hidden = true
      btnDownload.disabled = true
    } else {
      activeIndex = Math.min(activeIndex, results.length - 1)
      status.textContent = `检测到 ${results.length} 张脸 · 耗时 ${ms}ms`
      btnDownload.disabled = false
      drawSource()
      drawActive()
      renderFaceButtons()
    }
  } catch (e) {
    status.textContent = errText(e)
    showToast(errText(e))
  } finally {
    running = false
    if (rerunQueued) {
      rerunQueued = false
      void run()
    }
  }
}

function clearCanvas(c: HTMLCanvasElement): void {
  c.width = 1
  c.height = 1
}

/** 原图 + 检测框。原图可能很大，先缩到展示尺寸再画框，省内存 */
function drawSource(): void {
  if (!photo) return
  const maxW = 560
  const scale = Math.min(1, maxW / photo.width)
  cvSource.width = Math.round(photo.width * scale)
  cvSource.height = Math.round(photo.height * scale)
  const ctx = cvSource.getContext('2d')!
  ctx.drawImage(photo.canvas, 0, 0, cvSource.width, cvSource.height)

  ctx.lineWidth = 2
  results.forEach((r, i) => {
    ctx.strokeStyle = i === activeIndex ? '#0066cc' : 'rgba(0,102,204,0.35)'
    ctx.strokeRect(r.box.x * scale, r.box.y * scale, r.box.w * scale, r.box.h * scale)
  })
}

function drawActive(): void {
  const r = results[activeIndex]
  if (!r) return

  cvMask.width = r.mask.width
  cvMask.height = r.mask.height
  const mctx = cvMask.getContext('2d')!
  // 蒙版本身是"白色 + alpha"，直接画在浅色面板上看不见，先铺黑底
  mctx.fillStyle = '#1d1d1f'
  mctx.fillRect(0, 0, cvMask.width, cvMask.height)
  mctx.drawImage(r.mask, 0, 0)

  cvResult.width = r.canvas.width
  cvResult.height = r.canvas.height
  cvResult.getContext('2d')!.drawImage(r.canvas, 0, 0)
}

function renderFaceButtons(): void {
  facesBox.hidden = results.length < 2
  if (results.length < 2) return

  faceRow.replaceChildren()
  results.forEach((r, i) => {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'face-btn' + (i === activeIndex ? ' active' : '')
    const thumb = document.createElement('canvas')
    thumb.width = r.canvas.width
    thumb.height = r.canvas.height
    thumb.getContext('2d')!.drawImage(r.canvas, 0, 0)
    btn.appendChild(thumb)
    btn.addEventListener('click', () => {
      activeIndex = i
      drawSource()
      drawActive()
      renderFaceButtons()
    })
    faceRow.appendChild(btn)
  })
}

// ---- 载入照片 ----
async function handleFile(file: File): Promise<void> {
  try {
    photo = await loadPhoto(file)
    dropzone.hidden = true
    lab.hidden = false
    activeIndex = 0
    status.textContent = '首次使用要下载模型（约 470KB），稍等…'
    await run()
  } catch (e) {
    showToast(errText(e))
  }
}

fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0]
  if (file) void handleFile(file)
  fileInput.value = ''
})

dropzone.addEventListener('click', () => fileInput.click())

let dragDepth = 0
document.addEventListener('dragenter', (e) => {
  e.preventDefault()
  dragDepth++
  dropzone.classList.add('over')
})
document.addEventListener('dragover', (e) => e.preventDefault())
document.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1)
  if (dragDepth === 0) dropzone.classList.remove('over')
})
document.addEventListener('drop', (e) => {
  e.preventDefault()
  dragDepth = 0
  dropzone.classList.remove('over')
  const file = e.dataTransfer?.files?.[0]
  if (file) void handleFile(file)
})
document.addEventListener('paste', (e) => {
  const item = Array.from(e.clipboardData?.items ?? []).find((i) => i.type.startsWith('image/'))
  const file = item?.getAsFile()
  if (file) void handleFile(file)
})

btnDownload.addEventListener('click', () => {
  const r = results[activeIndex]
  if (!r) return
  r.canvas.toBlob((blob) => {
    if (!blob) return showToast('导出失败')
    downloadBlob(blob, buildFileName(`${photo?.baseName ?? 'photo'}_脸`))
    showToast('已下载 ✂️')
  }, 'image/png')
})

btnReset.addEventListener('click', () => {
  photo = null
  results = []
  lab.hidden = true
  dropzone.hidden = false
})

// 页面一打开就后台拉模型，用户选完照片时通常已经就绪
void warmUp().catch(() => {
  /* 拉取失败不打断页面，真正用的时候会再报错 */
})
