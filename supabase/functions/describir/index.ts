// Edge Function "describir": Claude ve las fotos de un fotovideo y devuelve
// un título, el mejor orden y un pie de foto para cada una.
import Anthropic from "npm:@anthropic-ai/sdk";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_FOTOS = 15;

const SCHEMA = {
  type: "object",
  properties: {
    titulo: { type: "string", description: "Título corto y con chispa para el fotovideo, máximo 40 caracteres" },
    fotos: {
      type: "array",
      description: "Todas las fotos, en el orden en que deben aparecer",
      items: {
        type: "object",
        properties: {
          foto: { type: "integer", description: "Número de la foto tal como se recibió, empezando en 1" },
          pie: { type: "string", description: "Pie de foto de máximo 90 caracteres" },
        },
        required: ["foto", "pie"],
        additionalProperties: false,
      },
    },
  },
  required: ["titulo", "fotos"],
  additionalProperties: false,
};

const INSTRUCCIONES = `Eres el editor de un fotovideo musical que alguien va a compartir con sus amigos por mensaje.
Vas a recibir sus fotos numeradas. Con ellas:
- Ponle al fotovideo un título corto y con chispa (máximo 40 caracteres), del tipo que da gusto ver en la vista previa de una liga. Nada genérico como "Mis recuerdos".
- Decide el orden que cuente mejor la historia: abre con la foto más llamativa y cierra con una que deje buen sabor de boca.
- Escribe para cada foto un pie (máximo 90 caracteres) que diga qué se ve y dónde, con calidez y algo de humor. Si reconoces con seguridad un lugar, monumento, avenida o edificio (por ejemplo la Fuente de Petróleos, el Periférico o Chapultepec en la Ciudad de México), nómbralo. Si la persona dio contexto, úsalo y confía en él. No inventes nombres de personas ni lugares de los que no estés seguro.
Escribe en español de México. Incluye todas las fotos exactamente una vez.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);

  const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!apiKey) return json({ error: "Falta configurar la llave de Anthropic" }, 503);

  let id: unknown, count: unknown, contexto: unknown;
  try {
    ({ id, count, contexto } = await req.json());
  } catch {
    return json({ error: "Cuerpo inválido" }, 400);
  }
  if (typeof id !== "string" || !UUID.test(id) || !Number.isInteger(count) || (count as number) < 1 || (count as number) > MAX_FOTOS) {
    return json({ error: "Parámetros inválidos" }, 400);
  }
  const n = count as number;

  // Las fotos solo pueden venir del bucket público de este proyecto.
  const base = `${Deno.env.get("SUPABASE_URL")}/storage/v1/object/public/media/${id}`;
  const content: Anthropic.ContentBlockParam[] = [];
  for (let i = 0; i < n; i++) {
    content.push({ type: "text", text: `Foto ${i + 1}:` });
    content.push({ type: "image", source: { type: "url", url: `${base}/${i}.jpg` } });
  }
  const ctxTexto = typeof contexto === "string" ? contexto.trim().slice(0, 300) : "";
  content.push({
    type: "text",
    text: ctxTexto ? `${INSTRUCCIONES}\n\nContexto que dio la persona sobre estas fotos:\n<contexto>\n${ctxTexto}\n</contexto>` : INSTRUCCIONES,
  });

  const client = new Anthropic({ apiKey, timeout: 45_000, maxRetries: 1 });
  try {
    const response = await client.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 4000,
      output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA } },
      messages: [{ role: "user", content }],
    });
    if (response.stop_reason === "refusal") return json({ error: "Claude no quiso describir estas fotos" }, 422);

    const text = response.content.find((b) => b.type === "text");
    if (!text || text.type !== "text") return json({ error: "Respuesta vacía" }, 502);
    const data = JSON.parse(text.text) as { titulo: string; fotos: { foto: number; pie: string }[] };

    // Solo se acepta el orden si es una permutación completa de las fotos.
    const vistos = new Set(data.fotos.map((f) => f.foto));
    const completo = data.fotos.length === n && vistos.size === n && data.fotos.every((f) => f.foto >= 1 && f.foto <= n);
    const fotos = completo
      ? data.fotos.map((f) => ({ index: f.foto - 1, caption: f.pie.slice(0, 110) }))
      : Array.from({ length: n }, (_, i) => ({
          index: i,
          caption: (data.fotos.find((f) => f.foto === i + 1)?.pie ?? "").slice(0, 110),
        }));

    return json({ title: data.titulo.slice(0, 60), photos: fotos });
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) return json({ error: "Llave de Anthropic inválida" }, 503);
    if (error instanceof Anthropic.RateLimitError) return json({ error: "Claude está ocupado; intenta en un momento" }, 429);
    if (error instanceof Anthropic.APIError) return json({ error: `Claude respondió ${error.status}: ${error.message}` }, 502);
    return json({ error: error instanceof Error ? error.message : "Error desconocido" }, 500);
  }
});
