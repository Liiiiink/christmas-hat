import { svgToImage, type HatStyle } from './hats'

/**
 * 挂件贴图：把一顶帽子"戴"到身体上，有照片的话再把脸扣在头的位置，
 * 合成成一张带透明通道的画布，给 three.js 当 Sprite 贴图用。
 *
 * 为什么用 Sprite（永远正对镜头）而不是带角度的贴图：
 * 原作 mochi-tree 用 9 帧转台贴图，转到侧面要靠眼睛坐标表做透视压缩才不穿帮。
 * 我们的挂件是平面的帽子和照片，直接 billboard 就绕开了整个问题 —— 永远正面，
 * 永远不穿帮。代价是没有立体感，但对"一棵挂满帽子的树"来说完全够。
 */

const TEX_W = 320
const TEX_H = 520

/** 帽檐压住头发顶部多少（占脸高的比例） */
const BRIM_OVERLAP = 0.16
/** 帽子 SVG 里帽檐底边的位置（viewBox 200 里的 186） */
const BRIM_BOTTOM_RATIO = 186 / 200
/** 没有照片时，头部按这个宽高比留位，保证戴帽子的高度和有照片时一致 */
const HEAD_ASPECT = 0.8

/**
 * 找出抠图里**头发真正的顶边**（第一行有足够多不透明像素的位置，返回占总高的比例）。
 *
 * 不能拿裁剪框的顶边当头顶：抠脸时向上多留了 0.7 倍人脸高度给头发，
 * 但真正占掉多少完全取决于发型 —— 寸头和长发能差出几十个像素。
 * 按框顶放帽子，结果就是帽檐悬在头发上方一截，露出底下的身体颜色。
 */
const hairTopCache = new WeakMap<HTMLCanvasElement, number>()

function hairTopRatio(cv: HTMLCanvasElement): number {
  const cached = hairTopCache.get(cv)
  if (cached !== undefined) return cached

  let ratio = 0
  const ctx = cv.getContext('2d', { willReadFrequently: true })
  if (ctx) {
    const { width: w, height: h } = cv
    const data = ctx.getImageData(0, 0, w, h).data
    // 要求一行里有 4% 以上的实体像素，才算"头发开始了"，避免被零星杂点带偏
    const need = Math.max(2, Math.floor(w * 0.04))
    outer: for (let y = 0; y < h; y++) {
      let n = 0
      for (let x = 0; x < w; x += 2) {
        if (data[(y * w + x) * 4 + 3] > 40 && ++n >= need) {
          ratio = y / h
          break outer
        }
      }
    }
  }
  hairTopCache.set(cv, ratio)
  return ratio
}

export type BodyKind = 'ball' | 'mascot'

interface BodySpec {
  name: string
  /** 脸（或五官）中心在贴图里的位置 */
  headCx: number
  headCy: number
  /** 脸贴上去的宽度 */
  headW: number
  /** 帽子宽度 */
  hatW: number
}

const BODIES: Record<BodyKind, BodySpec> = {
  ball: { name: '小球', headCx: 160, headCy: 380, headW: 172, hatW: 242 },
  mascot: { name: '团子', headCx: 160, headCy: 278, headW: 154, hatW: 212 },
}

export const BODY_KINDS: { kind: BodyKind; name: string }[] =
  (Object.keys(BODIES) as BodyKind[]).map((k) => ({ kind: k, name: BODIES[k].name }))

/**
 * 团子角色 —— **本项目原创**，不是 mochi-tree 的美术资源。
 * 只是同一类"胖乎乎抱着手的小家伙"的设定，造型、配色、路径都是自己画的。
 * 肚皮和手臂用 clipPath 裁进身体轮廓，否则会溢到身体外面。
 */
const MASCOT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="1040" viewBox="0 0 320 520">
  <defs>
    <radialGradient id="mb" cx="38%" cy="26%" r="80%">
      <stop offset="0" stop-color="#ffd861"/><stop offset="0.55" stop-color="#f6c337"/><stop offset="1" stop-color="#dfa31f"/>
    </radialGradient>
    <radialGradient id="ml" cx="42%" cy="30%" r="74%">
      <stop offset="0" stop-color="#fdf2d2"/><stop offset="1" stop-color="#f4d99b"/>
    </radialGradient>
    <path id="ms" d="M160 190 C214 190 242 248 246 314 C252 406 236 492 160 504 C84 492 68 406 74 314 C78 248 106 190 160 190 Z"/>
    <clipPath id="mc"><use href="#ms"/></clipPath>
  </defs>
  <use href="#ms" fill="url(#mb)"/>
  <g clip-path="url(#mc)">
    <ellipse cx="160" cy="430" rx="74" ry="72" fill="url(#ml)"/>
    <path d="M104 344 C136 374 184 380 214 360" fill="none" stroke="#e3ab23" stroke-width="29" stroke-linecap="round"/>
    <path d="M216 340 C186 368 138 374 108 356" fill="none" stroke="#f7cc4e" stroke-width="26" stroke-linecap="round"/>
  </g>
  <ellipse cx="118" cy="246" rx="25" ry="33" fill="#fff" opacity="0.2"/>
</svg>`

/** 没有照片时才画的五官，有照片就被脸盖掉了 */
const MASCOT_FACE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="1040" viewBox="0 0 320 520">
  <ellipse cx="133" cy="266" rx="11" ry="13" fill="#33402c"/>
  <ellipse cx="187" cy="266" rx="11" ry="13" fill="#33402c"/>
  <path d="M146 298 Q160 309 174 298" fill="none" stroke="#33402c" stroke-width="6" stroke-linecap="round"/>
</svg>`

export async function buildOrnamentCanvas(
  style: HatStyle,
  face: HTMLCanvasElement | null,
  kind: BodyKind = 'ball',
): Promise<HTMLCanvasElement> {
  const spec = BODIES[kind]
  const cv = document.createElement('canvas')
  cv.width = TEX_W
  cv.height = TEX_H
  const ctx = cv.getContext('2d')!

  // ---- 身体 ----
  if (kind === 'mascot') {
    const body = await svgToImage(MASCOT_SVG)
    ctx.drawImage(body, 0, 0, TEX_W, TEX_H)
  } else if (!face) {
    // 小球版没有照片时就是一颗暖色的球
    const r = spec.headW / 2
    const g = ctx.createRadialGradient(
      spec.headCx - r * 0.3, spec.headCy - r * 0.36, r * 0.1, spec.headCx, spec.headCy, r,
    )
    g.addColorStop(0, '#fdf3e0')
    g.addColorStop(1, '#e0c49a')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(spec.headCx, spec.headCy, r, 0, Math.PI * 2)
    ctx.fill()
  }

  // ---- 脸 ----
  // 不管有没有照片，头部都按同一个方框占位，这样帽子的高度不会跳
  const headH = spec.headW / HEAD_ASPECT
  const headTop = spec.headCy - headH / 2
  /** 帽檐要对齐的那条线：有照片时是头发顶边，没照片时就是头框顶边 */
  let crownY = headTop

  if (face) {
    const aspect = face.width / face.height || 1
    const w = spec.headW
    const h = w / aspect
    const top = spec.headCy - h / 2
    ctx.drawImage(face, spec.headCx - w / 2, top, w, h)
    crownY = top + hairTopRatio(face) * h
  } else if (kind === 'mascot') {
    const f = await svgToImage(MASCOT_FACE_SVG)
    ctx.drawImage(f, 0, 0, TEX_W, TEX_H)
  }

  // ---- 帽子 ----
  const hat = await svgToImage(style.svg)
  const hatH = spec.hatW * (hat.naturalHeight / hat.naturalWidth || 1)
  // 让帽檐底边压在头发顶边往下一点，看起来才是"戴着"而不是"悬着"
  const hatY = crownY + BRIM_OVERLAP * headH - hatH * BRIM_BOTTOM_RATIO
  ctx.drawImage(hat, spec.headCx - spec.hatW / 2, hatY, spec.hatW, hatH)

  return cv
}

export const ORNAMENT_ASPECT = TEX_W / TEX_H
