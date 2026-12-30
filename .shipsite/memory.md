# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
_(none yet)_

## Never do
_(none yet)_

## Product decisions
_(none yet)_

## Open issues
- 2026-12-30 · Home first-screen draft (four states: empty/ready/working/done, light-field tool card) is written and source-checks clean but still unrendered; render it first when the Cloudflare browser returns, then pixel QA. — why: run (2026-12-30 design): render_draft again returned owner_browser_unavailable; self_check_draft passed on the stored draft. (from run_fd634d6c-46b)
- 2026-12-30 · 本站 render_draft 在设计阶段不可用（owner_browser_unavailable/cloud_browser_held）：首屏图未渲染，仅源级 self_check_draft 通过；恢复后须先补渲染首屏四态（empty/ready/working/done）再做像素级 QA。 — why: 两次调用均返回 owner_browser_unavailable（业主本月 Cloudflare 浏览器额度用尽）；草稿已存档，后续编辑走 edits。 (from run_dd56c725-0fa-design)
- 2026-12-28 · QA keeps finding: real-use-run:mashup-tool: missing sample input [data-tool-input="g1"], in Chromium — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_2f36fe9b-694-infra-qa)
- 2026-12-28 · QA keeps finding: real-use-regressed:mashup-tool:run: the live version's real-use run of this tool passed and this change fails it. Put that run back. — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_2f36fe9b-694-infra-qa)

## Lessons
- 2026-12-28 · 首屏渲染实测修复已写入契约：手机页眉必须有菜单按钮；not-ready 主按钮不降透明度（同深青填充白字+aria-disabled+提示行）；Dropzone 边框用 #6B8078（#D6DCD2 只有 1.3:1）；结果入场动画绑 html[data-state="done"]；全站最小字号 14px（无 12.5px）；error 时刻消息贴出错字段下方。 — why: render_draft 首屏实测（本 run）返回的 findings，重建时照 visual_recipe.css 与 Components 节执行。 (from run_b4912842-bd0-design)
- 2026-12-22 · Live Stripe checkout on this account needs an explicit payment-method list: without it the session API answers 400 "No valid payment method types"; `allowed_payment_method_types[]=card` works (verified against a real liv — why: Reproduced the site handler's exact request live and it failed; the explicit-card variant succeeded and priced the pro intro at 200 USD. (from run_61851603-461)
- 2026-12-20 · Mashup Maker 设计已定稿：「亮场舞池」方向（浅冷灰绿 #EEF1EC 底 + 深青 #0E6B5C + 赭色 #A87614，Unbounded/Hanken Grotesk），签名元素是代码绘制的双轨波形锁定网格；不要改成暗色或引入第二套控件样式。 — why: 全品类对手（RaveDJ、vocalremover 等）都是暗色工具，亮场是本站唯一性所在；渲染实测的 10 项阻断（横向滚动、裁字、无 Pause、原生 select、虚线边对比等）修复已写入契约，重建时照契约执行即可，勿重新摸索。 (from run_b48f0812-877-design)
