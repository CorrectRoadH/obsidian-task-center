# 宣传片源文件

每条短片只讲一件事，中英文共用同一份动画。

| 短片 | 讲什么 | README 位置 |
| --- | --- | --- |
| `plan-week`（17.5 秒） | 对 AI Agent 说一句话，它读完待办，合并重复项、归类、补上子任务，再把父任务整张排进周看板，个别子任务单独排期。右侧以 Claude Code 为例，标题与片尾不限定具体 Agent | 开头 |
| `meeting-notes`（13.2 秒） | 对 AI Agent 说一句话，它从会议记录里找出自己的待办，跳过别人负责的事，排进这一周，任务写回原会议记录 | 给 AI Agent 用的命令行 |
| `safe-notes`（9.5 秒） | 拖动改期、勾选完成时，笔记里只有对应字段变化 | 为什么选 Task Center |

| 文件 | 内容 |
| --- | --- |
| `<短片>.html` | 文案（`T.en` / `T.zh`）、时间轴、画面与配乐时间点 |
| `stage.css` / `stage.js` | 共用的样式、卡片、动画函数、标题与片尾，以及 70/30 分栏和右侧 Agent 窗口 |
| `audio.mjs` | 代码合成的配乐与音效 |
| `render.mjs` | 逐帧截图并编码 |

```bash
pnpm promo                                  # 全部短片，中英文
node promo/render.mjs safe-notes zh         # 只输出一条的中文版
node promo/render.mjs plan-week --at=3,8    # 只截指定秒数的静帧，用于检查
```

浏览器打开 `<短片>.html?lang=zh&play` 可实时预览。渲染需要 Chrome 与 `ffmpeg`，Chrome 不在 macOS 默认位置时设置 `CHROME_PATH`。

产物：README 引用的 `screenshots/<短片>.{en,zh}.gif`，以及带声音的 `promo/out/<短片>.{en,zh}.mp4`（不提交）。

片中的卡片文字、计数、笔记内容、字段顺序与命令返回取自插件在对应语言下的真实运行，命令返回有删减；Agent 的对话是编写的脚本。插件界面或 CLI 输出变化后，先实跑核对再改文案。

`node promo/render.mjs /path/to/film.html` 渲染其他项目的自包含短片：动画 WebP 写在该文件旁边，MP4 写到 `promo/out/`。需要 `img2webp`（`brew install webp`）。
