# Cloudflare R2 开通指引（图片迁移）

全站正文 **24,970 张唯一图片**直链语雀 CDN（`cdn.nlark.com`），靠 `referrerPolicy="no-referrer"` 绕防盗链才能显示——命门捏在第三方手里，对方随时可能封链、限速或换策略。这份文档是把图搬到自有 Cloudflare R2 的开通步骤。

**当前状态**：迁移脚本、映射机制、构建期替换都已就绪并验证过（小样本 dry-run 通过），`data/image-map.json` 是空表，因此**全站行为与迁移前完全一致**（所有图仍走语雀）。你按下面开通并回填凭证后，跑一次迁移脚本即可。

---

## 一、开通步骤

### 1. 建 bucket

Cloudflare 控制台 → **R2 Object Storage** → 首次进入按提示开通（需要绑卡，但见文末「费用」，本项目大概率落在免费额度内）。

**Create bucket**：

| 项 | 填 |
|---|---|
| Bucket name | `mymap-images`（自定，和 `.env.local` 里的 `R2_BUCKET` 一致即可） |
| Location | **Automatic** |
| Jurisdiction | **不选**（选了会锁定数据驻留区域，本项目不需要） |
| Default storage class | Standard |

### 2. 记下 Account ID

R2 概览页右侧就有，或直接看控制台 URL：`dash.cloudflare.com/<这串 32 位十六进制>/r2/...`。

脚本用它拼 S3 endpoint：`https://<ACCOUNT_ID>.r2.cloudflarestorage.com`。

### 3. 建 API Token

R2 页面右上 **Manage R2 API Tokens** → **Create API token**：

- Token name：随意，如 `mymap-migrate`
- Permissions：**Object Read & Write**（不要给 Admin）
- Specify bucket(s)：**只勾 `mymap-images`**（最小权限，泄露了也只影响这一个桶）
- TTL：可留 forever，或设 30 天（迁移是一次性的，跑完可以直接删 token）

创建后页面会给出 **Access Key ID** 和 **Secret Access Key**。⚠️ **Secret 只显示这一次**，关掉就看不到了，错过只能重建。

### 4. 开公开读

R2 桶默认私有，直接用 S3 endpoint 是访问不到的。二选一：

**A. 自定义域（生产用这个）**
桶 → **Settings** → **Public access** → **Custom Domains** → **Connect Domain** → 填一个你托管在 Cloudflare 的子域，如 `img.你的域名.com`。DNS 记录 Cloudflare 会自动加。
好处：走 Cloudflare CDN 缓存、**不限速**、可自己配缓存规则。

**B. r2.dev 子域（仅验证用）**
同一处 → **Allow Access** 开启 `r2.dev` 子域，得到 `https://pub-xxxxxxxx.r2.dev`。
⚠️ 官方明确说明这个域**有速率限制、不适合生产**，只建议拿来试跑几十张验证链路。

选定的地址填进 `.env.local` 的 `R2_PUBLIC_BASE`（不带结尾斜杠）。

> **这个值会被写死进 `data/image-map.json` 并跟着构建产物上线**。先用 r2.dev 试跑、之后换自定义域的话，需要重跑迁移（脚本靠 HeadObject 判定对象已存在，不会重复上传，只是改写表里的 URL 前缀），所以能直接定自定义域就别绕路。

### 5. 填 `.env.local`

```bash
cp .env.example .env.local
# 编辑填入上面四个值 + R2_PUBLIC_BASE
```

`.gitignore` 已忽略 `.env*`（`.env.example` 除外），**凭证不会入库**。

### 6. 不需要做的事

- **CORS 不用配**。`<img src>` 加载图片不受 CORS 约束；上传走服务端 S3 API，也不经过浏览器。
- **不用配 Cache-Control**。迁移脚本上传时已带 `public, max-age=31536000, immutable`（对象 key 含语雀的时间戳+UUID，内容永不变，可以放心长缓存）。

---

## 二、跑迁移

```bash
# 0) 无凭证也能跑：验证下载→转码→算 key 链路，不建客户端、不上传、不写表
npm run migrate:images -- --dry-run --limit 20

# 1) 填好凭证后，先小样本真上传，去 R2 控制台确认对象出现、公开地址能打开
npm run migrate:images -- --limit 20

# 2) 全量。24,970 张，按 12 并发估算约 1-2 小时，取决于带宽
npm run migrate:images

# 3) 提交映射表
git add data/image-map.json && git commit -m "chore: 图片迁移 R2 映射表"
npm run build   # 产物里的图片链接即变为 R2
```

**中断了直接重跑**——脚本是幂等的：已在表里的图跳过；表丢了还有 `HeadObject` 兜底（对象已存在就只补写表、不重传）。每 200 张增量落盘一次，跑一半崩了也不用从头来。

**部分失败不影响上线**：只有确认上传成功的图才写进表，失败的图查不到映射 → 渲染时原样回退语雀原链。所以迁移到一半就发布也完全没问题。

常用参数：

| 参数 | 作用 |
|---|---|
| `--dry-run` | 只下载+转码+算 key，不建客户端、不上传、不写表 |
| `--limit N` | 只处理前 N 张 |
| `--match SUBSTR` | 只处理 URL 含该子串的图（如 `--match x-oss-process` 取水印图样本） |
| `--concurrency N` | 并发数，默认 12 |
| `--force` | 忽略已有映射全部重跑（换 `R2_PUBLIC_BASE` 时用） |

---

## 三、脚本都做了什么

- **只迁语雀**。另外 30 处 squarespace / googleusercontent 外链是别人的图床，不碰。
- **保真优先的转码**。png/jpeg/webp 转 webp、gif 转动图 webp、svg 原样不栅格化；png 额外试一遍**无损** webp（本站大量是界面/地图截图，路牌车牌的细节就是内容本身）；**任何候选都不比原图小就留原图**（实测小 png 有损后反而胀一倍）；sharp 报错也留原图。小样本实测约省 35-55%。
- **带 `?x-oss-process` 的图按处理后那张入库**。那段 query 决定裁剪/缩放/水印，换成原图会让构图和尺寸都变样。key 里掺 8 位 query 哈希区分——实测有 50 组「同一张原图被带水印和不带水印各引用一次」，不区分就会互相覆盖。脚本在联网前会先全量查一遍 key 冲突，撞了当场退出。
- **原文不改**。`content/raw/*.md` 保持与语雀同步的原样，替换发生在构建期（`components/ArticleRenderer.tsx` 正文图 + `scripts/build-index.mjs` 抽屉首图，共用 `lib/image-map.mjs` 一套规则）。下次 `npm run sync` 拉新文档不受影响，新图下次跑迁移时自动补上。
- **映射表不进客户端包**。`ArticleRenderer` 是 Server Component，查表在构建期完成——**给它加 `'use client'` 会把整张表打进浏览器 bundle**，改动时注意。

---

## 四、费用

R2 免费额度：**10 GB 存储 / 月**、Class A 操作（写）100 万次/月、Class B（读）1000 万次/月，**出站流量永久免费**（这是 R2 相对 S3 的核心优势）。

本项目估算：24,970 次 PutObject 远低于 100 万；按小样本转码后的均值外推，总存储约 **3 GB 上下**，在 10 GB 免费额度内。超出部分约 $0.015/GB/月。

建议顺手在 Cloudflare 控制台设个 billing alert（**Manage Account → Billing → Notifications**），金额设 $1 即可，纯粹用来兜底防呆。
