import test from "node:test";
import assert from "node:assert/strict";
import {
  estimateWorkloadCost,
  extractStreamDelta,
  formatEstimateMarkdown,
  formatPricingMarkdown,
  normalizePricingCatalog,
} from "../src/lib.mjs";

const SAMPLE_PAYLOAD = {
  data: {
    reference_usd_to_cny_exchange_rate: 7.2,
    price_catalog_updated_at: "2026-12-24T00:00:00Z",
    models: [
      {
        name: "claude-opus-4-8",
        provider: "Anthropic",
        platform: "anthropic",
        source_usd_per_million: { input: 5, output: 25, cache_read: 0.5 },
        gateway_cny_per_million: { input: 2, output: 10, cache_read: 0.2 },
        savings_percent: 94.44,
      },
      {
        name: "gpt-5.6-sol",
        provider: "OpenAI",
        platform: "openai",
        source_usd_per_million: { input: 5, output: 30, cache_read: 0.5 },
        gateway_cny_per_million: { input: 0.5, output: 3.0, cache_read: 0.05 },
        savings_percent: 98.61,
        long_context: { threshold_tokens: 272000, input_multiplier: 2, output_multiplier: 1.5 },
      },
    ],
  },
};

test("normalizePricingCatalog converts CNY to USD with published FX rate", () => {
  const cat = normalizePricingCatalog(SAMPLE_PAYLOAD);
  assert.equal(cat.fxRate, 7.2);
  assert.equal(cat.models.length, 2);
  assert.equal(cat.models[0].gatewayInputUsd, 0.2778);
  assert.equal(cat.models[0].gatewayOutputUsd, 1.3889);
  assert.equal(cat.models[0].gatewayCacheReadUsd, 0.0278);
});

test("estimateWorkloadCost computes cache-adjusted savings accurately", () => {
  const cat = normalizePricingCatalog(SAMPLE_PAYLOAD);
  const est = estimateWorkloadCost(cat.models[0], {
    inputTokens: 10_000_000,
    outputTokens: 2_000_000,
    cacheHitRatio: 0.7,
  });
  // Official: (3M * 5 + 7M * 0.5) + 2M * 25 = 18.5 + 50 = 68.5
  assert.equal(est.officialUsd, 68.5);
  assert.ok(est.gatewayUsd < 5);
  assert.ok(est.effectiveSavingsPct > 94);
});

test("estimateWorkloadCost applies long-context multipliers when enabled", () => {
  const cat = normalizePricingCatalog(SAMPLE_PAYLOAD);
  const normal = estimateWorkloadCost(cat.models[1], { inputTokens: 1_000_000, outputTokens: 1_000_000, cacheHitRatio: 0 });
  const longCtx = estimateWorkloadCost(cat.models[1], {
    inputTokens: 1_000_000,
    outputTokens: 1_000_000,
    cacheHitRatio: 0,
    longContext: true,
  });
  assert.ok(longCtx.officialUsd > normal.officialUsd);
  assert.ok(longCtx.gatewayUsd > normal.gatewayUsd);
});

test("extractStreamDelta handles OpenAI Chat, Anthropic Messages, and Responses SSE formats", () => {
  assert.equal(extractStreamDelta('data: {"choices":[{"delta":{"content":"Hello"}}]}'), "Hello");
  assert.equal(extractStreamDelta('data: {"choices":[{"delta":{"reasoning_content":"Step 1"}}]}'), "Step 1");
  assert.equal(extractStreamDelta('data: {"type":"content_block_delta","delta":{"text":"Hi"}}'), "Hi");
  assert.equal(extractStreamDelta("data: [DONE]"), "");
  assert.equal(extractStreamDelta(": keepalive"), "");
});

test("Markdown formatters produce valid tables", () => {
  const cat = normalizePricingCatalog(SAMPLE_PAYLOAD);
  const pricingMd = formatPricingMarkdown(cat);
  assert.match(pricingMd, /\| `claude-opus-4-8` \|/);
  const estMd = formatEstimateMarkdown([estimateWorkloadCost(cat.models[0])]);
  assert.match(estMd, /\| `claude-opus-4-8` \|/);
});
