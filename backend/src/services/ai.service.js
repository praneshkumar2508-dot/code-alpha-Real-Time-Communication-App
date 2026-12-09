import { env } from '../config/env.js';

function buildPrompt({ meeting, transcripts, notes, chatMessages, participants }) {
  const participantNames = (participants || []).map((p) => p.display_name).filter(Boolean);
  const transcriptBlock = (transcripts || [])
    .map((t) => `[${t.speaker_name}${t.is_bookmarked ? ' *BOOKMARKED*' : ''}]: ${t.text}`)
    .join('\n');
  const notesBlock = (notes || [])
    .map((n) => `- (${n.author_name}${n.is_bookmark ? ' *BOOKMARK*' : ''}): ${n.content}`)
    .join('\n');
  const chatBlock = (chatMessages || [])
    .slice(-50)
    .map((c) => `${c.sender_name}: ${c.content}`)
    .join('\n');

  return `You are VYRA Meeting Intelligence. Analyze ONLY the verified meeting evidence below and return strict JSON.
Do NOT invent facts, decisions, owners, or dates not grounded in the context. If no deadline is stated, set suggested_deadline to null.

Meeting Title: ${meeting.title}
Agenda: ${meeting.agenda || 'None provided'}
Participants: ${participantNames.join(', ') || 'Unknown'}

Transcript:
${transcriptBlock || '(No transcript recorded)'}

Meeting Notes & Bookmarks:
${notesBlock || '(No notes recorded)'}

Chat Highlights:
${chatBlock || '(No chat messages)'}

Return ONLY valid JSON matching this schema:
{
  "summary_text": "Concise 2-4 sentence executive summary grounded in the discussion.",
  "key_points": ["point 1", "point 2"],
  "decisions": [
    { "title": "Decision title", "rationale": "Grounded rationale", "decided_by": "Speaker or team" }
  ],
  "action_items": [
    {
      "title": "Actionable task title",
      "description": "Details from the meeting",
      "suggested_owner": "Participant name or empty string",
      "suggested_deadline": "YYYY-MM-DD or null",
      "priority": "LOW | MEDIUM | HIGH | CRITICAL"
    }
  ]
}`;
}

function parseJsonResponse(rawText) {
  const cleaned = String(rawText || '')
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  const parsed = JSON.parse(cleaned);
  return {
    summary_text: String(parsed.summary_text || '').trim(),
    key_points: Array.isArray(parsed.key_points) ? parsed.key_points.map(String).slice(0, 12) : [],
    decisions: Array.isArray(parsed.decisions) ? parsed.decisions.slice(0, 15) : [],
    action_items: Array.isArray(parsed.action_items) ? parsed.action_items.slice(0, 20) : []
  };
}

export function buildExtractiveFallback({ meeting, transcripts, notes, chatMessages }) {
  const allEntries = [
    ...(transcripts || []).map((t) => ({ author: t.speaker_name, text: t.text, bookmarked: t.is_bookmarked })),
    ...(notes || []).map((n) => ({ author: n.author_name, text: n.content, bookmarked: n.is_bookmark })),
    ...(chatMessages || []).map((c) => ({ author: c.sender_name, text: c.content, bookmarked: false }))
  ];

  if (allEntries.length === 0) {
    return {
      model_used: 'extractive-fallback',
      summary_text: `Meeting "${meeting.title}" had no recorded transcript, notes, or chat messages. Add meeting notes or enable consented live transcription to generate richer intelligence.`,
      key_points: meeting.agenda ? [`Agenda covered: ${meeting.agenda.slice(0, 200)}`] : [],
      decisions: [],
      action_items: []
    };
  }

  const keyPoints = [];
  const decisions = [];
  const actionItems = [];

  for (const entry of allEntries) {
    const text = entry.text.trim();
    const lower = text.toLowerCase();
    if (entry.bookmarked || keyPoints.length < 5) {
      keyPoints.push(`${entry.author}: ${text.slice(0, 180)}`);
    }
    if (/\b(decided|decision|approved|agreed|confirmed|chosen)\b/i.test(lower)) {
      decisions.push({
        title: text.slice(0, 120),
        rationale: `Captured from ${entry.author}`,
        decided_by: entry.author
      });
    }
    if (/\b(todo|action|will |need to|assign|follow up|deadline|by friday|by monday|implement|create|fix)\b/i.test(lower)) {
      actionItems.push({
        title: text.slice(0, 120),
        description: `Extracted from ${entry.author}: ${text}`,
        suggested_owner: entry.author,
        suggested_deadline: null,
        priority: /\b(urgent|asap|critical|blocker)\b/i.test(lower) ? 'HIGH' : 'MEDIUM'
      });
    }
  }

  return {
    model_used: 'extractive-fallback',
    summary_text: `Extractive summary for "${meeting.title}" across ${allEntries.length} captured entries (${transcripts?.length || 0} transcript segments, ${notes?.length || 0} notes, ${chatMessages?.length || 0} chat messages).`,
    key_points: Array.from(new Set(keyPoints)).slice(0, 8),
    decisions: decisions.slice(0, 10),
    action_items: actionItems.slice(0, 12)
  };
}

async function callGemini(prompt) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.geminiModel)}:generateContent?key=${encodeURIComponent(env.geminiApiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json'
      }
    })
  });
  if (!res.ok) {
    throw new Error(`Gemini API failed with status ${res.status}`);
  }
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('Gemini returned an empty response');
  return { ...parseJsonResponse(text), model_used: env.geminiModel };
}

async function callOpenAI(prompt) {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.openaiApiKey}`
    },
    body: JSON.stringify({
      model: env.openaiModel,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: 'You are a grounded meeting intelligence extractor returning strict JSON.' },
        { role: 'user', content: prompt }
      ]
    })
  });
  if (!res.ok) {
    throw new Error(`OpenAI API failed with status ${res.status}`);
  }
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error('OpenAI returned an empty response');
  return { ...parseJsonResponse(text), model_used: env.openaiModel };
}

export async function generateMeetingIntelligence(context) {
  const prompt = buildPrompt(context);

  try {
    if (env.aiProvider === 'openai' && env.openaiApiKey) {
      return await callOpenAI(prompt);
    }
    if (env.geminiApiKey) {
      return await callGemini(prompt);
    }
    if (env.openaiApiKey) {
      return await callOpenAI(prompt);
    }
  } catch (err) {
    console.warn('[VYRA AI] Provider call failed, falling back to extractive analyzer:', err.message);
  }

  return buildExtractiveFallback(context);
}
