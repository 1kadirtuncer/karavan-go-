import Anthropic from "@anthropic-ai/sdk";

export type ModelMessage = Anthropic.Beta.BetaMessageParam;
export type ModelTool = Anthropic.Beta.BetaTool;

export interface ModelRequest {
  system: string;
  tools: ModelTool[];
  messages: ModelMessage[];
}

export interface ModelReply {
  content: Anthropic.Beta.BetaContentBlock[];
  stop_reason: Anthropic.Beta.BetaStopReason | null;
  usage: { input_tokens: number; output_tokens: number };
}

export interface AssistantModel {
  reply(request: ModelRequest, onText: (text: string) => void, signal: AbortSignal): Promise<ModelReply>;
}

export function claudeModel({ apiKey, model }: { apiKey: string; model: string }): AssistantModel {
  // Adres ve kimlik açıkça verilir: makinedeki başka Claude ayarları kullanılmasın.
  const client = new Anthropic({ apiKey, authToken: null, baseURL: "https://api.anthropic.com" });
  return {
    async reply({ system, tools, messages }, onText, signal) {
      const stream = client.beta.messages.stream(
        {
          model,
          max_tokens: 16000,
          system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
          tools,
          messages,
          cache_control: { type: "ephemeral" },
          output_config: { effort: "medium" },
          // Talimat bir sürümde değişirse eski sohbetlerin düşünme blokları hata vermek yerine atılır.
          thinking: { type: "adaptive", block_binding: { prefix_mismatch_behavior: "drop_block" } },
          // Güvenlik süzgeci isteği geri çevirirse sunucu aynı çağrıda yedek modeli dener.
          fallbacks: "default",
          betas: ["server-side-fallback-2026-07-01", "thinking-binding-controls-2026-08-01"],
        },
        { signal },
      );
      stream.on("text", (delta) => onText(delta));
      const { content, stop_reason, usage } = await stream.finalMessage();
      return { content, stop_reason, usage };
    },
  };
}
