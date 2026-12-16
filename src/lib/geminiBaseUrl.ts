/**
 * Gemini Base URL 规范化工具。
 *
 * 与后端 `gsuid_core/ai_core/configs/models.py` 中的 `_GEMINI_BASE_URL_SUFFIXES`
 * 与 `normalize_gemini_base_url` 保持同源：google-genai SDK 与前端模型探测都会
 * 自行拼接 `/v1beta/models/...`，若用户误填了版本/models 后缀，需先剥离。
 */
export const GEMINI_BASE_URL_SUFFIXES = [
  '/v1beta/models',
  '/v1alpha/models',
  '/v1/models',
  '/v1beta',
  '/v1alpha',
  '/v1',
] as const;

function stripTrailingSlashes(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

/** 检测 Gemini Base URL 是否误带了 SDK 会自拼的版本/models 后缀。 */
export function hasGeminiBaseUrlSuffix(baseUrl: string): boolean {
  const cleaned = stripTrailingSlashes(baseUrl).toLowerCase();
  if (!cleaned) return false;
  return GEMINI_BASE_URL_SUFFIXES.some((suffix) => cleaned.endsWith(suffix));
}

/** 剥离 Gemini Base URL 末尾的 `/v1beta/models` 等后缀（用于在线探测模型列表）。 */
export function stripGeminiBaseUrlSuffix(baseUrl: string): string {
  let cleaned = stripTrailingSlashes(baseUrl);
  const lower = cleaned.toLowerCase();
  for (const suffix of GEMINI_BASE_URL_SUFFIXES) {
    if (lower.endsWith(suffix)) {
      cleaned = stripTrailingSlashes(cleaned.slice(0, -suffix.length));
      break;
    }
  }
  return cleaned;
}
