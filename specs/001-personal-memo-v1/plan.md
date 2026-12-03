# Implementation Plan: 个人备忘录 V1.1

**Branch**: 未分配（Spec Kit 功能标识为 `001-personal-memo-v1`）  
**Date**: 2026-12-03\
**Spec**: [当前主 SPEC](spec.md) · [V1.1 增量 SPEC](../../changes/v1.1-proposal/spec.md)

## Summary

采用原生 HTML、CSS 和 JavaScript 交付静态单页，实现新增、删除、完成状态切换及恢复。
Python 标准库仅通过回环地址提供静态文件。浏览器保存一份按展示顺序排列的完整列表。

## Technical Context

| 项目 | 决策 |
| --- | --- |
| Language/Version | HTML、CSS、现代浏览器原生 JavaScript |
| Primary Dependencies | 浏览器原生 API；本地静态服务使用现有 Python 3（当前环境已确认 3.14.6） |
| Storage | 固定 HTTP 源下的 `localStorage`，单键保存 JSON 列表 |
| Testing | V1.0 首轮仅手工浏览器验收。V1.1 在 Chrome 运行自动化回归并手工验收，在 Edge 手工验收。记录实际浏览器版本、步骤、结果和通过状态 |
| Target Platform | Windows 本地环境，V1.1 验收使用 Chrome 和 Edge 当前稳定版 |
| Project Type | 静态单页 |
| Performance Goals | 按规格的可衡量结果验收。规格未设响应时间或容量指标 |
| Constraints | 固定使用 `http://127.0.0.1:8000/`；纯文本显示；保存成功后才提交界面状态 |
| Scale/Scope | 单个用户、单标签页、一个列表。V1 范围以已批准规格为准 |

## Constitution Check

| 宪章原则 | 研究前检查 | 设计后复核 |
| --- | --- | --- |
| I. 按批准的范围交付 | 四类核心行为均来自规格 | 界面契约覆盖 FR-001 至 FR-012 与 FR-111 至 FR-116 |
| II. 优先采用简单的浏览器原生方案 | 静态页与浏览器本地存储 | 三个静态文件，Python 标准库直接提供文件 |
| III. 保护本地数据和用户意图 | 读失败保护原数据，写失败保留原状态 | 模型定义候选列表提交规则，验收指南涵盖四类故障 |
| IV. 让核心操作清晰且可访问 | 原生带标签控件和纯文本 | 契约定义键盘操作、焦点与错误提示 |
| V. 用浏览器行为验证交付 | V1.0 首轮仅手工浏览器验收 | V1.1 在本地 HTTP 页面执行 Chrome 自动化回归及 Chrome、Edge 手工验收。指南包含 SC-001 至 SC-006 与 SC-111 至 SC-114 的复现步骤 |

两次检查均通过。

## Project Structure

### Documentation (this feature)

- [技术决策](research.md)
- [数据模型](data-model.md)
- [浏览器界面契约](contracts/ui.md)
- [手工验收指南](quickstart.md)

### Source Code (repository root)

```text
web/
├── index.html
├── styles.css
└── app.js
```

沿用现有三个静态文件。将可服务文件集中在 `web/`，便于本地服务只提供页面资源。
页面声明结构与控件，样式负责正文空白和状态显示，脚本负责交互与数据保存。

## V1.1 实施顺序

1. 在 `web/index.html` 中加入页面内模态 `dialog`、带标签的取消与确认按钮和独立的删除失败状态区域。在 `web/styles.css` 中复用页面配色和控件样式，按钮从左到右为「取消」「确认」，使用半透明深色遮罩，Tips 放在列表上方。
2. 在 `web/app.js` 中接入删除弹窗。按稳定 ID 记录目标和触发按钮，默认聚焦取消。取消按钮、Esc 和遮罩统一关闭并恢复原焦点，保存次数为零。键盘可在两个按钮之间移动焦点并激活，模态期间背景控件不可操作。
3. 确认时按 ID 生成候选列表，复用现有存储写入与成功提交逻辑。失败时关闭弹窗、保留原列表并恢复原焦点。成功时关闭弹窗并重绘，按记录 ID 查找重绘后的下一条或上一条删除按钮，列表为空时聚焦正文输入框。
4. 删除保存失败由删除流程独立显示单条「保存失败」Tips，通用状态区域不报告本次删除错误（主 SPEC FR-010、增量 FR-114）。按主 SPEC FR-010，Tips 可见期间再次删除失败时复用同一节点，从最近一次失败重新计时 2 秒。取消和成功路径不触发 Tips，新增与状态切换的保存反馈沿用原有状态区域。
5. 按验收指南运行 Chrome 自动化回归，并在 Chrome 和 Edge 手工验证弹窗样式、键盘路径、保存次数、失败计时、焦点边界，以及重复正文条目的删除和重新打开后的持久化结果。

阶段 0 的选择记录在研究文档，阶段 1 的状态与可观察行为分别记录在数据模型与界面契约。设计后复核确认沿用浏览器原生 API 和单键存储，关闭弹窗与更新列表分别受取消和保存结果控制，交付验收覆盖所有新增规则。

## Complexity Tracking

宪章检查无例外。
