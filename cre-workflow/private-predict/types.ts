import { z } from "zod";

// EVM chain + contract configuration
const addressHex = z
  .string()
  .regex(/^0x[a-fA-F0-9]{40}$/u, "must be a 0x-prefixed 20-byte hex address");

const evmConfigSchema = z.object({
  chainSelectorName: z.string().min(1),
  marketAddresses: z.array(addressHex).min(1, "At least one market address required"),
  consumerAddress: addressHex,
  gasLimit: z
    .string()
    .regex(/^\d+$/, "gasLimit must be a numeric string")
    .refine((val) => Number(val) > 0, { message: "gasLimit must be > 0" }),
});

// Main workflow configuration (validated against config.json)
export const configSchema = z.object({
  geminiModel: z.string().min(1),
  openaiModel: z.string().min(1),
  geminiApiKey: z.string().min(1),
  openaiApiKey: z.string().min(1),
  evms: z.array(evmConfigSchema).min(1, "At least one EVM config is required"),
});

export type Config = z.infer<typeof configSchema>;

// Schema for validating AI model JSON output
export const AIResponseSchema = z.object({
  result: z.enum(["YES", "NO", "INCONCLUSIVE"]),
  confidence: z
    .number()
    .int()
    .min(0)
    .max(10_000, "confidence must be between 0 and 10000 inclusive"),
});

export type AIResult = z.infer<typeof AIResponseSchema>;

// Aggregated result from multi-model consensus
export interface AggregatedResult {
  isYesOutcome: boolean;
  confidence: number;
  responseId: string;
  consensus: "AGREE" | "DISAGREE";
}

// Gemini API response shape
export interface GeminiApiResponse {
  candidates: {
    content: {
      parts: { text: string }[];
    };
  }[];
  responseId: string;
}

// OpenAI API response shape
export interface OpenAIApiResponse {
  id: string;
  choices: {
    message: {
      content: string;
    };
  }[];
}
