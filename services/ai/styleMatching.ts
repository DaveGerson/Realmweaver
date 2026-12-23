
import { generateText } from './core';

const MODEL_NAME = 'standard';

const STYLE_ANALYSIS_INSTRUCTIONS = `You are a literary analyst specializing in tabletop RPG content.
You will receive writing samples from a Game Master's campaign notes — NPC descriptions, location write-ups, and adventure hooks.
Analyze the DM's distinct voice and produce a concise style guide (200 words maximum) that could be handed to another writer to match this style for narration, description, and atmosphere.

Focus on:
- Voice and tone (e.g., gritty, whimsical, literary, terse, baroque)
- Vocabulary level (e.g., simple, elevated, archaic, modern)
- Sentence structure (e.g., short punchy sentences, long flowing prose, fragmented for effect)
- Use of metaphor and sensory detail
- Thematic preferences and recurring imagery
- Pacing of description (dense vs. sparse)

Scope boundary — state this explicitly in the style guide:
- The style guide governs narration, description, and atmosphere ONLY.
- Spoken NPC dialogue should remain plain, direct, and grounded rather than adopting literary metaphors, aphorisms, or stylized catchphrases.

Output ONLY the style guide text. No preamble, no headers, no bullet points unless the style itself calls for them.`;

/**
 * Analyzes a DM's writing samples and returns a concise style guide string
 * (200 words max) describing their voice, tone, and stylistic tendencies
 * for narration, description, and atmosphere.
 */
export async function analyzeWritingStyle(
  samples: string[],
  campaignContext?: string,
  signal?: AbortSignal,
): Promise<string> {
    const filteredSamples = samples.filter(s => s && s.trim().length > 20);
    if (filteredSamples.length === 0) {
        return '';
    }

    const samplesBlock = filteredSamples
        .map((s, i) => `--- Sample ${i + 1} ---\n${s.trim()}`)
        .join('\n\n');

  const prompt = `Analyze these writing samples from a TTRPG Game Master. Describe their voice, tone, vocabulary level, sentence structure, use of metaphor, and thematic preferences as a concise style guide (200 words max) that governs narration, description, and atmosphere, and note explicitly that spoken NPC dialogue should remain plain, direct, and grounded rather than adopting literary metaphors, aphorisms, or stylized catchphrases.\n\nWriting samples:\n\n${samplesBlock}`;

  const result = await generateText(prompt, MODEL_NAME, campaignContext, signal, STYLE_ANALYSIS_INSTRUCTIONS);
    // Trim and cap at 1200 chars (~200 words) as a safety measure
    return result.trim().slice(0, 1200);
}
