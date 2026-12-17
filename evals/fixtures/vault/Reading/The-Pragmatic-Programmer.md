---
title: The Pragmatic Programmer
author: David Thomas, Andrew Hunt
status: completed
rating: 4.5/5
finished: 2025-06-28
tags: [reading, software-craftsmanship, engineering-practices, programming]
---

# The Pragmatic Programmer (20th Anniversary Edition)

跨越二十年的软件工程实践经典（2019 年新版大幅更新了并发、函数式思维与现代工具链内容）。本书讨论的不是某种具体语言或框架，而是一种面对变化、复杂性与未知需求时的**工程态度与手艺准则**。

## 核心原则与章节精要

### 第 1–2 章：务实哲学与设计基石
- **Care About Your Craft & Think! About Your Work**：不对自己写出的烂代码麻木，保持对环境与工具链的主动掌控。
- **Software Entropy（软件熵 / 破窗效应）**：一个未修复的“破窗”（糟糕的命名、跳过的测试、临时硬编码）会迅速向团队传递“这里没人关心质量”的信号，导致整个模块快速腐烂。
- **ETC (Easier to Change)**：20 周年版把所有设计原则归结为一个终极元原则——**让代码更容易修改**。无论是解耦、单一职责还是 DRY（Don't Repeat Yourself，指知识的单一权威表达，而非单纯字符去重），最终都在服务于 ETC。
- **Orthogonality（正交性）**：修改模块 A 不应波及无关模块 B，这是独立测试与可组合性的前提。
- **Tracer Bullets（曳光弹）vs Prototypes（原型）**：原型用来验证想法后即可丢弃；曳光弹则是带着真实端到端骨架的最小可运行系统，后续功能直接长在这根骨架上。

### 第 3–5 章：基础工具与防御性编码
- **纯文本与 Shell 自动化**：能用纯文本版本化和脚本解决的问题，不依赖不可复现的手工操作。
- **Design by Contract & Crash Early**：通过前置/后置断言尽早失败（Fail Fast），避免脏数据在下游悄悄污染状态。
- **Decoupling & Transforming Programming**：推崇数据管道转换思维而非共享可变状态，降低并发竞态风险。

### 第 6–9 章：并发、估算与测试反馈
- **Concurrency**：区分时间耦合与结构耦合，利用 Actor、CSP 或不可变数据隔离共享状态。
- **Estimate to Avoid Surprises**：估算单位反映置信度（“3 周”不同于“21 天”），用范围而非单点数字沟通。
- **Testing as Design Feedback**：如果一段代码很难写单元测试，通常说明它本身耦合过重。

## 常见误区与务实修正对照

| 常见误解 | 书中给出的真实含义 | 工程落地注意点 |
| --- | --- | --- |
| DRY = 删掉所有重复代码 | DRY 指系统内每份“知识”只有唯一权威表达 | 两个碰巧长得像但业务演化方向不同的函数，强行合并反而破坏 ETC |
| 原型代码可以顺手上线 | 原型为验证可行性而忽略边界与异常，必须约定用完即弃 | 真想增量演进请改用“曳光弹”骨架，并明确告诉利益方 |
| 全面重构必须等业务停下来 | 像园丁修剪枝叶一样持续重构（Continuous Gardening） | 每次触碰旧代码时顺手修复一扇“破窗”，控制单次变更范围 |

## 关键摘录

> "Good design is easier to change than bad design. ETC is a value, not just a rule."

> "Don't leave broken windows (bad designs, wrong decisions, or poor code) unrepaired. Fix each one as soon as it is discovered."

> "Crash early. A dead program normally does a lot less damage than a crippled one."

## 个人反思

- **重新理解 DRY 与过度抽象**：早期写代码最容易犯的错就是看到两处 5 行相似逻辑就立刻抽公共基类，结果半年后各自加了七八个 `if/else` 分支开关。记住“重复优于错误抽象”，结合 [[Philosophy-of-Software-Design]] 中关于浅模块（Shallow Modules）的警告，更能拿捏抽象分寸。
- **曳光弹开发法极大降低联调风险**：在推进跨服务新链路时，第一周先用真实协议打通空壳请求、鉴权与日志追踪，比各自闷头写三周再联调稳得多。参考 [[Knowledge/Software-Design-Principles]] 与 [[Knowledge/Code-Quality]]。
- **工具自动化复利**：把重复性的环境初始化、本地校验与发版检查沉淀成简单脚本，本身就是减少人工失误的工程杠杆。
