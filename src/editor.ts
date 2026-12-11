import Konva from 'konva'
import { svgToImage, type HatStyle } from './hats'
import type { LoadedPhoto } from './loadImage'

/**
 * 画布编辑器。
 *
 * 坐标系设计（这是整个文件最关键的一点）：
 * stage 的逻辑坐标系以**照片像素**为单位，再用 stage.scale() 整体缩小到容器里显示。
 * 好处是帽子坐标天然就是导出图上的坐标，窗口缩放时也只改 scale、帽子不会跑位。
 * 代价是 Transformer 的手柄和照片阴影也会被一起缩小，所以要按 1/scale 反向补偿。
 *
 * 画布比照片四周各大出一圈 `bleed`（出血区）：
 * Konva 把所有东西都画在画布位图内，画布要是正好等于照片，帽子贴到上沿时
 * 旋转手柄就落在画布外、直接看不见也点不到。留出血区后手柄有地方待，
 * 而导出时把区域钉死在照片上，出血区不会进成品图。
 */
export class HatEditor {
  /**
   * 出血区在**屏幕上**的宽度（px）。旋转手柄在节点上方约 30px、手柄本身 11px，
   * 48 够它完整露出来还有余量。
   */
  private static readonly BLEED_SCREEN = 48

  private container: HTMLDivElement
  private stage: Konva.Stage
  private photoLayer: Konva.Layer
  private hatLayer: Konva.Layer
  private transformer: Konva.Transformer
  private photoNode: Konva.Image | null = null

  /** 逻辑坐标系尺寸，也就是最终导出分辨率 */
  private logicalW = 0
  private logicalH = 0
  /** 照片四周的出血区宽度（逻辑单位），导出时会被裁掉 */
  private bleed = 0
  /** 当前显示缩放比 */
  private viewScale = 1
  private addedCount = 0

  /** 选中状态变化时通知外部（用来 enable/disable「删除选中」按钮） */
  onSelectionChange: ((hasSelection: boolean) => void) | null = null

  constructor(container: HTMLDivElement) {
    this.container = container
    this.stage = new Konva.Stage({ container, width: 1, height: 1 })
    this.photoLayer = new Konva.Layer({ listening: false })
    this.hatLayer = new Konva.Layer()
    this.stage.add(this.photoLayer, this.hatLayer)

    this.transformer = new Konva.Transformer({
      keepRatio: true,
      // 只留四角：帽子不该被拉成扁的，边中点锚点纯属误触来源
      enabledAnchors: ['top-left', 'top-right', 'bottom-left', 'bottom-right'],
      // 以下尺寸单位都是**屏幕像素**，不随画布缩放变化（见 syncViewScale 的注释）
      anchorSize: 11,
      anchorStrokeWidth: 2,
      anchorCornerRadius: 3,
      borderStrokeWidth: 1.5,
      borderDash: [5, 5],
      rotateAnchorOffset: 30,
      // 颜色跟 DESIGN.md 对齐：全站唯一的强调色 Action Blue
      anchorStroke: '#0066cc',
      anchorFill: '#ffffff',
      borderStroke: '#0066cc',
      rotationSnaps: [0, 90, 180, 270],
      rotationSnapTolerance: 6,
    })
    this.hatLayer.add(this.transformer)

    // 点空白处（照片或舞台本身）取消选中
    this.stage.on('click', (e) => {
      if (e.target === this.stage || e.target === this.photoNode) this.deselect()
    })
  }

  get hasPhoto(): boolean {
    return this.photoNode !== null
  }

  get hatCount(): number {
    // 减掉 transformer 自己
    return this.hatLayer.getChildren().length - 1
  }

  /** 载入照片，重置所有帽子 */
  setPhoto(photo: LoadedPhoto): void {
    this.photoLayer.destroyChildren()
    this.clearHats()

    this.logicalW = photo.width
    this.logicalH = photo.height

    this.photoNode = new Konva.Image({
      image: photo.canvas,
      width: photo.width,
      height: photo.height,
      // 全站唯一的阴影，让照片"搁"在底色表面上。
      // 画在 Konva 里而不是 CSS 里，因为画布现在比照片大一圈，
      // CSS 阴影会描在出血区外沿而不是照片边缘。导出时会临时关掉。
      shadowColor: '#000000',
      shadowOpacity: 0.22,
    })
    this.photoLayer.add(this.photoNode)
    this.fit()
  }

  /**
   * 按容器大小重新适配显示比例。窗口 resize 时也调这个。
   *
   * 出血区要保证在**屏幕上**恒定是 BLEED_SCREEN 像素（否则大图缩得狠时出血区
   * 跟着缩没了，手柄照样点不到）。这里有个循环依赖：缩放比取决于含出血区的总尺寸，
   * 而出血区又 = 屏幕像素 / 缩放比。联立解开就是下面这两行：
   *   s·logicalW + 2·B = cw  →  s = (cw − 2B) / logicalW
   */
  fit(): void {
    if (!this.logicalW || !this.logicalH) return

    // 注意：clientWidth/clientHeight 是**含 padding** 的。
    // 直接拿来当可用空间，照片会铺满整个 padding 区、紧贴面板边缘。
    const cs = getComputedStyle(this.container)
    const padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight)
    const padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom)
    const cw = this.container.clientWidth - padX
    const ch = this.container.clientHeight - padY
    const B = HatEditor.BLEED_SCREEN
    if (cw <= B * 2 || ch <= B * 2) return

    // 上限 1：小图就按原始大小显示，放大只会变糊
    const s = Math.min((cw - 2 * B) / this.logicalW, (ch - 2 * B) / this.logicalH, 1)
    if (!(s > 0)) return
    this.viewScale = s
    // 取整：导出时要按这个值做 translate，小数会让照片错半个像素、变糊
    this.bleed = Math.round(B / s)

    const totalW = this.logicalW + 2 * this.bleed
    const totalH = this.logicalH + 2 * this.bleed
    this.photoNode?.position({ x: this.bleed, y: this.bleed })
    this.stage.size({ width: totalW * s, height: totalH * s })
    this.stage.scale({ x: s, y: s })
    this.syncViewScale()
  }

  /**
   * 照片阴影要按 1/scale 反向放大。
   *
   * ⚠️ Transformer **不需要**这个补偿，别顺手给它也乘上去。
   * 它内部用 getAbsoluteTransform() 工作在绝对（屏幕）坐标系里，anchorSize /
   * rotateAnchorOffset 这些本来就是屏幕像素。乘了 1/scale 的后果是手柄被放大
   * 3~4 倍、旋转手柄被顶到画布外面去 —— 看起来就像"旋转手柄不见了"。
   * 照片是普通节点，它的阴影会跟着图层缩放，所以这里才需要补偿。
   */
  private syncViewScale(): void {
    const k = 1 / this.viewScale
    // DESIGN.md 的产品阴影：rgba(0,0,0,.22) 3px 5px 30px
    this.photoNode?.shadowOffset({ x: 3 * k, y: 5 * k })
    this.photoNode?.shadowBlur(30 * k)
  }

  /** 在画面中央加一顶帽子并选中它 */
  async addHat(style: HatStyle): Promise<void> {
    const img = await svgToImage(style.svg)
    this.addSticker(img, img.naturalWidth, img.naturalHeight)
  }

  /**
   * 往画布上加一个可拖拽 / 缩放 / 旋转的贴纸。
   * 帽子和抠出来的人脸都走这里 —— 对编辑器来说它们没有区别。
   */
  addSticker(image: CanvasImageSource, naturalW: number, naturalH: number): void {
    // 默认尺寸取短边的 35%：对大头照偏大、对合照偏小，但用户马上就会自己调
    const base = Math.min(this.logicalW, this.logicalH) * 0.35
    const aspect = naturalW / naturalH || 1
    const w = base * aspect
    const h = base

    // 连续添加时稍微错开，否则后一个会完全盖住前一个，看起来像没加上
    const offset = (this.addedCount % 5) * base * 0.12
    this.addedCount++

    const node = new Konva.Image({
      image,
      width: w,
      height: h,
      // offsetX/Y 设为一半尺寸后，x/y 代表的就是**中心点**，旋转也会绕中心进行。
      // 坐标要加上 bleed：逻辑原点在出血区左上角，照片左上角在 (bleed, bleed)
      offsetX: w / 2,
      offsetY: h / 2,
      x: this.bleed + this.logicalW / 2 + offset,
      y: this.bleed + this.logicalH / 2 + offset,
      draggable: true,
    })

    node.on('click', () => this.select(node))
    node.on('dragstart', () => this.select(node))
    node.on('mouseenter', () => { this.container.style.cursor = 'move' })
    node.on('mouseleave', () => { this.container.style.cursor = 'default' })

    this.hatLayer.add(node)
    this.select(node)
  }

  private select(node: Konva.Node): void {
    node.moveToTop()
    this.transformer.moveToTop()
    this.transformer.nodes([node])
    this.onSelectionChange?.(true)
  }

  deselect(): void {
    this.transformer.nodes([])
    this.onSelectionChange?.(false)
  }

  deleteSelected(): void {
    const nodes = this.transformer.nodes()
    if (nodes.length === 0) return
    this.transformer.nodes([])
    nodes.forEach((n) => n.destroy())
    this.onSelectionChange?.(false)
  }

  clearHats(): void {
    this.transformer.nodes([])
    this.hatLayer.getChildren()
      .filter((n) => n !== this.transformer)
      .forEach((n) => n.destroy())
    this.addedCount = 0
    this.onSelectionChange?.(false)
  }

  /**
   * 导出合成图。
   *
   * 这里有三个坑，都靠"临时把 stage 还原成 1:1 再导出"一并解决：
   *
   * 1. 分辨率精度。stage 平时是缩放显示的（4096px 的照片可能只显示成 900px），
   *    用 pixelRatio = 1/viewScale 去反推，浮点来回换算会掉精度 —— 实测 4096 会
   *    变成 4095。还原成 1:1 后 pixelRatio 固定为 1，尺寸必然精确。
   *
   * 2. 导出范围。不显式指定 x/y/width/height 时，Konva 用 getClientRect() 算范围，
   *    而它会把**所有子节点**算进去。帽子一旦被拖进出血区或拖出照片，画布就会被
   *    撑大，导出的图比原图大一圈还带偏移。必须钉死在照片的矩形上。
   *
   * 3. 出血区和照片阴影不能进成品图。范围钉死在 (bleed, bleed) 起始就排除了出血区；
   *    阴影额外显式关掉，不依赖"它正好落在裁剪区外"这种巧合。
   *
   * 另外：改尺寸 → 导出 → 还原这一段必须全程同步（toCanvas 是同步的），
   * 中间不能 await，否则浏览器有机会把放大后的 stage 画出来，用户会看到闪一下。
   */
  async exportBlob(): Promise<Blob> {
    if (!this.photoNode) throw new Error('还没有照片')

    // 选中框是画在图层里的，不清掉会被一起渲染进导出的图片
    const selected = this.transformer.nodes()
    this.transformer.nodes([])

    const prevScale = this.stage.scaleX()
    const prevW = this.stage.width()
    const prevH = this.stage.height()

    let canvas: HTMLCanvasElement
    try {
      this.photoNode.shadowEnabled(false)
      this.stage.scale({ x: 1, y: 1 })
      this.stage.size({
        width: this.logicalW + 2 * this.bleed,
        height: this.logicalH + 2 * this.bleed,
      })
      canvas = this.stage.toCanvas({
        x: this.bleed,
        y: this.bleed,
        width: this.logicalW,
        height: this.logicalH,
        pixelRatio: 1,
      })
    } finally {
      // 同步还原，浏览器没有机会画出中间状态
      this.photoNode.shadowEnabled(true)
      this.stage.scale({ x: prevScale, y: prevScale })
      this.stage.size({ width: prevW, height: prevH })
      if (selected.length) this.transformer.nodes(selected)
    }

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/png'),
    )
    if (!blob) throw new Error('导出失败，图片可能太大了')
    return blob
  }
}
