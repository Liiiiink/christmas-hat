/** 导出时的最长边上限。超大图（比如单反直出的 8000px）会把 canvas 撑爆，也没必要 */
const MAX_EDGE = 4096

export interface LoadedPhoto {
  /** 已按 EXIF 摆正、并限制在 MAX_EDGE 内的位图 */
  canvas: HTMLCanvasElement
  width: number
  height: number
  /** 原文件名（去掉扩展名），用来拼下载文件名 */
  baseName: string
}

/**
 * 读取用户选择的图片文件。
 *
 * ⚠️ 关于 EXIF 旋转：这里刻意**不做**任何手动旋转。
 * createImageBitmap 的 imageOrientation 默认就是 'from-image'，现代 Chrome / Firefox /
 * Safari 都会自己按 EXIF 把像素转正，拿到的 width/height 已经是转正后的值。
 * 网上 2020 年前那批"canvas 会忽略 EXIF，要手动转"的教程已经过时 ——
 * 照着做的结果是转两次：竖拍的照片看着对了，横拍的全歪。
 */
export async function loadPhoto(file: File): Promise<LoadedPhoto> {
  if (!file.type.startsWith('image/')) {
    throw new Error('这不是图片文件，换一个试试')
  }

  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error('图片读取失败，可能是格式不支持')
  }

  // 超过上限时等比缩小，缩完的尺寸就是最终导出分辨率
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('浏览器不支持 canvas')
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()

  const baseName = file.name.replace(/\.[^.]+$/, '') || 'photo'
  return { canvas, width, height, baseName }
}
