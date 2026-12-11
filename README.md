# 🎅 圣诞帽

上传照片，给人物戴上圣诞帽，一键下载。

**照片全程在浏览器本地处理，不会上传到任何服务器。**

### 👉 直接打开就能用：https://liiiiink.github.io/christmas-hat/

| 页面 | 做什么 |
|---|---|
| [圣诞帽](https://liiiiink.github.io/christmas-hat/) | 给照片戴帽子 / 贴脸，导出原分辨率 PNG |
| [圣诞树](https://liiiiink.github.io/christmas-hat/tree.html) | 一棵挂满帽子的 3D 树，48 个挂件都能变成你 |
| [抠脸原型](https://liiiiink.github.io/christmas-hat/cutout.html) | 调参用的实验台 |

不用注册、不用安装，桌面浏览器打开即可。

## 功能

- 点击 / 拖拽 / 粘贴（⌘V）三种方式上传照片
- 6 款帽子：经典款、圆润款、长尖款、精灵帽、毛线帽、鹿角
- **「我的脸」**：再传一张照片，自动抠出人脸当贴纸用 —— 和帽子一样可以拖拽缩放旋转
- 一张图可以加任意多顶帽子/多张脸，合照也能用
- 拖动移动、拖四角等比缩放、顶部手柄旋转，旋转到 0/90/180/270 度会吸附
- 导出 PNG，**保持原图分辨率**（最长边超过 4096px 会等比缩小）

仅适配桌面端浏览器。

## 开发

```bash
npm install
npm run dev        # 本地开发
npm run build      # 构建到 dist/
npm run preview    # 预览构建产物
```

## 部署

推送到 `main` 分支会自动通过 GitHub Actions 部署到 GitHub Pages。

首次部署前需要在仓库里改一个设置：
**Settings → Pages → Source 选 `GitHub Actions`**（不是旧的 branch 模式，因为现在需要构建步骤）。

## 视觉规范

`DESIGN.md` 是这个项目的设计系统，取自 [VoltAgent/awesome-design-md](https://github.com/VoltAgent/awesome-design-md) 收录的 Apple 规范。
改 UI 之前先读它，按里面的色彩、字体、间距、组件规则来，别自己加 token。

几条会被破坏的硬约束：

- **只有一个强调色** Action Blue `#0066cc`。所有"可点击"信号都用它，不引入第二个品牌色。
  圣诞红绿全部由帽子素材承担 —— 这正是这套语言要的「UI 后退，让照片说话」。
- **全站只有一处阴影**，且只打在照片上。卡片、按钮、文字一律无阴影，层次靠底色切换（白 ↔ `#f5f5f7`）。
- 正文 17px 不是 16px；标题字距收负。字重阶梯是 300 / 400 / 600 / 700，**没有 500**。
- 按下态统一 `transform: scale(0.95)`。不用装饰性渐变。

## 🎄 圣诞树（tree.html）

一棵挂满圣诞帽的 3D 树。拖动转视角、滚轮缩放、**点挂件捏一下**、「来个人浪」让 48 个挂件绕树依次弹一遍。
上传头像后，每个挂件都变成**戴着帽子的你**。

> 灵感来自 [xjsbx8/mochi-tree](https://github.com/xjsbx8/mochi-tree)（MIT）。
> **本页为独立实现**，没有使用其代码与美术资源 —— 挂件用的是本项目自己的 SVG 帽子。
> 只保留了「树 + 挂件 + 捏一下 + 人浪」，原作的开场动画、音效、配色坞、手势控制等都没做。

**挂件有两种造型**，面板上随时切换：

| 造型 | 样子 |
|---|---|
| **小球** | 一颗暖色的球戴着帽子，干净简洁 |
| **团子** | 胖乎乎抱着手的黄色小家伙，传了照片就是**它长着你的脸** |

> 团子是**本项目原创的角色**，不是 mochi-tree 的美术资源 ——
> 只是同一类"抱着手的小家伙"的设定，造型、配色、SVG 路径都是自己画的。

**帽子怎么戴正**：不能拿抠图的裁剪框顶边当头顶 —— 抠脸时向上多留了 0.7 倍人脸高给头发，
但真正占掉多少完全看发型，寸头和长发能差几十像素。按框顶放帽子，帽檐就会**悬在头发上方**，
露出底下的身体颜色。所以改成**扫描透明通道找头发真正的顶边**，再把帽檐压上去。

**几个坑**：

| 坑 | 症状 |
|---|---|
| 挂件用 `THREE.Sprite`（永远正对镜头） | 原作用 9 帧转台贴图，转到侧面要靠眼睛坐标表做透视压缩才不穿帮。平面挂件 billboard 之后根本不存在侧面，整个问题消失 |
| `renderer.setSize(w, h, false)` | 第三个参数 `updateStyle=false` 会让 canvas 只设 width/height 属性、没有 CSS 尺寸，于是按设备像素数当 CSS 像素铺开，画面放大数倍、树跑到视口外 |
| 人浪的时间基准 | `performance.now()` 和 `THREE.Clock` 是两套时钟，混用会让整个人浪瞬间全触发 |
| `clock.getDelta()` + `getElapsedTime()` | 同一帧里两个都调，第二个拿到的 delta 几乎是 0。取 `clock.elapsedTime` 属性即可 |

## 抠脸原型（实验）

`cutout.html` 是一个独立的实验页，验证"把人脸从照片里抠出来"这件事做不做得了。
最终目标是把抠出来的脸贴到 [mochi-tree](https://github.com/xjsbx8/mochi-tree) 那种 3D 圣诞树的角色上。

**做法**：FaceDetector（BlazeFace，224KB）定位人脸 → 按比例扩成头部框 →
**先裁出头部再做人像分割**（selfie_segmenter，244KB）→ 用置信度蒙版当 alpha 合成透明 PNG。

先裁再分割是质量关键：分割模型内部固定跑 256×256，直接喂整张大图，那点分辨率要摊给整个画面，
分到头上只剩十几个像素。先裁等于把分辨率全用在头上。

**三个坑**（都写在 `src/faceCutout.ts` 的注释里）：

| 坑 | 症状 |
|---|---|
| MediaPipe vision 任务**必须有 WebGL**，和 `delegate: 'CPU'` 无关 | 底层报 `emscripten_webgl_create_context() returned error 0`，冒到上层是一句看不懂的 `Cannot read properties of undefined (reading 'activeTexture')` |
| `createFromOptions({delegate:'GPU'})` 在 GPU 不可用时**照样返回成功** | 真正的失败发生在第一次推理时，所以"创建时 try/catch 降级"是无效的 |
| `selfie_segmenter` 是**单类别**模型，`confidenceMasks` 只有 1 张 | 按 `[背景, 人像]` 去取 `[1]` 会拿到 undefined。当时写成 `continue` 跳过，结果是"没报错、没结果、还错报成没检测到人脸" |

## 实现说明

几个容易踩坑的地方，都在代码注释里写了原因：

| 位置 | 说明 |
|---|---|
| `vite.config.ts` | `base: './'` 用相对路径。写死 `/christmas-hat/` 的话换平台（比如 itch.io）资源会全部 404 |
| `src/loadImage.ts` | **不做**任何手动 EXIF 旋转。现代浏览器的 `createImageBitmap` 已经自动按 EXIF 摆正，再转一次会让横拍的照片歪掉 |
| `src/editor.ts` | stage 的逻辑坐标系以照片像素为单位，显示时整体 scale。好处是帽子坐标天然等于导出坐标，窗口缩放也不会让帽子跑位 |
| `src/editor.ts` 出血区 | 画布比照片四周各大出 48px。Konva 把所有东西都画在画布位图内，画布要是正好等于照片，帽子贴到上沿时旋转手柄就落在画布外、看不见也点不到 |
| `src/editor.ts` `syncViewScale()` | **Transformer 的尺寸单位是屏幕像素，不要做 1/scale 补偿。** 它内部用 `getAbsoluteTransform()` 工作在绝对坐标系。补偿过会让手柄放大 3~4 倍、旋转手柄被顶出画布 —— 表现为"旋转手柄不见了"。照片阴影是普通节点，反而需要补偿 |
| `src/editor.ts` `fit()` | `clientWidth/clientHeight` 是**含 padding** 的，直接当可用空间会让照片紧贴面板边缘 |
| `src/editor.ts` `exportBlob()` | 导出时同步把 stage 还原成 1:1，并显式指定导出区域。既保证分辨率精确，也排除出血区、以及被拖出照片的帽子把 `getClientRect()` 撑大 |
| `src/exportImage.ts` | `<a>` 必须先挂到 DOM 再 click；`revokeObjectURL` 要延迟，立刻回收会和浏览器的异步下载抢时序 |

帽子素材是内联手绘 SVG（`src/hats.ts`），不依赖外部图片：零版权风险、零网络请求，颜色随时可改。
白色部件都带一圈浅灰描边，否则放在白色背景的照片上会直接消失。

## 后续可做

- 人脸自动识别戴帽（MediaPipe `tasks-vision`，BlazeFace 模型约 230KB，可按需加载）
- 加文字祝福 / 圣诞边框
- 移动端适配（需要补多指手势和 Web Share API 保存到相册）
- 撤销 / 重做
