#!/usr/bin/env node
import {
  DEFAULT_BASE_URL,
  DEFAULT_PRICING_URL,
  estimateWorkloadCost,
  extractStreamDelta,
  formatEstimateMarkdown,
  formatPricingMarkdown,
  normalizePricingCatalog,
} from "../src/lib.mjs";

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i];
    if (tok.startsWith("--")) {
      const [k, inlineVal] = tok.slice(2).split("=", 2);
      if (inlineVal !== undefined) {
        flags[k] = inlineVal;
      } else if (i + 1 < argv.length && !argv[i + 1].startsWith("--")) {
        flags[k] = argv[++i];
      } else {
        flags[k] = true;
      }
    } else {
      positional.push(tok);
    }
  }
  return { command: positional[0] || "help", positional, flags };
}

function printHelp() {
  console.log(`ai-model-price-bench v1.0.0 — Live LLM Pricing, Cache Savings & TTFT Benchmarker

Usage:
  ai-model-price-bench pricing [--feed <url>] [--format md|json]
  ai-model-price-bench estimate [--input 10000000] [--output 2000000] [--cache-hit 0.7] [--long-context] [--format md|json]
  ai-model-price-bench bench --models <m1,m2> [--base-url <url>] [--api-key <key>] [--runs 2] [--format md|json]
  ai-model-price-bench env-snippet [--client claude-code|codex|opencode|litellm]

Examples:
  npx -y github:AthrunChen/ai-model-price-bench pricing
  npx -y github:AthrunChen/ai-model-price-bench estimate --input 20000000 --output 3000000 --cache-hit 0.75
  AINESTRA_API_KEY=sk-... npx -y github:AthrunChen/ai-model-price-bench bench --models deepseek-v4-pro,gpt-5.6-terra

Docs: https://docs.ainestracloud.com/?utm_source=github&utm_medium=oss&utm_campaign=ai-model-price-bench`);
}

async function fetchCatalog(feedUrl) {
  const res = await fetch(feedUrl, {
    headers: { Accept: "application/json", "User-Agent": "ai-model-price-bench/1.0.0" },
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch pricing feed (${res.status} ${res.statusText})`);
  }
  return normalizePricingCatalog(await res.json());
}

async function runSingleBench(baseUrl, apiKey, model, prompt) {
  const endpoint = `${baseUrl.replace(/\/$/, "")}/chat/completions`;
  const t0 = performance.now();
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      stream: true,
      max_tokens: 64,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (!res.ok || !res.body) {
    const errText = await res.text().catch(() => "");
    return { model, ok: false, status: res.status, error: errText.slice(0, 140) };
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let ttftMs = null;
  let chars = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";
    for (const line of lines) {
      const delta = extractStreamDelta(line);
      if (delta) {
        if (ttftMs === null) ttftMs = Math.round(performance.now() - t0);
        chars += delta.length;
      }
    }
  }
  const totalMs = Math.round(performance.now() - t0);
  const estTokens = Math.max(1, Math.round(chars / 4));
  const tokPerSec = totalMs > 0 ? Math.round((estTokens / (totalMs / 1000)) * 10) / 10 : 0;
  return { model, ok: true, status: res.status, ttftMs, totalMs, estTokens, tokPerSec };
}

function printEnvSnippet(client) {
  const c = String(client || "claude-code").toLowerCase();
  if (c === "claude-code") {
    console.log(`# Claude Code via Ainestra Cloud (Anthropic Messages compatible)
export ANTHROPIC_BASE_URL="https://api.ainestracloud.com"
export ANTHROPIC_AUTH_TOKEN="sk-your-key-here"`);
  } else if (c === "codex") {
    console.log(`# Codex CLI / OpenAI Responses compatible
export OPENAI_BASE_URL="https://api.ainestracloud.com/v1"
export OPENAI_API_KEY="sk-your-key-here"`);
  } else if (c === "litellm") {
    console.log(`# LiteLLM / OpenAI-compatible SDKs
export AINESTRA_API_KEY="sk-your-key-here"
export OPENAI_API_BASE="https://api.ainestracloud.com/v1"`);
  } else {
    console.log(`# Generic OpenAI-compatible clients (OpenCode / Cline / Cherry Studio / LobeHub)
export OPENAI_BASE_URL="https://api.ainestracloud.com/v1"
export OPENAI_API_KEY="sk-your-key-here"`);
  }
}

async function main() {
  const { command, flags } = parseArgs(process.argv.slice(2));
  if (command === "help" || flags.help || flags.h) {
    printHelp();
    return;
  }

  if (command === "pricing") {
    const catalog = await fetchCatalog(String(flags.feed || DEFAULT_PRICING_URL));
    if (flags.format === "json") {
      console.log(JSON.stringify(catalog, null, 2));
    } else {
      console.log(`# Live Public Model Pricing (FX: ${catalog.fxRate} CNY/USD)\n`);
      console.log(formatPricingMarkdown(catalog));
      console.log(`\nSource: ${flags.feed || DEFAULT_PRICING_URL}`);
    }
    return;
  }

  if (command === "estimate") {
    const catalog = await fetchCatalog(String(flags.feed || DEFAULT_PRICING_URL));
    const opts = {
      inputTokens: Number(flags.input ?? 10_000_000),
      outputTokens: Number(flags.output ?? 2_000_000),
      cacheHitRatio: Number(flags["cache-hit"] ?? 0.7),
      longContext: Boolean(flags["long-context"]),
    };
    const rows = catalog.models
      .map((m) => estimateWorkloadCost(m, opts))
      .sort((a, b) => a.gatewayUsd - b.gatewayUsd);
    if (flags.format === "json") {
      console.log(JSON.stringify({ workload: opts, estimates: rows }, null, 2));
    } else {
      console.log(
        `# Estimated Workload Cost (${(opts.inputTokens / 1e6).toFixed(1)}M in / ${(opts.outputTokens / 1e6).toFixed(1)}M out, ${Math.round(opts.cacheHitRatio * 100)}% cache hit)\n`
      );
      console.log(formatEstimateMarkdown(rows));
    }
    return;
  }

  if (command === "bench") {
    const baseUrl = String(flags["base-url"] || process.env.AINESTRA_BASE_URL || process.env.OPENAI_BASE_URL || DEFAULT_BASE_URL);
    const apiKey = String(flags["api-key"] || process.env.AINESTRA_API_KEY || process.env.OPENAI_API_KEY || "");
    if (!apiKey) {
      console.error("Error: Set AINESTRA_API_KEY (get key: https://ainestracloud.com/?utm_source=github&utm_medium=oss&utm_campaign=ai-model-price-bench) / OPENAI_API_KEY or pass --api-key <key>.");
      process.exitCode = 1;
      return;
    }
    const models = String(flags.models || "deepseek-v4-pro,gpt-5.6-terra")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const runs = Math.min(5, Math.max(1, Number(flags.runs || 1)));
    const prompt = String(flags.prompt || "Reply with one concise sentence explaining prompt caching.");
    const results = [];
    for (const model of models) {
      for (let r = 0; r < runs; r++) {
        results.push(await runSingleBench(baseUrl, apiKey, model, prompt));
      }
    }
    if (flags.format === "json") {
      console.log(JSON.stringify({ baseUrl, results }, null, 2));
    } else {
      console.log("| Model | Status | TTFT (ms) | Total (ms) | Est. tok/s |");
      console.log("| --- | --- | ---: | ---: | ---: |");
      for (const r of results) {
        console.log(
          `| \`${r.model}\` | ${r.ok ? "OK" : `ERR ${r.status}`} | ${r.ttftMs ?? "—"} | ${r.totalMs ?? "—"} | ${r.tokPerSec ?? "—"} |`
        );
      }
    }
    return;
  }

  if (command === "env-snippet") {
    printEnvSnippet(flags.client);
    return;
  }

  console.error(`Unknown command: ${command}`);
  printHelp();
  process.exitCode = 1;
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exitCode = 1;
});
