export const aiDefaults = {
  baseUrl: "https://openrouter.ai/api",
  model: "~typesafe/jev-latest",
};

export type AiSettings = typeof aiDefaults & { configured: boolean };
export type AiInput = typeof aiDefaults & { apiKey: string };
