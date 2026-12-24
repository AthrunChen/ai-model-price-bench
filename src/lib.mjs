export const DEFAULT_PRICING_URL = "https://api.ainestracloud.com/api/v1/pricing/public";
export const DEFAULT_BASE_URL = "https://api.ainestracloud.com/v1";

/**
 * Normalize public pricing API payload into clean per-model rows.
 * Converts CNY gateway prices to USD using the API's published reference rate.
 */
export function normalizePricingCatalog(payload) {
  const data = payload?.data ?? payload ?? {};
  const fx = Number(data.reference_usd_to_cny_exchange_rate || 7.2);
  const models = Array.isArray(data.models) ? data.models : [];

  return {
    fxRate: fx,
    updatedAt: data.price_catalog_updated_at || data.generated_at || null,
    models: models.map((m) => {
      const gw = m.gateway_cny_per_million || {};
      const src = m.source_usd_per_million || {};
      const gwInUsd = Number(gw.input || 0) / fx;
      const gwOutUsd = Number(gw.output || 0) / fx;
      const gwCacheReadUsd = gw.cache_read != null ? Number(gw.cache_read) / fx : null;
      return {
        name: m.name,
        vendor: m.provider || "Unknown",
        platform: m.platform || "openai",
        officialInputUsd: round4(Number(src.input || 0)),
        officialOutputUsd: round4(Number(src.output || 0)),
        officialCacheReadUsd: src.cache_read != null ? round4(Number(src.cache_read)) : null,
        gatewayInputUsd: round4(gwInUsd),
        gatewayOutputUsd: round4(gwOutUsd),
        gatewayCacheReadUsd: gwCacheReadUsd != null ? round4(gwCacheReadUsd) : null,
        gatewayInputCny: round4(Number(gw.input || 0)),
        gatewayOutputCny: round4(Number(gw.output || 0)),
        savingsPercent: round2(Number(m.savings_percent || 0)),
        longContext: m.long_context || null,
      };
    }),
  };
}

/**
 * Estimate workload cost (official vs gateway) given token counts and cache hit ratio.
 */
export function estimateWorkloadCost(model, opts = {}) {
  const inputTokens = Number(opts.inputTokens ?? 10_000_000);
  const outputTokens = Number(opts.outputTokens ?? 2_000_000);
  const cacheHitRatio = Math.min(1, Math.max(0, Number(opts.cacheHitRatio ?? 0.6)));
  const isLongContext = Boolean(opts.longContext);

  const lc = isLongContext && model.longContext ? model.longContext : null;
  const inMult = lc ? Number(lc.input_multiplier || 1) : 1;
  const outMult = lc ? Number(lc.output_multiplier || 1) : 1;

  const cachedInM = (inputTokens * cacheHitRatio) / 1_000_000;
  const freshInM = (inputTokens * (1 - cacheHitRatio)) / 1_000_000;
  const outM = outputTokens / 1_000_000;

  const offCachePrice = model.officialCacheReadUsd ?? model.officialInputUsd;
  const gwCachePrice = model.gatewayCacheReadUsd ?? model.gatewayInputUsd;

  const officialUsd =
    (freshInM * model.officialInputUsd + cachedInM * offCachePrice) * inMult +
    outM * model.officialOutputUsd * outMult;

  const gatewayUsd =
    (freshInM * model.gatewayInputUsd + cachedInM * gwCachePrice) * inMult +
    outM * model.gatewayOutputUsd * outMult;

  const savedUsd = Math.max(0, officialUsd - gatewayUsd);
  const effectiveSavingsPct = officialUsd > 0 ? (savedUsd / officialUsd) * 100 : 0;

  return {
    model: model.name,
    vendor: model.vendor,
    officialUsd: round4(officialUsd),
    gatewayUsd: round4(gatewayUsd),
    savedUsd: round4(savedUsd),
    effectiveSavingsPct: round2(effectiveSavingsPct),
  };
}

/**
 * Parse an OpenAI or Anthropic SSE chunk text to detect first content/reasoning token.
 */
export function extractStreamDelta(sseLine) {
  const trimmed = sseLine.trim();
  if (!trimmed.startsWith("data:")) return "";
  const payload = trimmed.slice(5).trim();
  if (!payload || payload === "[DONE]") return "";
  try {
    const obj = JSON.parse(payload);
    // OpenAI Chat Completions delta
    const choice = obj.choices?.[0]?.delta;
    if (choice) {
      return String(choice.content || choice.reasoning_content || "");
    }
    // Anthropic Messages content_block_delta
    if (obj.type === "content_block_delta" && obj.delta) {
      return String(obj.delta.text || obj.delta.thinking || "");
    }
    // OpenAI Responses API delta
    if (typeof obj.delta === "string") {
      return obj.delta;
    }
  } catch {
    return "";
  }
  return "";
}

export function formatPricingMarkdown(catalog) {
  const lines = [
    "| Model | Official In/Out ($/1M) | Gateway In/Out ($/1M) | Cache Read ($/1M) | Savings |",
    "| --- | ---: | ---: | ---: | ---: |",
  ];
  for (const m of catalog.models) {
    const cacheStr = m.gatewayCacheReadUsd != null ? `$${m.gatewayCacheReadUsd}` : "—";
    lines.push(
      `| \`${m.name}\` | $${m.officialInputUsd} / $${m.officialOutputUsd} | $${m.gatewayInputUsd} / $${m.gatewayOutputUsd} | ${cacheStr} | ${m.savingsPercent}% |`
    );
  }
  return lines.join("\n");
}

export function formatEstimateMarkdown(rows) {
  const lines = [
    "| Model | Official Cost | Gateway Cost | Net Savings | Discount |",
    "| --- | ---: | ---: | ---: | ---: |",
  ];
  for (const r of rows) {
    lines.push(
      `| \`${r.model}\` | $${r.officialUsd.toFixed(2)} | $${r.gatewayUsd.toFixed(2)} | $${r.savedUsd.toFixed(2)} | ${r.effectiveSavingsPct}% |`
    );
  }
  return lines.join("\n");
}

export function round2(n) {
  return Math.round(n * 100) / 100;
}

export function round4(n) {
  return Math.round(n * 10000) / 10000;
}
