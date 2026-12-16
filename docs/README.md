# Obsidian Task Center 文档

Task Center 把散落在 Obsidian 笔记中的 Markdown 任务收拢为可规划的看板与桌面命令行，不建立独立数据库，也不改写用户的私有笔记格式。

## 产品 Spec

- [任务格式](feature/task-format/README.md)：Markdown 任务语法、双风味读写、继承与字节级保留规则。
- [任务工作台](feature/task-board/README.md)：看板布局、排期、父子任务树、视图自定义、快速新建、源 Markdown 编辑与移动端交互。
- [终端任务命令行](feature/task-cli/README.md)：面向脚本与 AI Agent 的 Obsidian 原生命令行查询、写入、复盘与视图管理。

## 项目规则与架构

- [领域概念](concepts.md)：全局统一使用的领域术语定义。
- [界面与产品品味](taste.md)：跨功能的共同判断标准。
- [写作规则](writing.md)：Spec 文档的长度与用词约束。
- [系统架构](architecture.md)：跨功能的数据流与模块边界。
- [视图查询 DSL](dsl/zh.md)：视图布局与区域过滤条件的序列化规范。
- [工程发版](engineering/release/README.md)：发版流程、预检门禁与发布资产校验。
