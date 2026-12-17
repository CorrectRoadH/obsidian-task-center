---
tags:
  - git
  - debugging
  - workflow
updated: 2026-05-07
---

# Git Rebase 与 Bisect 高效排障指南

在多人协作的功能分支开发与线上回归问题定位中，熟练使用 `git rebase` 整理线性提交历史，以及用 `git bisect` 进行二分检索，往往能把数小时的盲目排查压缩到几分钟。团队发布合入前的完整核验流程可参考 [[发布清单]]。

> [!WARNING] Rebase 黄金法则
> 永远不要对已经推送到共享主干（如 `main` / `release/*`）且有其他人基于其继续开发的提交执行 Rebase；个人特性分支在发起 PR 前整理提交后，应使用 `git push --force-with-lease` 而非裸 `--force`，避免静默覆盖队友或 CI 机器人新推的提交。

## 1. Interactive Rebase 整理提交历史

当特性分支包含大量 `"wip"`、`"fix typo"` 琐碎提交时，使用交互式变基合并并重写清晰的提交说明：

```bash
# 对最近 5 个本地提交执行交互式整理
git rebase -i HEAD~5

# 若分支落后主干较多，建议拉取后变基到最新 origin/main，并自动更新堆叠分支
git fetch origin
git rebase --update-refs origin/main
```

启用 `--autosquash` 工作流可以进一步减少人工编辑 TODO 列表的繁琐：修复 Review 意见时执行 `git commit --fixup <target_sha>`，合并前跑一次 `git rebase -i --autosquash origin/main`，Git 会自动把修补提交排序并标记为 `fixup`。

## 2. 常见合并与冲突恢复策略

| 命令 | 适用场景 | 底层效果 | 风险提示 |
| --- | --- | --- | --- |
| `git merge --no-ff` | 合入完整功能分支 | 保留分叉拓扑与 Merge Commit | 历史图较复杂但回滚整体 PR 方便 |
| `git rebase` | 个人分支同步上游 | 重放提交，保持线性历史 | 冲突需按提交逐一解决 |
| `git rebase --onto A B C` | 剥离旧基分支只迁移增量 | 把 `(B..C]` 区间提交嫁接到 `A` | 参数顺序易写反，操作前先打备份分支 |
| `git reflog` | 误操作强制重置或丢提交 | 查看 HEAD 移动历史找回 SHA | 默认保留 90 天（不可达对象 30 天） |

## 3. Git Bisect 自动化二分定位回归

当某个单测或构建行为在几百个提交前正常、当前却失败时，`git bisect` 通过 `O(log N)` 次测试即可锁定引入 Bug 的首个 Commit（1000 个提交最多只需 10 轮）：

```bash
git bisect start
git bisect bad HEAD            # 当前版本已知存在问题
git bisect good v2.4.0         # 上一个发布标签已知正常

# 若测试脚本可自动返回 0 (good) 或非 0 (bad)，可全自动无人值守运行
git bisect run npm test -- --grep "rate limiter"

# 定位出首个坏提交后，务必结束 bisect 状态回到原分支
git bisect reset
```

> [!TIP] `git bisect run` 的特殊退出码约定
> 自动化测试脚本遇到**无法编译或环境缺失**（既不能判好也不能判坏）的中间提交时，应当返回退出码 `125`（skip），通知 Git 跳过当前节点并选取相邻提交继续二分；返回 `1`~`127`（除 125 外）均视为 `bad`，返回大于 127 的值则会立即中止二分流程。

在多模块大型仓库中，建议先用 `git log -n 20 --oneline -- src/auth/` 缩小候选区间，再启动 `git bisect` 并配合 `rerere.enabled=true` 复用历史冲突解决方案，能显著减少切换版本时的重建成本。
