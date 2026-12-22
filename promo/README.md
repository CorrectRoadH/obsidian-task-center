# 宣传片源文件

一条 17.5 秒的短片：用户对 AI Agent 说一句话，它读完待办，合并重复项、把零散任务归到父任务下、补上缺的子任务，再排进左侧的 Task Center 周看板。画面右侧以 Claude Code 为例，标题与片尾不限定具体 Agent。中英文共用同一份动画。

| 文件 | 内容 |
| --- | --- |
| `index.html` | 文案（`T.en` / `T.zh`）、时间轴与画面。`render(t)` 只依赖时间，可单独画任意一帧 |
| `audio.mjs` | 代码合成的配乐与音效，时间点与 `index.html` 对应 |
| `render.mjs` | 逐帧截图并编码 |

```bash
pnpm promo                       # 中英文全部输出
node promo/render.mjs zh         # 只输出中文
node promo/render.mjs --at=3,8   # 只截指定秒数的静帧，用于检查
```

浏览器打开 `index.html?lang=zh&play` 可实时预览。渲染需要 Chrome 与 `ffmpeg`，Chrome 不在 macOS 默认位置时设置 `CHROME_PATH`。

产物：README 引用的 `screenshots/plan-week.{en,zh}.gif`，以及带声音的 `promo/out/plan-week.{en,zh}.mp4`（不提交）。

片中的卡片文字、字段顺序与命令返回取自插件在对应语言下的真实运行，命令返回有删减；Agent 的对话是编写的脚本。插件界面或 CLI 输出变化后，先实跑核对再改文案。
