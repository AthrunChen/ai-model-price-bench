# ai-model-price-bench

Zero-dependency Node.js CLI to compare **live multi-model LLM pricing**, estimate **coding-agent prompt-cache workload costs**, and benchmark **streaming TTFT (Time to First Token) & throughput** across any OpenAI-compatible or Anthropic-compatible API endpoint.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node >=18](https://img.shields.io/badge/node-%3E%3D18-brightgreen.svg)](https://nodejs.org)

## Quick Start (No Install / No npm Registry Needed)

Run directly from GitHub with `npx`:

```bash
# 1. Inspect live transparent model pricing (no API key required)
npx -y github:AthrunChen/ai-model-price-bench pricing

# 2. Estimate monthly coding-agent cost (e.g. 20M input / 3M output / 75% cache hit)
npx -y github:AthrunChen/ai-model-price-bench estimate \
  --input 20000000 --output 3000000 --cache-hit 0.75

# 3. Benchmark live streaming TTFT & tok/s against any OpenAI-compatible endpoint
AINESTRA_API_KEY="sk-your-key-here" \
  npx -y github:AthrunChen/ai-model-price-bench bench \
  --models deepseek-v4-pro,gpt-5.6-terra,claude-opus-4-8 \
  --runs 2

# 4. Print ready-to-use env snippets (claude-code | codex | opencode | litellm)
npx -y github:AthrunChen/ai-model-price-bench env-snippet --client claude-code
```

Or clone locally:

```bash
git clone https://github.com/AthrunChen/ai-model-price-bench.git
cd ai-model-price-bench
npm test
node ./bin/ai-model-price-bench.mjs pricing
```

## Why This Tool?

Modern coding agents (Claude Code, Codex CLI, OpenCode, Cline, Cherry Studio, LobeHub) rely heavily on **prompt caching** (60%–90% cached input tokens) and multi-model routing. Official list prices rarely reflect real cache-adjusted bills or actual streaming TTFT latency.

`ai-model-price-bench` solves this in one zero-dependency CLI:
- **Transparent live pricing table** pulled directly from the public pricing feed (`https://api.ainestracloud.com/api/v1/pricing/public`, or any compatible `--feed <url>`).
- **Cache-aware & long-context workload estimator** supporting custom `--input`, `--output`, `--cache-hit`, and `--long-context` multipliers.
- **Live SSE streaming TTFT benchmarker** measuring Time to First Token (including `reasoning_content` / Anthropic `content_block_delta`), total latency, and estimated tok/s with Markdown/JSON output ready for PRs and benchmarks.

## 中文简介

`ai-model-price-bench` 是一款零依赖开源命令行工具，面向 Claude Code、Codex、OpenCode、Cline、Cherry Studio 等 AI 编程与多模型开发者：
- 无需 API Key 即可拉取公开透明的实时多模型价格与官方折算对比；
- 支持按输入/输出 Token 与缓存命中率（`--cache-hit`）、长上下文倍率估算真实月度开销；
- 支持对任意 OpenAI / Anthropic 兼容接口实测流式首字延迟（TTFT）与吞吐并输出 Markdown 表格。

- **Unified API & Models**: [Ainestra Cloud](https://ainestracloud.com/?utm_source=github&utm_medium=oss&utm_campaign=ai-model-price-bench)
- **Developer Docs**: [docs.ainestracloud.com](https://docs.ainestracloud.com/?utm_source=github&utm_medium=oss&utm_campaign=ai-model-price-bench)

## Related Open-Source Tools

- [ainestra-multimodal-mcp](https://github.com/AthrunChen/ainestra-multimodal-mcp) — MCP Server for unified image, video, music, 3D & model catalog tools
- [ainestra-cli](https://github.com/AthrunChen/ainestra-cli) — Zero-dependency CLI for chat, image, video, music & 3D generation
- [coding-agent-env-setup](https://github.com/AthrunChen/coding-agent-env-setup) — Unified config generator & env doctor for Claude Code, Codex, OpenCode, CCR, Cline & HyperFrames
- [storyboard-asset-kit](https://github.com/AthrunChen/storyboard-asset-kit) — AI video storyboard, HTML timeline & batch asset CLI for HyperFrames, OpenMotion & Toonflow

## License

MIT © 2026 AthrunChen
