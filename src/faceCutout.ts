import { FilesetResolver, FaceDetector, ImageSegmenter } from '@mediapipe/tasks-vision'

/**
 * 浏览器本地抠脸。照片不离开本机 —— 只有模型文件是从 CDN 下载的。
 *
 * 做法：
 *   1. FaceDetector(BlazeFace, 224KB) 找出人脸框
 *   2. 按比例向外扩成"头部框"（BlazeFace 的框不含头发，得自己补）
 *   3. **先把头部裁出来**，再对这一小块做人像分割
 *   4. 用分割的置信度蒙版当 alpha，羽化后合成透明 PNG
 *
 * 第 3 步是质量关键：selfie_segmenter 内部固定跑 256×256，输出再插值放大到输入尺寸。
 * 直接喂整张 4000px 的照片，那 256×256 要摊给整个画面，分到头上只剩十几个像素，
 * 放大后边缘全是糊的。先裁再分割，等于把这点分辨率全用在头上。
 *
 * 另外用 confidenceMasks 而不是 categoryMask：前者是 0~1 的浮点，天然带柔边；
 * 后者是二值的，边缘会很硬。
 */

const WASM_BASE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm'
const FACE_MODEL =
  'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite'
const SEG_MODEL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite'

export interface CutoutOptions {
  /** 头部框相对人脸框向上扩张的比例（留头发）。BlazeFace 的框基本不含头发 */
  padTop: number
  /** 向左右各扩张的比例 */
  padSide: number
  /** 向下扩张的比例（下巴、一点脖子） */
  padBottom: number
  /** 蒙版羽化半径（px），0 = 不羽化 */
  feather: number
  /** 底部渐隐高度占裁剪高度的比例，0 = 不渐隐 */
  fadeBottom: number
  /** 低于这个置信度的人脸忽略 */
  minScore: number
}

export const DEFAULT_CUTOUT_OPTIONS: CutoutOptions = {
  padTop: 0.75,
  padSide: 0.3,
  padBottom: 0.25,
  feather: 2,
  fadeBottom: 0.18,
  minScore: 0.5,
}

export interface CutoutResult {
  /** 透明底的头像 */
  canvas: HTMLCanvasElement
  /** 分割蒙版，调参时看它最直观 */
  mask: HTMLCanvasElement
  /** 头部框在原图中的位置 */
  box: { x: number; y: number; w: number; h: number }
  /** 人脸检测置信度 */
  score: number
}

let visionPromise: Promise<unknown> | null = null
let detectorPromise: Promise<FaceDetector> | null = null
let segmenterPromise: Promise<ImageSegmenter> | null = null

type Delegate = 'GPU' | 'CPU'
let delegate: Delegate | null = null

function getVision() {
  visionPromise ??= FilesetResolver.forVisionTasks(WASM_BASE)
  return visionPromise as ReturnType<typeof FilesetResolver.forVisionTasks>
}

function hasWebGL(): boolean {
  try {
    const probe = document.createElement('canvas')
    return Boolean(probe.getContext('webgl2') ?? probe.getContext('webgl'))
  } catch {
    return false
  }
}

/**
 * ⚠️ MediaPipe 的 vision 任务**必须有 WebGL**，和选哪个推理后端无关 ——
 * 它的图像管线跑在 gl_graph_runner 上，delegate:'CPU' 只是把模型推理放到 CPU，
 * 图像 I/O 照样要 GL 上下文。没有 WebGL 时底层报的是
 * `emscripten_webgl_create_context() returned error 0`，冒到上层变成一句
 * 完全看不懂的 `Cannot read properties of undefined (reading 'activeTexture')`。
 * 所以这里提前拦一道，给用户一句人话。
 */
function assertWebGL(): void {
  if (!hasWebGL()) {
    throw new Error('这个浏览器没有可用的 WebGL，抠脸功能跑不了。换 Chrome / Edge / Safari 新版本试试')
  }
}

/**
 * 选择推理后端。
 *
 * 不能用 "try GPU 创建，失败退 CPU" 那种写法 —— `createFromOptions({delegate:'GPU'})`
 * 在 GPU 不可用时**照样返回成功**，真正的爆炸发生在第一次推理时。
 * 所以这里先探测，并且在推理失败时还有一层运行时降级（见 cutoutFaces）。
 */
function pickDelegate(): Delegate {
  delegate ??= hasWebGL() ? 'GPU' : 'CPU'
  return delegate
}

/** 推理阶段才暴露的 GPU 故障：钉死用 CPU，并丢掉已建好的实例以便重建 */
function downgradeToCpu(): void {
  delegate = 'CPU'
  void detectorPromise?.then((d) => d.close()).catch(() => {})
  void segmenterPromise?.then((s) => s.close()).catch(() => {})
  detectorPromise = null
  segmenterPromise = null
}

function getDetector(): Promise<FaceDetector> {
  detectorPromise ??= (async () => {
    const vision = await getVision()
    return FaceDetector.createFromOptions(vision as never, {
      baseOptions: { modelAssetPath: FACE_MODEL, delegate: pickDelegate() },
      runningMode: 'IMAGE',
    })
  })()
  return detectorPromise
}

function getSegmenter(): Promise<ImageSegmenter> {
  segmenterPromise ??= (async () => {
    const vision = await getVision()
    return ImageSegmenter.createFromOptions(vision as never, {
      baseOptions: { modelAssetPath: SEG_MODEL, delegate: pickDelegate() },
      runningMode: 'IMAGE',
      outputConfidenceMasks: true,
      outputCategoryMask: false,
    })
  })()
  return segmenterPromise
}

/** 提前把模型拉下来，避免用户点按钮后干等 */
export async function warmUp(): Promise<void> {
  await Promise.all([getDetector(), getSegmenter()])
}

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w))
  c.height = Math.max(1, Math.round(h))
  return c
}

function msgOf(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

export async function cutoutFaces(
  source: HTMLCanvasElement,
  options: Partial<CutoutOptions> = {},
): Promise<CutoutResult[]> {
  assertWebGL()
  try {
    return await runCutout(source, options)
  } catch (e) {
    // GPU 后端的故障只会在推理时暴露。降级到 CPU 重试一次，还失败才真的报错。
    if (delegate === 'GPU') {
      downgradeToCpu()
      try {
        return await runCutout(source, options)
      } catch (e2) {
        throw new Error(`抠图失败（GPU 和 CPU 都试过）：${msgOf(e2)}`)
      }
    }
    throw new Error(`抠图失败（${delegate}）：${msgOf(e)}`)
  }
}

async function runCutout(
  source: HTMLCanvasElement,
  options: Partial<CutoutOptions>,
): Promise<CutoutResult[]> {
  const opt = { ...DEFAULT_CUTOUT_OPTIONS, ...options }
  const [detector, segmenter] = await Promise.all([getDetector(), getSegmenter()])

  const detections = detector.detect(source).detections.filter((d) => {
    const score = d.categories?.[0]?.score ?? 1
    return score >= opt.minScore
  })

  const results: CutoutResult[] = []

  for (const det of detections) {
    const bb = det.boundingBox
    if (!bb) continue

    // 人脸框 → 头部框。BlazeFace 框的是五官区域，头发在框外面，所以向上扩得最多
    const x = bb.originX - bb.width * opt.padSide
    const y = bb.originY - bb.height * opt.padTop
    const w = bb.width * (1 + opt.padSide * 2)
    const h = bb.height * (1 + opt.padTop + opt.padBottom)

    // 夹到原图范围内，否则裁出来会带黑边
    const cx = Math.max(0, Math.round(x))
    const cy = Math.max(0, Math.round(y))
    const cw = Math.min(source.width - cx, Math.round(w))
    const ch = Math.min(source.height - cy, Math.round(h))
    if (cw < 16 || ch < 16) continue

    const crop = makeCanvas(cw, ch)
    crop.getContext('2d')!.drawImage(source, cx, cy, cw, ch, 0, 0, cw, ch)

    // 对裁好的头部做人像分割
    const seg = segmenter.segment(crop)
    // selfie_segmenter 是**单类别**模型（getLabels() 返回 ["selfie"]），
    // confidenceMasks 长度为 1，mask[0] 就是人像概率 —— 不是 [背景, 人像] 两张。
    // 取最后一张可以同时兼容单类别和 [背景, 人像] 两类别的模型。
    const masks = seg.confidenceMasks
    const personMask = masks && masks.length > 0 ? masks[masks.length - 1] : undefined
    if (!personMask) {
      seg.close()
      // 这里绝不能 continue：那会把"分割挂了"伪装成"没检测到人脸"，
      // 外面看到的是一个正常的空结果，极难排查。
      throw new Error('分割模型没有返回蒙版，可能是模型版本不匹配')
    }

    const mw = personMask.width
    const mh = personMask.height
    const values = personMask.getAsFloat32Array()

    // 把置信度画成一张灰度图，alpha = 置信度
    const mask = makeCanvas(mw, mh)
    const mctx = mask.getContext('2d')!
    const imgData = mctx.createImageData(mw, mh)
    for (let i = 0; i < values.length; i++) {
      const o = i * 4
      imgData.data[o] = 255
      imgData.data[o + 1] = 255
      imgData.data[o + 2] = 255
      imgData.data[o + 3] = Math.round(Math.min(1, Math.max(0, values[i])) * 255)
    }
    mctx.putImageData(imgData, 0, 0)
    seg.close()

    // 合成：先画头部，再用蒙版做 destination-in 裁掉背景
    const out = makeCanvas(cw, ch)
    const octx = out.getContext('2d')!
    octx.drawImage(crop, 0, 0)
    octx.globalCompositeOperation = 'destination-in'
    if (opt.feather > 0) octx.filter = `blur(${opt.feather}px)`
    // 蒙版分辨率低于裁剪图，drawImage 放大时的双线性插值本身就是一次平滑
    octx.drawImage(mask, 0, 0, cw, ch)
    octx.filter = 'none'
    octx.globalCompositeOperation = 'source-over'

    /*
     * 底部渐隐。
     *
     * 裁剪框的下沿会把人**硬生生切断**，留下一条笔直的横线 —— 贴到别的照片上
     * 一眼就看出是贴的。这里把底部一条带做成渐隐，过渡就自然了。
     *
     * 注意必须用 destination-out 而不是 destination-in：
     * destination-in 会影响**整张画布**，画布上没被这个矩形覆盖的地方（也就是
     * 脸所在的上半部分）会被整个抹掉。destination-out 只在画到的地方做擦除。
     */
    const fadeH = Math.round(ch * opt.fadeBottom)
    if (fadeH > 2) {
      const grad = octx.createLinearGradient(0, ch - fadeH, 0, ch)
      grad.addColorStop(0, 'rgba(0,0,0,0)')
      grad.addColorStop(1, 'rgba(0,0,0,1)')
      octx.globalCompositeOperation = 'destination-out'
      octx.fillStyle = grad
      octx.fillRect(0, ch - fadeH, cw, fadeH)
      octx.globalCompositeOperation = 'source-over'
    }

    results.push({
      canvas: out,
      mask,
      box: { x: cx, y: cy, w: cw, h: ch },
      score: det.categories?.[0]?.score ?? 1,
    })
  }

  return results
}
