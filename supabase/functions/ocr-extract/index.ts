import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "npm:@supabase/supabase-js@2.105.4";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3.25.76";
import {
  GatewayError,
  streamChatCompletion,
} from "npm:@lovable.dev/ai-gateway@0.3.8";
import type {} from "../_shared/ai-gateway/models.d.ts";

const MAX_BYTES = 10 * 1024 * 1024;
const BodySchema = z.object({
  dataUrl: z.string().min(1).max(15_000_000),
  mimeType: z.enum(["image/png", "image/jpeg", "image/webp", "image/gif", "application/pdf"]),
  fileName: z.string().trim().max(255).optional(),
});

const SYSTEM = `You analyse uploaded proof evidence. Report only what is actually visible; never invent activity, quality, identity, or completion.
Return plain text in exactly these sections:
VISIBLE EVIDENCE
- A concise factual description of the visible work, interface, document, code, or result.
- Note visible limitations or ambiguity when relevant.
EXTRACTED TEXT
- Transcribe readable text in order, preserving headings, lists, code, and table-like structure with line breaks.
- If there is no readable text, write "None".
Do not give a verdict or score. If the file is unreadable or empty, reply with the single word: EMPTY.`;

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Sign in before analysing evidence." }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    if (!supabaseUrl || !anonKey) return json({ error: "Evidence analysis is not configured." }, 500);

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) return json({ error: "Sign in before analysing evidence." }, 401);

    const parsed = BodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return json({ error: "Choose a PNG, JPG, WEBP, GIF, or PDF smaller than 10 MB." }, 400);
    }
    const { dataUrl, mimeType, fileName } = parsed.data;
    if (!dataUrl.startsWith(`data:${mimeType};base64,`)) {
      return json({ error: "The uploaded file could not be read. Choose it again." }, 400);
    }

    const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
    const approxBytes = Math.floor(base64.length * 3 / 4) - (base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0);
    if (approxBytes <= 0) return json({ error: "The uploaded file is empty." }, 400);
    if (approxBytes > MAX_BYTES) return json({ error: "File exceeds the 10 MB analysis limit." }, 413);

    const isPdf = mimeType === "application/pdf";
    const evidencePart = isPdf
      ? { type: "file" as const, file: { file_data: dataUrl, filename: fileName || "proof.pdf" } }
      : { type: "image_url" as const, image_url: { url: dataUrl, detail: "high" as const } };

    const stream = await streamChatCompletion({
      model: "google/gemini-3.8-flash",
      temperature: 0,
      messages: [
        { role: "system", content: SYSTEM },
        {
          role: "user",
          content: [
            { type: "text", text: `Analyse this ${isPdf ? "PDF" : "screenshot or image"} as proof evidence.` },
            evidencePart,
          ],
        },
      ],
    });

    let raw = "";
    let refusal = "";
    for await (const event of stream) {
      if (!("choices" in event)) continue;
      for (const choice of event.choices ?? []) {
        if (typeof choice.delta?.content === "string") raw += choice.delta.content;
        if (typeof choice.delta?.refusal === "string") refusal += choice.delta.refusal;
        if (choice.finish_reason === "error") throw new Error("Evidence analysis ended unexpectedly.");
      }
    }

    if (refusal.trim()) return json({ error: "The evidence could not be analysed. Try a clearer screenshot." }, 422);
    const text = raw.trim() === "EMPTY" ? "" : raw.trim();
    return json({
      text,
      chars: text.length,
      truncated: text.length > 20000,
      textPreview: text.slice(0, 20000),
    });
  } catch (error) {
    if (error instanceof GatewayError) {
      console.error("ocr-extract gateway failure", { code: error.code, status: error.httpStatus });
      if (error.httpStatus === 402) {
        return json({ error: "AI analysis needs workspace credits. Your proof has not been submitted." }, 402);
      }
      if (error.httpStatus === 429) {
        return json({ error: "Evidence analysis is busy. Try again shortly; your proof has not been submitted." }, 429);
      }
      return json({ error: "The evidence could not be analysed. Your proof has not been submitted." }, 502);
    }
    console.error("ocr-extract failure", error instanceof Error ? error.message : "unknown");
    return json({ error: "The evidence could not be analysed. Your proof has not been submitted." }, 500);
  }
});
