# 上下文卫生（Context Rot 对策）— 2026-12-24

> 依据：Chroma《Context Rot》(2025-07) · Anthropic《Effective context engineering for AI agents》· Claude Code《session management and 1M context》· Claude Cookbook《Context engineering: memory, compaction, tool clearing》· SelfCompact (NeurIPS 2026) · reset-native (tp) · planning-with-files。链接见 §5。

## 1. 规则（每班照做）
1. **每班第一件事**：读 `D:\HarnessWork\kvmem\tune2\STATE.md`（冷启动看板，≤3KB）——目标/约束 · 当前最好数字 · 已否清单 · 下一步。
2. **事实写文件**：数字/结论写 `ledger.json`、`docs/benchmarks.md`（只有提升才上传）；不靠对话记忆。
3. **主动压缩/重置**：不等到自动 compaction；写完 STATE.md 后可以**新会话冷启动**（schedule target new_once）。compaction 会把 context rot 带过去；full reset + structured handoff 更干净。
4. **子 agent 隔离**：大块读资料交给 subagent / Qwen4；主上下文只收**摘要**（Claude Code：子 agent 看不到父对话，只回最终结果）。
5. **tool clearing**：工具大输出不贴回上下文；只读尾 / 用文件路径（`grep` 代替整段 dump）。
6. **只写事实，不写散文摘要**：反复摘要 → context collapse 丢信息；原始数据留文件。
7. **已否清单只增不减**（除非新证据）：STATE.md 的「已否」列表防重试。
8. **趁还聪明时压缩**：Claude Code 文章原话——context rot 下，模型在要 compact 时正是最笨的时候。

## 2. 我们的对应
- `tune2\STATE.md` = structured note-taking（冷启动看板）
- `tune2\ledger.json` = durable ledger；`docs/benchmarks.md` 只收提升
- Qwen4 独立会话 = 天然 sub-agent 隔离；主控只读它写的文件摘要
- 每班开始：先 `STATE.md`，不要重读旧对话

## 3. 不做的事
- 不把大段日志/旧对话重新塞回 prompt；
- 不连续做多次「摘要的摘要」；
- 不凭记忆报数字：回答前从文件重读。

## 4. 来源要点
- Chroma: 18 个前沿模型，输入越长性能越差，非均匀（needle 相似度/干扰项/位置）。
- Anthropic: long-horizon 三招 = compaction · structured note-taking · sub-agent；context 是有限预算（attention budget）。
- Claude Code: /compact 或 /clear；1M context 更要 proactive；"subagents: fresh conversation, only final response returns"。
- SelfCompact: 固定阈值 compaction 盲目；按轨迹结构自压缩。
- reset-native: 拆成原子任务，每块全新上下文；durable state machine 带过 reset。

## 5. 链接
- https://www.trychroma.com/research/context-rot
- https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents
- https://claude.com/it/resources/articles/using-claude-code-session-management-and-1m-context
- https://platform.claude.com/cookbook/tool-use-context-engineering-context-engineering-tools
- https://neurips.cc/virtual/2026/loc/atlanta/poster/155897
- https://pkg.go.dev/github.com/deligoez/tp
- https://docsearch.algolia.com/mcp/docs/repo/othmanadi/planning-with-files
