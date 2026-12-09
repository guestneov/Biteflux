import { GoogleGenAI } from '@google/genai';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });

const PROMPT = [
  'Identify each distinct food item or dish visible in this meal photo (including Indian dishes, breads, curries, eggs, meats, rice, salads, or drinks) and estimate realistic portion nutrients.',
  'Return ONLY a valid JSON array of objects with exact keys: name (string with estimated portion), kcal (number), p (protein g), c (carbs g), f (fat g), fib (fiber g), s (added sugar g).'
].join(' ');

export default async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405);
  }

  try {
    const payload = await req.json().catch(() => ({}));
    const base64 = String(payload.base64 || '').trim();
    const mimeType = String(payload.mimeType || 'image/jpeg').trim();

    if (!base64) return json({ error: 'Missing image data.' }, 400);
    if (base64.length > 10 * 1024 * 1024) {
      return json({ error: 'Image too large. Please use a smaller photo.' }, 413);
    }

    const ai = new GoogleGenAI({});
    const response = await ai.models.generateContent({
      model: 'gemini-flash-latest',
      contents: [
        {
          role: 'user',
          parts: [{ text: PROMPT }, { inlineData: { mimeType, data: base64 } }]
        }
      ]
    });

    const rawText = response.text || '';
    const jsonMatch = rawText.match(/\[[\s\S]*\]/);
    if (!jsonMatch) {
      return json({ error: 'Could not parse food items from model response.' }, 502);
    }

    const items = JSON.parse(jsonMatch[0]).map((x) => ({
      name: String(x.name || 'Detected Food'),
      kcal: Number(x.kcal) || 0,
      p: Number(x.p) || 0,
      c: Number(x.c) || 0,
      f: Number(x.f) || 0,
      fib: Number(x.fib) || 0,
      s: Number(x.s) || 0
    }));

    return json({ items });
  } catch (err) {
    return json({ error: err?.message || 'Unexpected server error' }, 500);
  }
};
