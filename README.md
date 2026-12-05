# MyMap — 图寻攻略地图站

一个以交互式世界地图为入口的 GeoGuessr / 图寻地理识别攻略网站。用户可以在 3D 地球与 2D 平面地图之间切换，选择国家或中国省份，快速查看对应地区的识别要点，并进一步阅读完整攻略。

## 功能特性

- **交互式地图导航**：基于 MapLibre GL JS，支持 3D 地球与 2D 墨卡托平面投影切换。
- **国家与省份攻略入口**：点击有攻略的国家或中国省份，定位地图并打开地区攻略面板。
- **攻略速览与全文阅读**：展示地区攻略摘要、Meta 信息和目录，并支持进入完整攻略页面。
- **地区与专题索引**：提供攻略列表、专题内容页，支持按地区或主题浏览。
- **全文搜索**：集成 Pagefind 静态搜索索引，支持站内攻略检索。
- **文章阅读体验**：支持 Markdown 内容渲染、目录导航和图片查看。
- **地图筛选与深链接**：支持通过 URL 参数定位地图地区及特征筛选结果，方便分享。
- **响应式界面**：适配桌面和移动设备。

## 技术栈

| 类别 | 技术 |
|---|---|
| Web 框架 | Next.js 15 |
| UI | React 19、TypeScript |
| 地图 | MapLibre GL JS 6 |
| 地理数据 | GeoJSON、TopoJSON |
| 样式 | Tailwind CSS 4 |
| 内容渲染 | react-markdown、remark-gfm、rehype-raw |
| 搜索 | Pagefind |
| 数据处理 | Node.js、Sharp |
| 图片存储迁移 | Cloudflare R2 |
| 部署 | Vercel / 静态站点托管 |

## 本地开发

### 环境要求

- Node.js 22+
- npm

### 安装与启动

```bash
git clone https://github.com/mybookstores/mymap.git
cd mymap

npm ci
npm run dev
```

启动后访问：

```text
http://localhost:3000
```

### 常用命令

```bash
npm run dev       # 启动开发服务器
npm run build     # 构建静态网站
npm run check     # 运行自动化检查
npm run sync      # 同步攻略内容并更新索引
npm run geo       # 生成地理数据
npm run index     # 生成攻略索引
npm run features  # 生成特征维度数据
```

生产构建会先生成地理数据、攻略索引和特征维度数据，再执行 Next.js 静态导出及 Pagefind 搜索索引生成。

## 项目结构

```text
mymap/
├── app/                 # Next.js 页面与路由
│   ├── page.tsx         # 地图首页
│   ├── guide/           # 单篇攻略页面
│   ├── guides/          # 地区攻略索引
│   ├── topics/          # 专题内容
│   ├── quiz/            # 测验页面
│   └── meta/            # Meta 特征浏览页面
├── components/          # 地图及业务组件
├── content/             # Markdown 攻略内容
├── data/                # 数据与映射文件
├── public/              # 静态资源及地图数据
├── scripts/             # 数据同步与构建脚本
├── checks/              # 自动化检查
├── DEPLOY.md            # 部署说明
├── PLAN.md              # 项目设计方案
└── package.json
```

## 部署

项目采用 Next.js 静态导出模式，构建产物输出到 `out/` 目录。

支持部署到 Vercel 或其他静态文件托管平台。

详细部署步骤请参考 [DEPLOY.md](./DEPLOY.md)。

## Cloudflare R2 图片迁移

项目提供可选的 Cloudflare R2 图片迁移方案，用于将外部图片迁移至自有对象存储。

正常开发和构建不需要 R2 凭证。执行图片迁移时，请参考 [R2-SETUP.md](./R2-SETUP.md)，并妥善保管本地环境变量，不要提交密钥。

## 内容与版权

项目包含地理识别攻略及相关图片内容。转载、再分发或用于商业用途前，请确认原始内容、译文及图片的授权范围，并保留必要的来源和作者信息。

## 反馈与贡献

欢迎通过 GitHub Issues 反馈问题、提出建议，或提交 Pull Request。

---

**Repository:** https://github.com/mybookstores/mymap
