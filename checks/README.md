# checks — 浏览器端回归套

这站的核心是一张会转的 3D 地球：动效时序、命中判定、6 套主题的运行时切换、
标注能不能真的画到屏幕上——全都是 `tsc` 和 `next build` 看不见的东西。
这些脚本就是补这一段，用 playwright-core 驱动本机 Chrome 对着真页面量。

已经靠它们抓到过三个**只在真浏览器里才成立**的 bug：

- 一个 ASCII 连字符（`特里斯坦-达库尼亚`）让 maplibre 去拉外部字形，一次证书错误
  连坐掉全部 237 个国名 → `lbl.mjs`
- 自转恢复延迟从 8s 收到 1s 后，「中国总览抽屉」那条不设选中态的路露出来，
  抽屉开着地球照转 → `rot.mjs` / `hint.mjs`
- globe 投影下地球外的太空也能 unproject 出真经纬度，点一下就开出 90° 开外
  那个国家的抽屉（1440×900 下 844/3149 个采样点中招）→ `hit.mjs`
- `?region=` 深链只在**线上**碎：MapView 走 `dynamic(ssr:false)`，512K 的 maplibre
  chunk 比 CDN 上的 guides-index.json 慢，`mapRef.current?.focusRegion()` 被 `?.`
  静静吞掉，抽屉照开、镜头不飞。本地 199 条断言全绿。现在按内容认出那份 chunk
  压 3 秒，把线上的到达顺序搬回本地 → `nav.mjs` 第 5 节

## 跑

```bash
npm run check                             # 全套，对着 127.0.0.1:8899（静态 out/）
npm run check -- https://your.site        # 全套，对着线上
node checks/hint.mjs                      # 单跑一个
node checks/hint.mjs http://localhost:3000 # 单跑一个，指定基地址
```

基地址优先级：命令行第一个参数 > `MYMAP_BASE` > 各脚本的默认值
（`devcheck.mjs` 默认 dev server 3000，其余默认静态 8899）。

浏览器：默认按 `CHROME_PATH` → macOS Chrome/Chromium/Edge → Linux 常见路径依次找
第一个存在的。都没有就报错并提示用 `CHROME_PATH` 指过去。
用 playwright-core 是为了不下载它自带那份 130MB 的 Chromium。

**必须在仓库根目录跑**：截图往 `shots/`（已 gitignore）写，路径是相对 CWD 的。

全套顺序跑，14 个脚本 337 条断言，8～10 分钟。不并行——大半脚本在量动效时序（起转等待 1s、
辉光呼吸 60ms、主题重绘 ~1s），几个 Chrome 一起抢 CPU 这些数就飘，假失败比省下的
时间贵。

## 静态站怎么起

```bash
npm run build
pkill -f "http.server 8899"                 # 必须先杀
cd out && python3 -m http.server 8899 --bind 127.0.0.1 &
```

两个坑都踩过：

- `postbuild` 是 `rm -rf out && mv .next-build out`，老的 8899 进程握着已经被删掉的
  inode，看起来还活着，返回的是上一版页面。每次构建后都得重起。
- **别在 `next dev` 活着的时候 `npm run build`**：会污染 dev 的 webpack chunk 缓存，
  dev 开始报 `Cannot find module './331.js'`。修法是 kill dev + `rm -rf .next` 再起。

## 各脚本

| 脚本 | 守什么 |
|---|---|
| `devcheck.mjs` | 页面打得开、`__map` 挂上、图层齐、无 console/page/request 错误 |
| `hit.mjs` | 点太空不开抽屉、不点亮、不冒 tooltip；点球面照旧命中，边圈没变死区 |
| `lbl.mjs` | 零外部字形请求；有攻略的国家世界视角显名、没攻略的放大才浮现 |
| `search.mjs` | 搜索十条路（普通国家 / 中国 / 省份 / 无面要素的 7 个 / 无结果 / 地区特征专题三段混排 / 特征维度行就地进筛选态 / 特征取值行只亮那一层且排在整维前面 / 专题跳文章）+ ⌘K ↑↓ Esc |
| `quiz.mjs` | `/quiz` 答满一轮：题图真解码、四选项含且仅含一个正确答案、答错给对正确答案、证据链接 href 对得上题库、localStorage 记分刷新后还在 |
| `meta.mjs` | `/meta` 特征反查：30 维导航在静态 HTML 里、每条证据的 slug/anchor 与产物一致且锚点真跳得中、`?d=`／`?c=`／`?v=` 与前进后退、只被参照过的地区直说「还没标注」；取值那一层（取值条截断了要写出截掉几个、收到取值上地区数真的变窄、认不出的取值退回整维）；首页筛选态（match 要素数、国名过滤、辉光退场、切主题不丢、差额如实写出）。「共同点最多的地区」（(维度,取值)→地区 在探针里独立复算一遍：跳过常识补录、中国↔自己的省份不算、上一节列过的不重复、截掉几个如实写出、点进去对方把它列回来）。判据全部现拉 `features.json` 和 geo 产物，不写死数 |
| `nav.mjs` | 文章页底部五样导航（「相似或容易混的地区」：关系标签、链接指到攻略或退回地图深链、截断条数如实写出；「共同点最多的地区」：取值个数 ≥2 且降序、取值名写出来、与上一节零重叠、撞不满两个取值就整节不出现）；`?region=` 深链四条路（含 maplibre chunk 迟到 3s 那条）；404 页；访问统计请求发出 |
| `anim.mjs` | 起转等待从挂载算起 ≈1s、按住不动不转、松手与滚轮误触后 1s 恢复 |
| `rot.mjs` | 自转三段状态机。**刻意不加 `?debug`**，拿不到 `__map`，纯比画面 sha1 |
| `hint.mjs` | 巡览辉光挑谁（高攻略、非中国、有且仅一个）、什么时候退场、reduced-motion 下不呼吸 |
| `live.mjs` | 运行时点切换器换主题，地图 paint 属性跟着走（和 `look.mjs` 走的是两套代码） |
| `look.mjs` | 6 套主题刷新后的静态观感、控件条对比度 ≥4.5:1、星野只在暗色出 |
| `persist.mjs` | 主题写进 localStorage、刷新后 14 帧采样无暗帧 |
| `lookm.mjs` | 390×844：控件条不被 home indicator 压住、热区 ≥44px、搜索列表与 `/guides`／文章页导航／`/quiz` 三阶段／`/meta` 维度视图、地区画像与「共同点最多」各行都不横向溢出 |

## 探针上的坑（都是真踩过的）

在这张图上做程序化断言，下面每一条都曾让某个脚本**假通过**或**假失败**：

1. **globe 投影下 `queryRenderedFeatures` 查 symbol 层恒返回空。** 要数标注就先
   `setProjection({type:'mercator'})`。
2. **全视口 `queryRenderedFeatures` 会随瓦片层级漏要素**：自转过 lng≈114 时返回数
   从 68 跳到 104，菲律宾就从结果里消失了（它明明画着、feature-state 也在）。
   要枚举 feature-state 得用 `querySourceFeatures` 再按 `f.id` 去重（620 条 / 237 国）。
   **但 `querySourceFeatures` 也只是「少漏一点」，不是「不漏」**：它只返回已加载瓦片
   里的要素，球面 zoom 1.6 只看得见半个地球。数「84 国里点亮了几个」时它给 73，
   刚加载完给 0，页面从头到尾都是对的。要数得准就别枚举地图，改成**脚本自己算 id
   全集**——拉 `countries.topo.json`（241 个 geometry 都带 `id`，照 MapView 的办法
   iso2 → 第一个 id）和 `china-provinces.geojson`（`adcode` 就是 promoteId），再逐个
   `getFeatureState`，与视口和自转到哪儿都无关（`meta.mjs` 就这么数的）。
3. **地球之外的像素照样 unproject 出真经纬度**，那儿查得到国家。判断「这是空处」
   不能用 `queryRenderedFeatures().length === 0`，要用 `project(unproject(pt))` 的往返
   偏移：球面上 0px，刚出边缘 10~30px，画面四角 160~537px。
4. **别写死屏幕坐标。** 地球一直在转：`(720,450)` 是中国，`(200,200)` 在 lng 120
   附近是埃及——两次都把「点空处」的测试悄悄变成了「开抽屉」的测试。要么
   `project()` 现算，要么 `reducedMotion: 'reduce'` 把地球冻住。
5. **`queryRenderedFeatures` 不看 `text-opacity`**：透明度 0 的标注照样在结果里
   （位置占了，只是没上色）。「看得见吗」只能量屏幕上的墨。
6. **量墨要量差，不能量绝对值。** 一个裁块里的高对比边缘本来就多（碎岛能到
   0.12、大块陆地 0.49），跟有没有字无关。所以拍「开」「关」两帧相减——
   差出来的只可能是那个东西。前提是地球必须静止，否则差出来的全是位移的海岸线。
7. **抽屉关掉后仍留在 DOM 里**（只是 translate 出视口），`isVisible()` 恒为 true。
   真状态在 `aria-hidden` / `inert` 上。
8. **`reducedMotion: 'reduce'` 是把地球冻住的开关**（`rotate()` 里 `stillMotion.matches`
   直接短路），需要可复算坐标的脚本都该开它。
9. **查符号前必须等瓦片沉降。** 定死 `waitForTimeout(3500)` 时同一份构建两次跑分别排下
   60 和 92 个标注位，采样国家整批换人——按名字跨两轮对齐的断言随机落空。
   要等 `areTilesLoaded()` 连续两次为真，再多给 1.2s 让排版跑完。
10. **采样点要躲开邻居的墨。** 72×22 的裁块以标注点为心，一个 5 字国名 10px 下就有
    50px 宽，61px 内的邻居会探进裁块。「无攻略的国家不显」那条曾被隔壁**有攻略**
    国家的字顶到 0.006 而假失败。绝对阈值之外再加一条相对断言（有字 > 3× 无字），
    比把阈值卡到 0.005 那种刀尖上的写法稳。
11. **本机 8899 把「到达顺序」这一整类 bug 屏蔽掉了。** 同一台机器上 JSON、chunk、
    geojson 都是零延迟，异步件之间谁先到全凭巧合，而线上是 CDN 秒回小 JSON、
    512K chunk 慢半拍。要测这类竞态只能自己造：`p.route()` 里 `route.fetch()` 拿到
    body、按内容认出目标 chunk（文件名带 hash，两边不一样）、`setTimeout` 压几秒
    再 `fulfill`。也因此，**线上跑一遍不是走过场**：第一次对着线上跑全套，本地
    全绿的 12 个脚本红了 3 个，一共揪出四件事——深链那 7 项（上面）、辉光退场被
    关在 500ms 节流里（本地恰好赶上、线上 RAF 被瓦片挤稀就露了）、`persist.mjs`
    在 `waitUntil:'commit'` 后 `document.body` 还不存在直接抛、以及线上的统计脚本
    被换成一段随机 hex 路径（本地 5 条线上 0 条）。
12. **图不是「选择器一出现就有像素」。** 题图放在限速的 r2.dev 公开域上，一张 50KB
    的 webp 也要 ~1s；`waitForSelector` 一过就量 `naturalWidth` 的话十题全是 0，而
    `curl` 那十个 URL 全是 200——一条会天天红的假失败。要在页面里挂 `load`/`error`
    等它真解码（`naturalWidth > 0` 时直接短路，图已在缓存里就不白等）。
13. **静态 HTML 里就有的选择器，不代表它的内容已经补齐。** `/quiz` 起始屏是 SSG 出来的，
    `[data-quiz="start"]` 立刻就能拿到，但「累计答过 N 题」那句要等 hydration 后的
    effect 读完 `localStorage` 才补上去。本地 chunk 秒到、恰好赶上，线上就是这条红的
    （312 题这版第二次对线上跑，13 个脚本只红了它）。等的是**那句话本身**出现，
    不是等容器出现。
