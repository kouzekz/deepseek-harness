# 简易对话

[English](README.md) | 中文

独立的迷你 Cordis HTTP 应用：对 DeepSeek-V4-Flash 进行一次内存中的对话。它不会启动完整的 `dsh web` profile、agent loop（智能体循环）、工具或 workspace。

## 运行

在仓库根目录执行，并将 `DEEPSEEK_API_KEY` 放在环境变量或 gitignore 的根目录 `.env` 中：

```sh
node --import tsx/esm examples/simple-chat/src/bin.ts
```

然后打开 http://127.0.0.1:3081/

此页面是建立在 `dsh-llm` + `dsh-llm-deepseek` + `dsh-host-webserver` 上的薄聊天层。完整的 `dsh web` 界面仍是独立的 profile。
