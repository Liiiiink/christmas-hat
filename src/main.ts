import './style.css'
import { HAT_STYLES } from './hats'
import { HatEditor } from './editor'
import { loadPhoto } from './loadImage'
import { downloadBlob, buildFileName } from './exportImage'

function $<T extends HTMLElement>(sel: string): T {
  const el = document.querySelector<T>(sel)
  if (!el) throw new Error(`找不到元素 ${sel}`)
  return el
}

const dropzone = $<HTMLElement>('#dropzone')
const workspace = $<HTMLElement>('#workspace')
const fileInput = $<HTMLInputElement>('#file-input')
const faceInput = $<HTMLInputElement>('#face-input')
const stageContainer = $<HTMLDivElement>('#stage-container')
const hatGrid = $<HTMLDivElement>('#hat-grid')
const btnDelete = $<HTMLButtonElement>('#btn-delete')
const btnClear = $<HTMLButtonElement>('#btn-clear')
const btnReset = $<HTMLButtonElement>('#btn-reset')
const btnDownload = $<HTMLButtonElement>('#btn-download')
const meta = $<HTMLElement>('#meta')
const toast = $<HTMLElement>('#toast')

const editor = new HatEditor(stageContainer)
editor.onSelectionChange = (has) => { btnDelete.disabled = !has }

let baseName = 'photo'
let toastTimer = 0

function showToast(text: string): void {
  toast.textContent = text
  toast.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => toast.classList.remove('show'), 2200)
}

function errText(e: unknown): string {
  return e instanceof Error ? e.message : '出了点问题，再试一次'
}

// ---- 帽子选择按钮：直接把 SVG 渲染成缩略图，比用 emoji 占位直观得多 ----
for (const style of HAT_STYLES) {
  const btn = document.createElement('button')
  btn.className = 'hat-btn'
  btn.type = 'button'
  btn.innerHTML = `<span class="hat-thumb">${style.svg}</span><span class="hat-name">${style.name}</span>`
  btn.addEventListener('click', async () => {
    btn.disabled = true
    try {
      await editor.addHat(style)
    } catch (e) {
      showToast(errText(e))
    } finally {
      btn.disabled = false
    }
  })
  hatGrid.appendChild(btn)
}

// ---- 人脸贴纸：和帽子并列的第 7 张卡 ----
const FACE_ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
  <circle cx="100" cy="76" r="46" fill="none" stroke="#86868b" stroke-width="11"/>
  <path d="M32 174 C32 128 62 110 100 110 C138 110 168 128 168 174"
        fill="none" stroke="#86868b" stroke-width="11" stroke-linecap="round"/>
</svg>`

const faceBtn = document.createElement('button')
faceBtn.className = 'hat-btn is-face'
faceBtn.type = 'button'
faceBtn.innerHTML = `<span class="hat-thumb">${FACE_ICON}</span><span class="hat-name">我的脸</span>`
faceBtn.addEventListener('click', () => faceInput.click())
hatGrid.appendChild(faceBtn)

faceInput.addEventListener('change', async () => {
  const file = faceInput.files?.[0]
  faceInput.value = ''
  if (!file) return

  faceBtn.disabled = true
  showToast('正在抠脸…首次要下载约 470KB 模型')
  try {
    const src = await loadPhoto(file)
    // 按需加载：MediaPipe 有 160KB，不该让只想戴帽子的人也等它
    const { cutoutFaces } = await import('./faceCutout')
    const results = await cutoutFaces(src.canvas, { padBottom: 0.08 })
    if (results.length === 0) {
      showToast('没检测到人脸，换一张正面一点的试试')
      return
    }
    // 多张脸时用最大的那张，通常就是主角
    const best = results.reduce((a, b) =>
      b.canvas.width * b.canvas.height > a.canvas.width * a.canvas.height ? b : a)
    editor.addSticker(best.canvas, best.canvas.width, best.canvas.height)
    showToast(results.length > 1 ? `检测到 ${results.length} 张脸，用了最大的那张` : '脸加好了，拖到想放的位置')
  } catch (e) {
    showToast(errText(e))
  } finally {
    faceBtn.disabled = false
  }
})

// ---- 载入照片 ----
async function handleFile(file: File): Promise<void> {
  try {
    const photo = await loadPhoto(file)
    // 顺序很重要：必须先让 workspace 可见，容器才有宽高，fit() 才算得出缩放比
    dropzone.hidden = true
    workspace.hidden = false
    editor.setPhoto(photo)
    baseName = photo.baseName
    // 分辨率是持续有用的信息（它等于导出尺寸），固定在版面里，
    // 不用一闪而过的 toast —— toast 留给"发生了什么"这类一次性事件
    meta.textContent = `${photo.width} × ${photo.height} · 导出保持这个分辨率`
  } catch (e) {
    showToast(errText(e))
  }
}

fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0]
  if (file) handleFile(file)
  // 清空，否则连续选同一个文件不会触发 change
  fileInput.value = ''
})

dropzone.addEventListener('click', () => fileInput.click())

// ---- 拖拽文件到页面任意位置 ----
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
  if (file) handleFile(file)
})

// ---- 粘贴图片（桌面端很常用：截图后直接 Ctrl/Cmd+V）----
document.addEventListener('paste', (e) => {
  const item = Array.from(e.clipboardData?.items ?? []).find((i) => i.type.startsWith('image/'))
  const file = item?.getAsFile()
  if (file) handleFile(file)
})

// ---- 工具栏 ----
btnDelete.addEventListener('click', () => editor.deleteSelected())

btnClear.addEventListener('click', () => {
  if (editor.hatCount === 0) return
  editor.clearHats()
  showToast('帽子已清空')
})

btnReset.addEventListener('click', () => {
  editor.clearHats()
  editor.deselect()
  workspace.hidden = true
  dropzone.hidden = false
})

btnDownload.addEventListener('click', async () => {
  const label = btnDownload.textContent
  btnDownload.disabled = true
  btnDownload.textContent = '生成中…'
  try {
    const blob = await editor.exportBlob()
    downloadBlob(blob, buildFileName(baseName))
    showToast('已下载 🎄')
  } catch (e) {
    showToast(errText(e))
  } finally {
    btnDownload.disabled = false
    btnDownload.textContent = label
  }
})

// Delete / Backspace 删除选中的帽子
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Delete' && e.key !== 'Backspace') return
  if (workspace.hidden) return
  e.preventDefault()
  editor.deleteSelected()
})

// 容器尺寸变化时重新适配（侧栏换行、窗口缩放都会触发）
new ResizeObserver(() => editor.fit()).observe(stageContainer)
