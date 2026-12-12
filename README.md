# RiNG Monitor · MyGO!!!!! Night Live (Komari Theme)

面向 [Komari Monitor](https://github.com/komari-monitor/komari) 的 **BanG Dream! It's MyGO!!!!!** 主题皮肤（零第三方依赖、纯原生 HTML/CSS/JS）。

![Hero Preview](out/01-hero-dark.png)

![Cards & Live Probes](out/02-cards-live-probes.png)

## 特性亮点

- **4K 超采样雨夜舞台**：内置 `3840×2197` 4K WebP 高清底图（含 JPEG 兼容回退），支持本地上传 / URL / 拖拽自由更换背景，默认无错位叠加动画。
- **紧凑首屏 + 2K/4K 超宽屏适配**：内容区优雅收敛至 `1560px` 居中对齐，首屏直达核心节点卡片与三网探针，页脚自动贴底不遮挡画面。
- **极致丝滑交互**：全页仅保留 2 个轻量毛玻璃合成层，1000Hz 鼠标悬停 rAF 节流 + 原地 DOM 复用，零周期性重建掉帧；点击与滚动响应低至 `<1ms`。
- **三网 20 段实时脉冲探针**：自动兼容 Komari 降序 Ping 记录，悬停精确显示采样时间、延迟与丢包率。
- **8 套官方角色应援配色 × 深浅双模式**：严格校准 BanG Dream! 官方应援色（迷途夜色 / MyGO!!!!! / 高松燈 / 千早愛音 / 要楽奈 / 長崎そよ / 椎名立希 / 豊川祥子），浅色模式自带高对比专属色阶。
- **完整功能**：节点详情页 4 格实时仪表摘要 + 交互历史曲线（按需懒加载 `charts.js`）、顶栏与页脚「管理后台」直达入口、WebSocket 断线重连提示、置顶收藏、一键复制 SSH、离线台词彩蛋、`Z` 壁纸纯享模式、五声音阶拨弦音效。

## 安装方式

### 方式一：Komari 后台上传（推荐）

1. 前往本仓库右侧 **[Releases](../../releases)** 下载最新的 `MyGO_Komari_Skin_v2.2.0.zip`。
2. 打开 Komari 管理后台 → **主题** → 上传该 ZIP 并启用即可。

### 方式二：服务器命令行解压

```bash
mkdir -p /opt/komari/data/theme/mygo
unzip MyGO_Komari_Skin_v2.2.0.zip -d /opt/komari/data/theme/mygo
```

## 本地预览与二次开发

```bash
# 启动本地 Mock 服务器（含 6 台模拟节点与 WebSocket 推送）
node build/mock-server.js 8899

# 打包主题 ZIP
python build/pack.py
```

## 快捷键

| 按键 | 功能 |
| --- | --- |
| `/` | 聚焦搜索框 |
| `Z` | 切换壁纸纯享模式 |
| `T` | 切换深色 / 浅色模式 |
| `R` | 手动刷新遥测数据 |
| `Esc` | 退出壁纸模式 / 关闭调优抽屉 |
