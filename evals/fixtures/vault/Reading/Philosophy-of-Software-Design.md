---
title: A Philosophy of Software Design
author: John Ousterhout
status: completed
rating: 5/5
finished: 2025-12-20
tags: [reading, software-design, complexity, architecture]
---

# A Philosophy of Software Design

斯坦福教授 John Ousterhout 基于多年系统工程与教学经验写成的薄册子，却几乎是我读过最犀利的软件设计指南。全书围绕一个核心敌人展开：**Complexity（复杂性）**——任何让软件难以理解和修改的因素。

## 核心理论框架

### 第 1–3 章：复杂性的本质与“战术 vs 战略”编程
- **复杂性的三大症状**：
  1. **Change Amplification（变更放大）**：一个简单改动必须修改十几个文件。
  2. **Cognitive Load（认知负荷）**：开发者需要记住多少细节才能安全完成修改（并非代码行数越少认知负荷越低）。
  3. **Unknown Unknowns（未知的未知）**：最致命的症状——你甚至不知道为了改一处功能还需要同步改哪些隐藏依赖。
- **复杂性的两个根源**：**Dependencies（依赖）** 与 **Obscurity（晦涩/不透明）**。
- **Tactical vs Strategic Programming**：战术编程只图当前需求最快上线，不断堆砌补丁；战略编程则把“可长期演进的简洁设计”视为首要产出品，额外多花 10–20% 的时间做结构打磨（这笔投资很快就会在后续迭代中回本）。

### 第 4–8 章：深模块（Deep Modules）与信息隐藏
- **Deep Modules（深模块）**：最优秀的模块拥有**简洁接口**和**强大内部功能**（如 Unix I/O `read/write` 参数寥寥，却隐藏了缓冲、调度与驱动细节）。
- **Shallow Modules（浅模块）**：接口几乎和实现一样复杂，甚至只是透传（过度拆分的 Wrapper 类或微函数）。盲目追求“函数越小越好”会制造大量浅模块，推高认知负荷。
- **Information Leakage（信息泄漏）**：同一设计决策（如底层格式或重试策略）同时暴露在两个模块中即造成泄漏，即便两者没有直接调用。
- **Pull Complexity Downwards**：不可避免的复杂度应在模块内部消化并提供安全默认值，不要把十几个配置项抛给调用方。

### 第 9–15 章：异常设计、注释与命名
- **Define Errors Out of Existence**：通过重新定义接口语义消除异常分支（例如越界切片返回空串、幂等删除），而不是四处堆砌 `try/catch`。
- **注释描述“非显而易见的内容”**：不重复翻译代码字面意思，而要解释 **Why（设计意图）** 与 **Invariants（不变量/契约）**。

## 深模块 vs 浅模块设计评估

| 评估维度 | 深模块（推荐） | 浅模块（警惕） | 改进思路 |
| --- | --- | --- | --- |
| 接口/实现比 | 接口极简，内部逻辑厚重自洽 | 接口参数繁多，内部仅几行转发 | 合并强耦合的相邻小类（Pass-through Methods） |
| 异常处理 | 内部屏蔽或聚合常见边界异常 | 动辄抛出十几种底层错误类型 | Define errors out of existence / Error masking |
| 通用性 | 略微通用（Somewhat General-Purpose） | 完全贴合单一调用方的特化接口 | 抽离核心原语，把业务特化留在上层 |
| 认知负荷 | 调用方只需理解少数核心概念 | 必须读完源码才能确定副作用 | 强化信息隐藏，消除隐式时序依赖 |

## 关键摘录

> "Complexity is caused by two things: dependencies and obscurity."

> "The best modules are those whose interfaces are much simpler than their implementations."

> "If you have to read the code of a method to understand how to use it, the abstraction has failed."

## 个人反思

- **挑战“盲目拆分小函数”教条**：过去常把 60 行连贯流程强行拆成五六个只调用一次的私有函数，阅读时不得不上下反复跳转。用“深模块”和 [[Knowledge/Cognitive-Load]] 审视，拆分唯一标准应是**是否形成了可隐藏复杂性的独立语义边界**。
- **向下吸收复杂性**：设计内部 SDK 或 CLI 时，应提供“开箱即用且安全的默认值”，只在真正需要时暴露覆盖参数，避免把底层细节推给用户（与 [[The-Pragmatic-Programmer]] 的 ETC 理念协同）。
- **先写注释再写实现**：写代码前若无法用两句话清晰描述接口抽象，说明模块边界还没想清楚。见 [[Knowledge/Software-Design-Principles]]。
