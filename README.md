# 个人备忘录 V1

一个在浏览器中运行的个人待办备忘录。支持添加多行正文、勾选完成状态和确认删除。新条目显示在顶部，切换完成状态时条目保持原位。

页面使用原生 HTML、CSS 和 JavaScript，直接由 Python 静态服务提供。备忘录保存在浏览器的 `localStorage` 中。使用同一浏览器配置和同一地址重新打开页面，可恢复正文、完成状态和顺序。V1 按单标签页使用设计。

## 本地运行

安装 Python 3 后，在项目根目录运行以下命令。

```powershell
python -m http.server 8000 --bind 127.0.0.1 --directory web
```

打开 [http://127.0.0.1:8000/](http://127.0.0.1:8000/)。完成后按 Ctrl+C 停止服务。

## 测试

自动化回归使用 Node.js 24。完整套件还需要 Python 3 和 Chromium 系浏览器，并会自行启动临时 HTTP 服务。

```powershell
node --test
```

仅运行存储单元测试时，使用 `node --test tests/storage.test.mjs`。如果测试找不到浏览器或 Python，可分别用环境变量 `MEMO_BROWSER` 和 `MEMO_PYTHON` 指定可执行文件。

## 项目文档

- [需求规格](specs/001-personal-memo-v1/spec.md)
- [技术规划](specs/001-personal-memo-v1/plan.md)
- [手工验收指南](specs/001-personal-memo-v1/quickstart.md)
- [实施与验收报告](specs/001-personal-memo-v1/implementation-report.md)
