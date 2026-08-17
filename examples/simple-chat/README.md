# Simple chat

English | [中文](README.zh.md)

A standalone mini Cordis HTTP app: one in-memory conversation against DeepSeek-V4-Flash. It does not boot the full `dsh web` profile, agent loop, tools, or workspace.

## Run

From the repository root, with `DEEPSEEK_API_KEY` in the environment or the gitignored root `.env`:

```sh
node --import tsx/esm examples/simple-chat/src/bin.ts
```

Then open http://127.0.0.1:3081/

This page is a thin chat on `dsh-llm` + `dsh-llm-deepseek` + `dsh-host-webserver`. The full `dsh web` UI remains a separate profile.
