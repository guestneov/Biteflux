const MODEL_CANDIDATES = [
  'gemini-3.8-flash',
  'gemini-3.5-flash',
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash'
];

exports.handler = async function (event) {
  const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS'
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers, body: '' };
  }

  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: 'GEMINI_API_KEY is not configured in Netlify environment variables.' })
    };
  }

  try {
    const payload = JSON.parse(event.body || '{}');
    const base64 = String(payload.base64 || '').trim();
    const mimeType = String(payload.mimeType || 'image/jpeg').trim();

    if (!base64) {
      return { statusCode: 400, headers, body: JSON.stringify({ error: 'Missing image data.' }) };
    }
    if (base64.length > 10 * 1024 * 1024) {
      return { statusCode: 413, headers, body: JSON.stringify({ error: 'Image too large. Please use a smaller photo.' }) };
    }

    const prompt = [
      'Identify each distinct food item or dish visible in this meal photo (including Indian dishes, breads, curries, eggs, meats, rice, salads, or drinks) and estimate realistic portion nutrients.',
      'Return ONLY a valid JSON array of objects with exact keys: name (string with estimated portion), kcal (number), p (protein g), c (carbs g), f (fat g), fib (fiber g), s (added sugar g).'
    ].join(' ');

    const reqBody = JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            { inline_data: { mime_type: mimeType, data: base64 } }
          ]
        }
      ]
    });

    let geminiRes = null;
    let lastErrText = '';
    for (const model of MODEL_CANDIDATES) {
      geminiRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: reqBody
        }
      );
      if (geminiRes.ok) break;
      lastErrText = await geminiRes.text();
      if (geminiRes.status !== 404) break;
    }

    if (!geminiRes || !geminiRes.ok) {
      const status = geminiRes ? geminiRes.status : 500;
      return {
        statusCode: status,
        headers,
        body: JSON.stringify({ error: `Gemini API error (${status})`, details: lastErrText.slice(0, 300) })
      };
    }

    const data = await geminiRes.json();
    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const jsonMatch = rawText.match(/\[[\s\S]*\]/);
    if (!jsonMatch) {
      return {
        statusCode: 502,
        headers,
        body: JSON.stringify({ error: 'Could not parse food items from model response.' })
      };
    }

    const items = JSON.parse(jsonMatch[0]).map(x => ({
      name: String(x.name || 'Detected Food'),
      kcal: Number(x.kcal) || 0,
      p: Number(x.p) || 0,
      c: Number(x.c) || 0,
      f: Number(x.f) || 0,
      fib: Number(x.fib) || 0,
      s: Number(x.s) || 0
    }));

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ items })
    };
  } catch (err) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: err.message || 'Unexpected server error' })
    };
  }
};
