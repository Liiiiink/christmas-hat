/**
 * 帽子素材。
 *
 * 全部用内联 SVG 手绘，不依赖外部图片：零版权风险、零网络请求、体积极小，
 * 而且颜色可以随时调。后续想要写实风格的 PNG 素材，直接往 HAT_STYLES 里加一项、
 * 把 svg 换成 <image> 引用即可，调用方不用改。
 *
 * 两个设计约定：
 * 1. 统一 viewBox "0 0 200 200"，但 width/height 给到 800 —— 导出时整张图会按原图
 *    分辨率放大（pixelRatio 可能到 4 倍以上），intrinsic 尺寸太小会被浏览器光栅化成糊的。
 * 2. 白色部件（帽檐、绒球）一律带一圈浅灰描边。否则放在浅色/白色背景的照片上会直接消失。
 */

export interface HatStyle {
  id: string
  /** 按钮上显示的名字 */
  name: string
  svg: string
}

const WHITE = '#fcfcfd'
const WHITE_EDGE = '#dcdce4'

/** 包一层 svg 根元素，统一尺寸和 viewBox */
function wrap(body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 200 200">${body}</svg>`
}

/** 经典圣诞帽：帽尖向右垂下，白帽檐 + 绒球 */
const classic = wrap(`
  <path d="M28 150 C40 95 80 58 140 52 C168 49 180 68 166 82 C150 104 146 128 172 150 Z"
        fill="#d8382f"/>
  <path d="M28 150 C40 95 80 58 140 52 C120 70 92 104 78 150 Z"
        fill="#e8574c" opacity="0.55"/>
  <rect x="16" y="140" width="168" height="46" rx="23"
        fill="${WHITE}" stroke="${WHITE_EDGE}" stroke-width="2"/>
  <circle cx="168" cy="62" r="26" fill="${WHITE}" stroke="${WHITE_EDGE}" stroke-width="2"/>
`)

/** 卡通圆润款：矮胖、正立，适合小朋友的照片 */
const cute = wrap(`
  <path d="M44 150 C48 86 68 44 100 42 C132 44 152 86 156 150 Z"
        fill="#e0463c"/>
  <path d="M44 150 C48 86 68 44 100 42 C86 62 74 104 70 150 Z"
        fill="#ee6358" opacity="0.5"/>
  <rect x="28" y="140" width="144" height="46" rx="23"
        fill="${WHITE}" stroke="${WHITE_EDGE}" stroke-width="2"/>
  <circle cx="100" cy="36" r="24" fill="${WHITE}" stroke="${WHITE_EDGE}" stroke-width="2"/>
`)

/** 长尖款：更高更斜，帽尖甩到右上角 */
const long = wrap(`
  <path d="M26 150 C34 78 86 36 142 40 C178 43 186 68 166 88 C148 106 148 130 168 150 Z"
        fill="#c7322a"/>
  <path d="M26 150 C34 78 86 36 142 40 C116 58 84 102 74 150 Z"
        fill="#e05145" opacity="0.5"/>
  <rect x="16" y="140" width="168" height="46" rx="23"
        fill="${WHITE}" stroke="${WHITE_EDGE}" stroke-width="2"/>
  <circle cx="170" cy="80" r="24" fill="${WHITE}" stroke="${WHITE_EDGE}" stroke-width="2"/>
`)

/** 绿色精灵帽：换个配色，绒球改成金色小铃铛 */
const elf = wrap(`
  <path d="M28 150 C36 80 84 40 140 44 C174 47 182 70 164 90 C148 108 148 132 166 150 Z"
        fill="#2f8a4e"/>
  <path d="M28 150 C36 80 84 40 140 44 C116 60 86 104 76 150 Z"
        fill="#45a868" opacity="0.5"/>
  <rect x="16" y="140" width="168" height="46" rx="23"
        fill="${WHITE}" stroke="${WHITE_EDGE}" stroke-width="2"/>
  <circle cx="168" cy="84" r="21" fill="#f0b429" stroke="#c98a12" stroke-width="2"/>
  <circle cx="162" cy="78" r="6" fill="#fde2a0" opacity="0.8"/>
`)

/** 针织毛线帽：带翻边和针织纹理 */
const beanie = wrap(`
  <path d="M42 148 C42 88 66 56 100 56 C134 56 158 88 158 148 Z"
        fill="#3466c4"/>
  <g stroke="#2a52a0" stroke-width="3" stroke-linecap="round" opacity="0.6">
    <path d="M72 62 C66 92 64 120 64 148"/>
    <path d="M100 56 C100 90 100 118 100 148"/>
    <path d="M128 62 C134 92 136 120 136 148"/>
  </g>
  <rect x="30" y="138" width="140" height="48" rx="16"
        fill="#eef1f8" stroke="${WHITE_EDGE}" stroke-width="2"/>
  <g stroke="#ccd5e8" stroke-width="3" stroke-linecap="round">
    <path d="M50 146 L50 178"/><path d="M70 146 L70 178"/><path d="M90 146 L90 178"/>
    <path d="M110 146 L110 178"/><path d="M130 146 L130 178"/><path d="M150 146 L150 178"/>
  </g>
  <circle cx="100" cy="46" r="26" fill="#eef1f8" stroke="${WHITE_EDGE}" stroke-width="2"/>
`)

/** 驯鹿角：没有帽檐，直接扣在头顶 */
const antlers = wrap(`
  <g fill="none" stroke="#8a5a2b" stroke-width="13" stroke-linecap="round" stroke-linejoin="round">
    <path d="M88 178 C76 150 64 130 58 98"/>
    <path d="M70 140 C58 130 46 126 32 128"/>
    <path d="M62 116 C52 106 42 102 30 102"/>
    <path d="M112 178 C124 150 136 130 142 98"/>
    <path d="M130 140 C142 130 154 126 168 128"/>
    <path d="M138 116 C148 106 158 102 170 102"/>
  </g>
  <g fill="none" stroke="#a8743c" stroke-width="5" stroke-linecap="round" opacity="0.7">
    <path d="M88 174 C77 148 66 129 60 100"/>
    <path d="M112 174 C123 148 134 129 140 100"/>
  </g>
`)

export const HAT_STYLES: HatStyle[] = [
  { id: 'classic', name: '经典款', svg: classic },
  { id: 'cute', name: '圆润款', svg: cute },
  { id: 'long', name: '长尖款', svg: long },
  { id: 'elf', name: '精灵帽', svg: elf },
  { id: 'beanie', name: '毛线帽', svg: beanie },
  { id: 'antlers', name: '鹿角', svg: antlers },
]

/**
 * 把 SVG 字符串转成可以喂给 Konva 的 <img>。
 *
 * 用 blob URL 而不是 data URI：避免中文/特殊字符的编码问题。blob 是同源的，
 * 不会污染 canvas，导出时能正常 toBlob()。
 */
export function svgToImage(svg: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
    const img = new Image()
    img.onload = () => {
      // 已经解码完成，位图在内存里，可以安全回收 URL
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('帽子素材加载失败'))
    }
    img.src = url
  })
}
