# 技术决策

## 静态单页与本地访问

- **决策**：用原生 HTML、CSS 和 JavaScript，Python 3 标准库只服务 `web/`，绑定 `127.0.0.1:8000`。
- **理由**：单页交互可直接利用浏览器控件，现有 Python 可启动静态服务。固定协议、主机和端口便于使用同一个存储源。
- **备选**：前端框架加开发服务器会增加依赖和构建步骤。直接打开文件不满足已批准的本地 HTTP 访问约束。

[Python 静态服务命令](https://docs.python.org/3.14/library/http.server.html#command-line-interface)

## 整表保存与故障处理

- **决策**：用单键保存有序列表，写入成功之后再提交页内状态。初始化时同一错误边界覆盖存储访问、读取、解析和校验。按确认的单标签页边界运行。
- **理由**：单键写入失败时可保留旧快照。单列表足以支持置顶、按标识操作和顺序恢复。
- **备选**：逐条存储需额外维护顺序并处理部分更新。跨标签页同步需要处理并发和冲突，超出已确认的运行边界。

[WHATWG Web Storage](https://html.spec.whatwg.org/multipage/webstorage.html)

## 浏览器原生交互

- **决策**：使用带标签的原生表单和复选框，删除请求用浏览器确认框，只有确认返回真值才继续。正文用 `textContent` 渲染，并用 `white-space: break-spaces` 保留输入空白。
- **理由**：原生控件支持键盘操作，纯文本渲染与空白样式符合规格。
- **备选**：自定义确认对话框需要额外实现键盘和焦点管理。

[WHATWG 确认框](https://html.spec.whatwg.org/multipage/timers-and-user-prompts.html#dom-confirm) · [DOM 文本内容](https://dom.spec.whatwg.org/#dom-node-textcontent) · [CSS 空白处理](https://drafts.csswg.org/css-text-4/#valdef-white-space-collapse-break-spaces)

## V1.1 删除确认

| 决策 | 理由 | 已评估方案 |
| --- | --- | --- |
| 使用 `dialog.showModal()`、`aria-labelledby`、取消按钮初始聚焦和应用样式 `::backdrop` | 复用浏览器模态与背景隔离能力，同时控制文案和样式。将 `cancel` 事件接入统一取消路径。遮罩手势的按下和抬起都须位于弹窗边界外，避免将内容留白或从内部拖出的动作识别为取消 | 浏览器确认框无法满足样式要求。自建模态容器需要额外实现背景隔离和键盘焦点 |
| 按稳定 ID 定位目标与相邻条目 | 重复正文仍可准确定位，列表重绘后可找到新按钮 | 按正文查找会混淆重复条目。缓存相邻 DOM 节点会引用重绘前控件 |
| 为删除失败保留一个独立的状态节点和可重置定时器 | 保持单条 Tips，并以最近一次失败为计时起点 | 每次创建节点可能同时出现多条提示。共享通用状态区域会耦合其他写入错误的反馈 |

参阅 [MDN dialog 元素参考](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/dialog)。
