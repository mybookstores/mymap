# 上线部署指引（GitHub 私有仓库 + Vercel 静态托管）

站点是**纯静态导出**（`output: 'export'`），构建产物 894 个文件 / 61MB，不需要任何服务端。托管选 Vercel：接 GitHub 后每次 push 自动构建发布，免费额度对这个体量绰绰有余。

**构建不需要任何密钥。** R2 凭证只有 `scripts/migrate-images.mjs` 用，那是离线手动脚本、不在构建链路里；图片 URL 已经烘焙进入库的 `data/image-map.json`。所以 Vercel 上**不用配环境变量**。

已验证：干净克隆 → `npm ci` → `npm run build` 全绿，产物与本机一致（包括 `public/vendor/` 的 maplibre worker，由 `postinstall` 重新生成）。

---

## 一、推到 GitHub 私有仓库

需要先登录 `gh`（交互式，浏览器授权）：

```bash
gh auth login          # 选 GitHub.com → HTTPS → 浏览器登录
```

登录后建仓库并推送：

```bash
cd /Users/chenjingru101/mysoloproject/mymap
gh repo create mymap --private --source=. --remote=origin --push
```

没装 `gh` 也可以在网页建好空仓库，然后：

```bash
git remote add origin git@github.com:<你的用户名>/mymap.git
git push -u origin main
```

> 仓库设**私有**：`content/raw/` 下 266 篇攻略正文是从 Plonk It 等来源同步的，版权归属还没理清，不适合以源码形式公开。站点本身仍是公开访问的——两件事互不冲突。

## 二、部署到 Vercel

```bash
npx vercel login       # 交互式，选邮箱或 GitHub 登录
npx vercel --prod      # 首次会问几个问题，见下表
```

首次运行的提问怎么答：

| 提问 | 答 |
|---|---|
| Set up and deploy? | `y` |
| Which scope? | 你的个人账号 |
| Link to existing project? | `n` |
| Project name? | 回车用默认 `mymap` |
| In which directory is your code located? | `./` |
| Want to modify these settings? | **`n`** —— `vercel.json` 里已经写死了 build command / output directory |

也可以走网页：Vercel → Add New → Project → 导入刚才的 GitHub 仓库 → 其余保持默认（`vercel.json` 会被自动读取）→ Deploy。走网页的好处是顺带把 GitHub 集成也接上，之后 push 到 `main` 即自动重新部署。

部署完拿到的地址形如 `https://mymap-xxxx.vercel.app`。

## 三、`vercel.json` 里几个不能动的点

- **`"framework": null`** —— 最关键的一行。生产构建下 `next.config.ts` 把 `distDir` 设成了 `.next-build`，再由 `postbuild` 移成 `out/`。如果让 Vercel 按 Next.js 框架预设走，它会去找 `.next` 而扑空。声明成「无框架 + `outputDirectory: out`」按纯静态站发布才对。
- **`"trailingSlash": true`** —— 与 `next.config.ts` 保持一致，否则 `/guide/japan` → `/guide/japan/` 会多一跳重定向。
- **不设 `Referrer-Policy` 响应头** —— `app/layout.tsx` 的 `metadata.referrer = 'no-referrer'` 是为了图片回退语雀图床时绕防盗链特意设的，响应头会与之打架。

## 四、上线后可以做的（都不阻塞）

- **绑自定义域**。绑了之后有两件事顺带能做：给 `app/layout.tsx` 补 `metadataBase` + `openGraph`（分享卡片），加 `app/robots.ts` / `app/sitemap.ts`（收录）。
- **R2 换自定义域**。图片现在走 `pub-*.r2.dev`，官方明确说这个域是限速的、不建议生产用。换法：改 `.env.local` 的 `R2_PUBLIC_BASE`，跑 `npm run migrate:images -- --force` —— 它只重写 `data/image-map.json` 里的 URL（靠 HeadObject 确认对象已存在），不会重新上传 25k 张图。
- **每日自动同步**。加个 GitHub Actions 定时跑 `npm run sync && npm run index`，有 diff 就提交，Vercel 那边自动重新部署。
