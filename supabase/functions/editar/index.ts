// Edge Function "editar": la persona le pide un cambio a Claude en lenguaje
// natural y Claude devuelve la nueva versión del fotovideo (título, orden,
// pies, música, duración y formato).
import Anthropic from "npm:@anthropic-ai/sdk";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

// Solo fotos del bucket de este proyecto: <uuid>/<n>.jpg
const RUTA = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/\d{1,2}\.jpg$/i;
const MUSICAS = ["igual", "cumbia", "fiesta", "tranqui", "tevas", "happier", "movingup"];
const FORMATOS = ["4:5", "1:1", "16:9", "9:16"];

const SCHEMA = {
  type: "object",
  properties: {
    respuesta: { type: "string", description: "Una o dos frases, en tono amistoso, contando qué cambiaste" },
    titulo: { type: "string", description: "Título del fotovideo, máximo 40 caracteres" },
    fotos: {
      type: "array",
      description: "Todas las fotos en su nuevo orden",
      items: {
        type: "object",
        properties: {
          foto: { type: "integer", description: "Número de la foto en el orden actual, empezando en 1" },
          pie: { type: "string", description: "Pie de foto, máximo 90 caracteres; vacío si no debe llevar" },
        },
        required: ["foto", "pie"],
        additionalProperties: false,
      },
    },
    musica: { type: "string", enum: MUSICAS },
    segundos: { type: "integer", description: "Segundos que dura cada foto, entre 2 y 12" },
    formato: { type: "string", enum: FORMATOS },
  },
  required: ["respuesta", "titulo", "fotos", "musica", "segundos", "formato"],
  additionalProperties: false,
};

const SISTEMA = `Eres el editor de supahack, una app donde la gente arma fotovideos musicales para compartir con sus amigos.
Recibes las fotos del fotovideo, su configuración actual y un pedido de la persona. Devuelve la versión nueva completa.
- Cambia solo lo que el pedido implica y deja igual lo demás. Si no pide cambiar el orden, conserva el orden; la foto 1 es la portada.
- Músicas disponibles: cumbia (cumbia alegre, 96 bpm), fiesta (electrónica bailable, 124 bpm), tranqui (calmada, 84 bpm), tevas (pop latino, 96 bpm), happier (pop luminoso, 128 bpm), movingup (energética, 110 bpm). Usa "igual" para no cambiarla.
- Formatos: 4:5 (feed), 1:1 (cuadrado), 16:9 (horizontal), 9:16 (vertical).
- Los pies dicen qué se ve y dónde. Nombra lugares, monumentos o avenidas cuando los reconozcas con seguridad o cuando la persona te los diga; confía en lo que te diga la persona sobre sus fotos.
- Si el pedido no tiene que ver con editar el fotovideo, deja todo igual y explícalo con amabilidad en la respuesta.
Escribe en español de México.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);
  const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!apiKey) return json({ error: "Falta configurar la llave de Anthropic" }, 503);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Cuerpo inválido" }, 400);
  }
  const fotosIn = body.fotos as { path: string; caption?: string }[];
  const mensaje = typeof body.mensaje === "string" ? body.mensaje.trim().slice(0, 500) : "";
  if (!mensaje || !Array.isArray(fotosIn) || fotosIn.length < 1 || fotosIn.length > 15 || !fotosIn.every((f) => typeof f?.path === "string" && RUTA.test(f.path))) {
    return json({ error: "Parámetros inválidos" }, 400);
  }
  const n = fotosIn.length;
  const actual = {
    titulo: String(body.titulo ?? "").slice(0, 120),
    musica: String(body.musica ?? "").slice(0, 20),
    segundos: Number(body.segundos) || 6,
    formato: String(body.formato ?? "4:5").slice(0, 5),
    pies: fotosIn.map((f, i) => ({ foto: i + 1, pie: String(f.caption ?? "").slice(0, 120) })),
  };

  const base = `${Deno.env.get("SUPABASE_URL")}/storage/v1/object/public/media`;
  const content: Anthropic.ContentBlockParam[] = [];
  fotosIn.forEach((f, i) => {
    content.push({ type: "text", text: `Foto ${i + 1}:` });
    content.push({ type: "image", source: { type: "url", url: `${base}/${f.path}` } });
  });
  content.push({
    type: "text",
    text: `Configuración actual:\n${JSON.stringify(actual, null, 2)}\n\nPedido de la persona:\n<pedido>\n${mensaje}\n</pedido>`,
  });

  const client = new Anthropic({ apiKey, timeout: 45_000, maxRetries: 1 });
  try {
    const response = await client.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 4000,
      system: SISTEMA,
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
      messages: [{ role: "user", content }],
    });
    if (response.stop_reason === "refusal") return json({ error: "Claude no quiso hacer ese cambio" }, 422);
    const text = response.content.find((b) => b.type === "text");
    if (!text || text.type !== "text") return json({ error: "Respuesta vacía" }, 502);
    const d = JSON.parse(text.text) as {
      respuesta: string; titulo: string; fotos: { foto: number; pie: string }[];
      musica: string; segundos: number; formato: string;
    };

    // El orden nuevo solo vale si incluye todas las fotos una vez.
    const vistos = new Set(d.fotos.map((f) => f.foto));
    const completo = d.fotos.length === n && vistos.size === n && d.fotos.every((f) => f.foto >= 1 && f.foto <= n);
    const orden = completo ? d.fotos : fotosIn.map((_, i) => ({ foto: i + 1, pie: d.fotos.find((f) => f.foto === i + 1)?.pie ?? "" }));

    return json({
      reply: d.respuesta.slice(0, 400),
      title: d.titulo.slice(0, 60) || actual.titulo,
      photos: orden.map((f) => ({ path: fotosIn[f.foto - 1].path, caption: f.pie.slice(0, 110) })),
      track: MUSICAS.includes(d.musica) ? d.musica : "igual",
      seconds: Math.min(12, Math.max(2, Math.round(d.segundos) || 6)),
      aspect: FORMATOS.includes(d.formato) ? d.formato : "4:5",
    });
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) return json({ error: "Llave de Anthropic inválida" }, 503);
    if (error instanceof Anthropic.RateLimitError) return json({ error: "Claude está ocupado; intenta en un momento" }, 429);
    if (error instanceof Anthropic.APIError) return json({ error: `Claude respondió ${error.status}` }, 502);
    return json({ error: error instanceof Error ? error.message : "Error desconocido" }, 500);
  }
});
