---
title: Obsidian Shortcuts & Plugin Reference（常用快捷键与插件清单）
tags:
  - obsidian
  - workflow
  - productivity
  - reference
created: 2026-03-22
updated: 2026-11-26
platform: macOS / Linux
---

# Obsidian Shortcuts & Plugin Reference（常用快捷键与插件清单）

整理个人在主力笔记本与台式客制化键盘（[[Mechanical-Keyboard-Builds]]）上高频使用的 Obsidian 快捷键和精简插件组合。核心原则是**少装花哨主题插件、把原生快捷键练成肌肉记忆、保持纯 Markdown 可移植性**。之前与 [[Eve-Lin]] 交流 Web 工作台键盘交互时，也借鉴了不少命令面板优先的设计思路。

## 核心高频快捷键（macOS 为主，Linux 换 Ctrl）

| 快捷键 | 功能说明 | 使用频率与习惯备注 |
| --- | --- | --- |
| `Cmd + O` | Quick Switcher（快速打开笔记） | 最高频！尽量用标题关键词直接跳，少去左侧文件树里翻找 |
| `Cmd + P` | Command Palette（命令面板） | 不常用的操作（导出 PDF、重命名、切换阅读视图）全靠它搜 |
| `Cmd + Shift + F` | 全局全文搜索 | 配合 `path:Life/` 或 `tag:#coffee` 过滤语法秒定位 |
| `Cmd + E` | 切换编辑（Live Preview）/ 阅读视图 | 改完长表格或核对双链时切到阅读视图检查渲染效果 |
| `Cmd + Option + ← / →` | 历史浏览前进 / 后退 | 看双链跳走后一键退回刚才正在写的笔记，极其顺手 |
| `Cmd + K` | 插入 Markdown 外部链接 | 选中网址或文字直接套 `[label](url)` |
| `[[` | 插入内部双链 | 配合别名语法 `[[目标笔记|显示文本]]` 或标题锚点 `[[笔记#小节]]` |
| `Cmd + Shift + D` | 自定义：打开今日日记（Daily Note） | 每天早起第一件事记录当日杂项与待处理线索 |
| `Option + ↑ / ↓` | 自定义：整行上移 / 下移 | 调整列表顺序或表格行顺序神器，比剪切粘贴快十倍 |
| `Cmd + Enter` | 自定义：在当前光标处新开分屏打开链接 | 对照两篇笔记写总结时免去覆盖当前标签页 |

## 精简插件清单（只留真正提升效率的 7 个）

1. **Dataview**：用轻量查询块汇总不同目录下同一标签的记录（例如汇总所有豆子评分或跑鞋里程表），注意不要写太复杂的 JS 脚本影响移动端打开速度。
2. **Templater**：新建人物笔记（如 `People/`）、周报或品鉴记录时自动填充 YAML frontmatter 与创建日期。
3. **Calendar + Periodic Notes**：配合右侧边栏快速回溯某天日记和每周复盘，避免在文件夹里按日期翻找。
4. **QuickAdd**：绑定全局快捷键一键把临时想法、链接或读书摘录追加到指定收集箱笔记，不打断当前写作流。
5. **Linter**：保存笔记时自动规范 YAML 格式、补全标题前后空行、统一中英文空格排版（避免手工调格式）。
6. **Obsidian Git**（桌面端专用）：每 30 分钟自动 commit 并后台同步到私有仓库，配合 [[Home-NAS-Hardware-Spec]] 的本地备份形成双保险。
7. **Omnisearch**：在笔记超过两千篇后替代原生搜索，支持中文分词模糊匹配与权重排序。

## 写作与整理纪律

- **文件名尽量稳定**：跨目录引用优先使用清晰短文件名做双链（如 `[[发布清单]]`、`[[Alice-Chen]]`），避免频繁改名导致外部脚本引用失效。
- **拒绝过度装饰**：不装全屏动效或复杂卡片 CSS 片段，保证纯文本编辑器（VS Code / Vim）打开仓库也能无障碍阅读。
- **附件集中管理**：图片统一放进 `Attachments/` 子目录，截图命名带日期前缀，防止根目录堆满 `Pasted image xxxx.png`。
