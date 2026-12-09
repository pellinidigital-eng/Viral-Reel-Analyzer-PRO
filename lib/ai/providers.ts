import type { AiProvider, AiRequest } from "./types.ts";

/** Provider OpenAI via fetch (nessun SDK). Usato solo lato server e solo se l'AI e abilitata. */
export function createOpenAiProvider(apiKey: string, fetchImpl: typeof fetch = fetch): AiProvider {
  return {
    name: "openai",
    async complete(request: AiRequest, signal?: AbortSignal) {
      const response = await fetchImpl("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model: request.model,
          messages: [
            { role: "system", content: request.system },
            { role: "user", content: request.user }
          ],
          response_format: { type: "json_object" },
          max_completion_tokens: request.maxOutputTokens,
          // I modelli di ragionamento fatturano i token di ragionamento come output: si invia solo se configurato (PD_AI_REASONING_EFFORT).
          ...(request.reasoningEffort ? { reasoning_effort: request.reasoningEffort } : {})
        }),
        cache: "no-store",
        redirect: "error",
        signal
      });
      // Non registriamo mai il corpo dell'errore: potrebbe contenere dati del cliente.
      if (!response.ok) throw new Error(`openai_http_${response.status}`);
      const data = (await response.json()) as {
        choices?: { message?: { content?: unknown } }[];
        usage?: { prompt_tokens?: unknown; completion_tokens?: unknown };
      };
      const text = data.choices?.[0]?.message?.content;
      if (typeof text !== "string" || text.length === 0) throw new Error("openai_empty");
      const inTok = Number(data.usage?.prompt_tokens);
      const outTok = Number(data.usage?.completion_tokens);
      return {
        text,
        usage: {
          inputTokens: Number.isFinite(inTok) && inTok >= 0 ? Math.floor(inTok) : Math.ceil(request.system.length / 3 + request.user.length / 3),
          outputTokens: Number.isFinite(outTok) && outTok >= 0 ? Math.floor(outTok) : request.maxOutputTokens
        }
      };
    }
  };
}

/** Provider simulato per i test automatici: nessuna rete, risposta decisa dal test. */
export function createSimulatedProvider(handler: (request: AiRequest) => string | Promise<string>, usage?: { inputTokens: number; outputTokens: number }): AiProvider {
  return {
    name: "simulated",
    async complete(request) {
      const text = await handler(request);
      return {
        text,
        usage: usage ?? { inputTokens: Math.ceil((request.system.length + request.user.length) / 3), outputTokens: Math.ceil(text.length / 3) }
      };
    }
  };
}
