import type { Article, Campaign } from '../types/index';

export type CitedLorePredicate =
  | 'LOCATED_IN'
  | 'ALLIED_WITH'
  | 'OPPOSES'
  | 'CONTROLS'
  | 'CREATOR_OF'
  | 'ASSOCIATED_WITH'
  | 'RUMORED_LINK';

export type CitedLoreDerivationKind = 'extracted' | 'reported' | 'inferred';

export interface CitedLoreSourceBinding {
  articleId: string;
  sourceFingerprint: string;
  startOffset: number;
  endOffset: number;
  excerpt: string;
}

export interface CitedLoreCandidate {
  id: string;
  subjectId: string;
  subjectName: string;
  subjectType: string;
  predicate: CitedLorePredicate;
  objectId?: string;
  objectName: string;
  objectType?: string;
  derivationKind: CitedLoreDerivationKind;
  statement: string;
  sourceBinding: CitedLoreSourceBinding;
}

export type SourceBindingStatusKind = 'exact' | 'relocated' | 'stale';

export interface SourceBindingStatus {
  status: SourceBindingStatusKind;
  currentOffset?: number;
}

interface CatalogEntity {
  id: string;
  name: string;
  type: string;
}

interface SurfaceEntry {
  surfaceLower: string;
  entity: CatalogEntity;
}

interface SpanSlice {
  startOffset: number;
  endOffset: number;
  text: string;
}

interface EntityOccurrence {
  entity: CatalogEntity;
  matchStart: number;
  matchEnd: number;
}

const REPORTED_MARKER_RE =
  /\b(according to|claims?|claimed|claiming|reports?|reported|reporting|reportedly|rumors?|rumored|rumours?|rumoured|whispers?|whispered|chronicles?|annals|accounts?|survivors?|witness(?:es)?|accuses?|accused|accusing|blames?|blamed|blaming|alleges?|alleged|allegedly|credits?|credited|disagrees?|disagreed|disputes?|disputed|contradicts?|contradicted|denies|denied|believes?|believed|suspects?|suspected|legends?|myths?|tradition holds|hearsay|unconfirmed|purportedly|supposedly|said to|says that|said that|insists?|insisted|testimon(?:y|ies))\b/i;

const INFERRED_MARKER_RE =
  /\b(therefore|thus|hence|consequently|as a result|implies|implying|implied|suggests?|suggesting|suggested|indicates?|indicating|indicated|points? to|pointing to|because|since|so that|must have|may have|might have|would mean|likely|probably|presumably|apparently|evidently)\b/i;

const PRONOUN_SUBJECT_RE =
  /\b(they|them|their|he|him|his|she|her|it|its|the faction|the guild|the order|the city|the town|the tower)\b/i;

const PASSIVE_CONTROLS_RE =
  /\b(?:is|are|was|were)\s+(?:controlled|ruled|governed|commanded|owned|held|kept|guarded|led|headed|dominated|overseen|administered)\s+by\b/i;

const PASSIVE_CREATOR_RE =
  /\b(?:is|are|was|were)\s+(?:created|built|forged|founded|crafted|made|authored|written|constructed|established|designed|invented)\s+by\b/i;

/**
 * Deterministic synchronous FNV-1a 64-bit fingerprint (encoded as 16 hex chars)
 * for pinning candidate citations to a specific manuscript snapshot.
 */
export function computeSourceFingerprint(content: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < content.length; i++) {
    const code = content.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code ^ (i & 0xff);
    h2 = Math.imul(h2, 0x01000193);
  }
  const hex1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const hex2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `fnv1a:${hex1}${hex2}`;
}

function collectCampaignEntities(article: Article, campaign?: Campaign): SurfaceEntry[] {
  if (!campaign) return [];
  const rawEntities: CatalogEntity[] = [];

  for (const npc of campaign.npcs || []) {
    if (npc?.id && npc?.name?.trim()) {
      rawEntities.push({ id: npc.id, name: npc.name.trim(), type: 'npc' });
    }
  }
  for (const loc of campaign.locations || []) {
    if (loc?.id && loc?.name?.trim()) {
      rawEntities.push({ id: loc.id, name: loc.name.trim(), type: 'location' });
    }
  }
  for (const fac of campaign.factions || []) {
    if (fac?.id && fac?.name?.trim()) {
      rawEntities.push({ id: fac.id, name: fac.name.trim(), type: 'faction' });
    }
  }
  for (const item of campaign.items || []) {
    if (item?.id && item?.name?.trim()) {
      rawEntities.push({ id: item.id, name: item.name.trim(), type: 'item' });
    }
  }
  for (const plot of campaign.plots || []) {
    if (plot?.id && plot?.title?.trim()) {
      rawEntities.push({ id: plot.id, name: plot.title.trim(), type: 'plot' });
    }
  }
  for (const adv of campaign.adventures || []) {
    if (adv?.id && adv?.title?.trim()) {
      rawEntities.push({ id: adv.id, name: adv.title.trim(), type: 'adventure' });
    }
  }
  for (const art of campaign.articles || []) {
    if (art?.id && art.id !== article.id && art?.title?.trim()) {
      rawEntities.push({ id: art.id, name: art.title.trim(), type: 'article' });
    }
  }
  for (const pc of campaign.playerCharacters || []) {
    const pcName = pc?.characterSocial?.characterName?.trim() || (pc as { name?: string })?.name?.trim();
    if (pc?.id && pcName) {
      rawEntities.push({ id: pc.id, name: pcName, type: 'playerCharacter' });
    }
  }
  for (const secret of campaign.secrets || []) {
    if (secret?.id && secret?.title?.trim()) {
      rawEntities.push({ id: secret.id, name: secret.title.trim(), type: 'secret' });
    }
  }

  // Group by normalized surface form to avoid auto-linking ambiguous duplicate names (P07).
  const bySurface = new Map<string, Map<string, CatalogEntity>>();
  const registerSurface = (surface: string, entity: CatalogEntity) => {
    const normalized = surface.trim().toLowerCase();
    if (normalized.length < 2) return;
    let bucket = bySurface.get(normalized);
    if (!bucket) {
      bucket = new Map<string, CatalogEntity>();
      bySurface.set(normalized, bucket);
    }
    bucket.set(entity.id, entity);
  };

  for (const entity of rawEntities) {
    registerSurface(entity.name, entity);
    if (/^the\s+/i.test(entity.name)) {
      const stripped = entity.name.replace(/^the\s+/i, '').trim();
      if (stripped.length >= 3) {
        registerSurface(stripped, entity);
      }
    }
  }

  const unambiguous: SurfaceEntry[] = [];
  for (const [surfaceLower, bucket] of bySurface.entries()) {
    if (bucket.size === 1) {
      const [entity] = bucket.values();
      unambiguous.push({ surfaceLower, entity });
    }
  }

  // Longest surface first so full names match before shorter substrings.
  unambiguous.sort((a, b) => b.surfaceLower.length - a.surfaceLower.length || a.surfaceLower.localeCompare(b.surfaceLower));
  return unambiguous;
}

function trimSpan(content: string, rawStart: number, rawEnd: number): SpanSlice | null {
  let startOffset = rawStart;
  let endOffset = rawEnd;
  while (startOffset < endOffset && /\s/.test(content[startOffset])) {
    startOffset++;
  }
  while (endOffset > startOffset && /\s/.test(content[endOffset - 1])) {
    endOffset--;
  }
  if (startOffset >= endOffset) return null;
  return {
    startOffset,
    endOffset,
    text: content.slice(startOffset, endOffset),
  };
}

function splitParagraphs(content: string): SpanSlice[] {
  const paragraphs: SpanSlice[] = [];
  const lineSplitRe = /\n\s*\n+|\r?\n/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = lineSplitRe.exec(content)) !== null) {
    const slice = trimSpan(content, lastIndex, match.index);
    if (slice) paragraphs.push(slice);
    lastIndex = match.index + match[0].length;
  }
  const tail = trimSpan(content, lastIndex, content.length);
  if (tail) paragraphs.push(tail);
  return paragraphs;
}

function splitSentences(content: string, paragraph: SpanSlice): SpanSlice[] {
  const sentences: SpanSlice[] = [];
  const sub = paragraph.text;
  const punctRe = /[.!?]+(?=\s+|$)/g;
  let lastLocal = 0;
  let match: RegExpExecArray | null;
  while ((match = punctRe.exec(sub)) !== null) {
    const endLocal = match.index + match[0].length;
    const slice = trimSpan(content, paragraph.startOffset + lastLocal, paragraph.startOffset + endLocal);
    if (slice) sentences.push(slice);
    lastLocal = endLocal;
  }
  if (lastLocal < sub.length) {
    const tail = trimSpan(content, paragraph.startOffset + lastLocal, paragraph.endOffset);
    if (tail) sentences.push(tail);
  }
  return sentences;
}

function splitCompoundClauses(content: string, sentence: SpanSlice): SpanSlice[] {
  // Split compound opposing clauses (", while ...", ", whereas ...", ", but ...", or "; " without inference connector)
  const clauseBoundaryRe =
    /(?:;\s+(?!therefore\b|thus\b|hence\b|consequently\b|so\b)|,\s+(?=(?:while|whereas|but|yet|although|though)\b))/gi;
  const sub = sentence.text;
  const slices: SpanSlice[] = [];
  let lastLocal = 0;
  let match: RegExpExecArray | null;
  while ((match = clauseBoundaryRe.exec(sub)) !== null) {
    const slice = trimSpan(content, sentence.startOffset + lastLocal, sentence.startOffset + match.index);
    if (slice) slices.push(slice);
    lastLocal = match.index + match[0].length;
  }
  if (slices.length === 0) return [sentence];
  const tail = trimSpan(content, sentence.startOffset + lastLocal, sentence.endOffset);
  if (tail) slices.push(tail);
  return slices;
}

function isWordBoundaryChar(ch: string | undefined): boolean {
  if (!ch) return true;
  return !/[\p{L}\p{N}_]/u.test(ch);
}

function findEntityOccurrences(text: string, surfaces: SurfaceEntry[]): EntityOccurrence[] {
  const lower = text.toLowerCase();
  const occupied: Array<[number, number]> = [];
  const found: EntityOccurrence[] = [];

  for (const { surfaceLower, entity } of surfaces) {
    let searchFrom = 0;
    while (searchFrom <= lower.length - surfaceLower.length) {
      const idx = lower.indexOf(surfaceLower, searchFrom);
      if (idx === -1) break;
      const endIdx = idx + surfaceLower.length;
      const prevChar = idx > 0 ? lower[idx - 1] : undefined;
      const nextChar = endIdx < lower.length ? lower[endIdx] : undefined;
      const boundaryBefore = isWordBoundaryChar(prevChar) || prevChar === '@';
      const boundaryAfter = isWordBoundaryChar(nextChar);

      if (boundaryBefore && boundaryAfter) {
        const overlaps = occupied.some(([s, e]) => idx < e && endIdx > s);
        if (!overlaps) {
          occupied.push([idx, endIdx]);
          found.push({
            entity,
            matchStart: idx,
            matchEnd: endIdx,
          });
        }
      }
      searchFrom = idx + 1;
    }
  }

  found.sort((a, b) => a.matchStart - b.matchStart);
  return found;
}

function classifyDerivationKind(spanText: string, forceInferred = false): CitedLoreDerivationKind {
  const hasInferred = INFERRED_MARKER_RE.test(spanText);
  const hasReported = REPORTED_MARKER_RE.test(spanText);

  if (forceInferred || hasInferred) {
    return 'inferred';
  }
  if (hasReported) {
    return 'reported';
  }
  return 'extracted';
}

function classifySegmentPredicate(segmentText: string): CitedLorePredicate | null {
  if (
    /\b(rumor(?:ed|s)?\s+(?:link|connection|tie|to\s+be\s+(?:linked|tied|connected|associated))|whisper(?:ed|s)?\s+(?:link|connection|tie|to\s+be\s+(?:linked|tied|connected))|secretly\s+(?:linked|tied|connected))\b/i.test(
      segmentText,
    )
  ) {
    return 'RUMORED_LINK';
  }
  if (
    /\b(controls?|controlled|controlling|rules?|ruled|ruling|governs?|governed|governing|commands?|commanded|commanding|owns?|owned|owning|holds?|held|holding|keeps?|kept|guards?|guarded|guarding|warden\s+of|master\s+of|lord\s+of|lady\s+of|leads?|led|leading|heads?|headed|dominates?|dominated|oversees?|oversaw|overseeing|administers?|administered)\b/i.test(
      segmentText,
    )
  ) {
    return 'CONTROLS';
  }
  if (
    /\b(opposes?|opposed|opposing|fights?|fought|fighting|battles?|battled|war(?:s|red)?\s+(?:with|against)|enem(?:y|ies)|rivals?|feuds?|feuded|betrays?|betrayed|accuses?|accused|accusing|blames?|blamed|blaming|attacks?|attacked|destroys?|destroyed|floods?|flooded|flooding|caused\s+the\s+flood|sabotages?|sabotaged|against|conflicts?\s+with|disagrees?\s+(?:with|about)|disputes?|disputed|hunts?|hunted|resists?|resisted|threatens?|threatened|condemns?|condemned|hostile\s+to)\b/i.test(
      segmentText,
    )
  ) {
    return 'OPPOSES';
  }
  if (
    /\b(allied\s+with|allies?\s+(?:of|with)|alliance\s+with|partners?\s+with|partnered\s+with|supports?|supported|supporting|aids?|aided|aiding|saves?|saved|saving|protects?|protected|protecting|defends?|defended|defending|serves?|served|serving|members?\s+of|belongs?\s+to|joined|sides?\s+with|sided\s+with|backs?|backed|backing|funds?|funded|funding|loyal\s+to|trusted\s+by|friends?\s+(?:of|with)|collaborates?\s+with|conspires?\s+with)\b/i.test(
      segmentText,
    )
  ) {
    return 'ALLIED_WITH';
  }
  if (
    /\b(creates?|created|creating|creator\s+of|builds?|built|building|builder\s+of|forges?|forged|forging|founds?|founded|founding|founder\s+of|crafts?|crafted|crafting|makes?|made|making|maker\s+of|authors?|authored|wrote|writes?|written|casts?|constructed|establishes?|established|designs?|designed|invents?|invented)\b/i.test(
      segmentText,
    )
  ) {
    return 'CREATOR_OF';
  }
  if (
    /\b(located\s+(?:in|at)|stands?\s+(?:in|at|on|above|within)|situated\s+(?:in|at)|resides?\s+(?:in|at)|lives?\s+(?:in|at)|dwells?\s+(?:in|at)|based\s+(?:in|at)|stationed\s+(?:in|at)|found\s+(?:in|at)|headquartered\s+(?:in|at)|harbor\s+of|district\s+of|ward\s+of|heart\s+of|beneath|inside|within)\b/i.test(
      segmentText,
    )
  ) {
    return 'LOCATED_IN';
  }
  return null;
}

function classifyPredicate(
  subject: CatalogEntity,
  object: CatalogEntity,
  betweenText: string,
  fullSpanText: string,
): CitedLorePredicate {
  const fromBetween = classifySegmentPredicate(betweenText);
  if (fromBetween) return fromBetween;

  if (object.type === 'location' && /\b(in|at|within|beneath|under|near|across|from|into|throughout)\b/i.test(betweenText)) {
    return 'LOCATED_IN';
  }

  const fromFull = classifySegmentPredicate(fullSpanText);
  if (fromFull) return fromFull;

  if (/\b(rumor|rumors|rumored|rumour|rumours|rumoured|whisper|whispers|whispered)\b/i.test(fullSpanText)) {
    return 'RUMORED_LINK';
  }

  if (object.type === 'location' && subject.type !== 'location' && /\b(in|at|within|beneath)\b/i.test(fullSpanText)) {
    return 'LOCATED_IN';
  }

  return 'ASSOCIATED_WITH';
}

function formatStatement(
  subjectName: string,
  predicate: CitedLorePredicate,
  objectName: string,
  derivationKind: CitedLoreDerivationKind,
): string {
  const verbPhrase: Record<CitedLorePredicate, string> = {
    LOCATED_IN: 'is located in',
    ALLIED_WITH: 'is allied with',
    OPPOSES: 'opposes',
    CONTROLS: 'controls',
    CREATOR_OF: 'created',
    ASSOCIATED_WITH: 'is associated with',
    RUMORED_LINK: 'has a rumored link to',
  };
  const core = `${subjectName} ${verbPhrase[predicate]} ${objectName}`;
  if (derivationKind === 'reported') {
    return `Reported account: ${core}`;
  }
  if (derivationKind === 'inferred') {
    return `Inferred: ${core}`;
  }
  return core;
}

/**
 * Extracts deterministic, source-bound semantic candidates from an article's prose
 * against existing campaign entities.
 */
export function extractCitedLoreCandidates(article: Article, campaign: Campaign): CitedLoreCandidate[] {
  const content = article?.content ?? '';
  if (!content.trim()) return [];

  const surfaces = collectCampaignEntities(article, campaign);
  if (surfaces.length === 0) return [];

  const sourceFingerprint = computeSourceFingerprint(content);
  const candidates: CitedLoreCandidate[] = [];
  const seenKeys = new Set<string>();

  const pushCandidate = (
    subject: CatalogEntity,
    object: CatalogEntity,
    predicate: CitedLorePredicate,
    derivationKind: CitedLoreDerivationKind,
    span: SpanSlice,
  ) => {
    if (subject.id === object.id) return;
    const dedupeKey = `${subject.id}|${predicate}|${object.id}|${span.startOffset}|${span.endOffset}`;
    if (seenKeys.has(dedupeKey)) return;
    seenKeys.add(dedupeKey);

    const excerpt = content.slice(span.startOffset, span.endOffset);
    candidates.push({
      id: `cited:${article.id}:${subject.id}:${predicate}:${object.id}:${derivationKind}:${span.startOffset}`,
      subjectId: subject.id,
      subjectName: subject.name,
      subjectType: subject.type,
      predicate,
      objectId: object.id,
      objectName: object.name,
      objectType: object.type,
      derivationKind,
      statement: formatStatement(subject.name, predicate, object.name, derivationKind),
      sourceBinding: {
        articleId: article.id,
        sourceFingerprint,
        startOffset: span.startOffset,
        endOffset: span.endOffset,
        excerpt,
      },
    });
  };

  const extractFromSpan = (
    span: SpanSlice,
    occurrences: EntityOccurrence[],
    fallbackSubject?: CatalogEntity,
    forceInferred = false,
  ) => {
    const derivationKind = classifyDerivationKind(span.text, forceInferred);

    if (occurrences.length === 1 && fallbackSubject && fallbackSubject.id !== occurrences[0].entity.id) {
      const only = occurrences[0];
      const predicate = classifyPredicate(fallbackSubject, only.entity, span.text, span.text);
      pushCandidate(fallbackSubject, only.entity, predicate, derivationKind, span);
      return;
    }

    // Deduplicate consecutive identical entity mentions while preserving order
    const distinctInOrder: EntityOccurrence[] = [];
    for (const occ of occurrences) {
      if (distinctInOrder.length === 0 || distinctInOrder[distinctInOrder.length - 1].entity.id !== occ.entity.id) {
        distinctInOrder.push(occ);
      }
    }

    if (distinctInOrder.length < 2) return;

    const leadSubject = distinctInOrder[0].entity;

    for (let i = 0; i < distinctInOrder.length - 1; i++) {
      const first = distinctInOrder[i];
      const second = distinctInOrder[i + 1];
      const betweenText = span.text.slice(first.matchEnd, second.matchStart);
      const contextStart = i === 0 ? 0 : first.matchStart;
      const contextEnd = i === distinctInOrder.length - 2 ? span.text.length : second.matchEnd;
      const pairContextText = span.text.slice(contextStart, contextEnd);

      // Handle passive constructions ("X is controlled by Y", "X was built by Y")
      if (PASSIVE_CONTROLS_RE.test(betweenText)) {
        pushCandidate(second.entity, first.entity, 'CONTROLS', derivationKind, span);
        continue;
      }
      if (PASSIVE_CREATOR_RE.test(betweenText)) {
        pushCandidate(second.entity, first.entity, 'CREATOR_OF', derivationKind, span);
        continue;
      }

      // When i >= 1, check whether the segment between first and second is a spatial modifier
      // on `first` (e.g. "the Bell Tower in Brasswater") or a second clause/verb whose subject is `leadSubject`.
      const isSpatialModifierOnFirst =
        second.entity.type === 'location' &&
        /^\s*(?:in|at|within|beneath|under|near|of)\s+(?:the\s+)?$/i.test(betweenText);

      const effectiveSubject = i === 0 || isSpatialModifierOnFirst ? first.entity : leadSubject;
      const predicate = classifyPredicate(effectiveSubject, second.entity, betweenText, pairContextText);
      pushCandidate(effectiveSubject, second.entity, predicate, derivationKind, span);
    }
  };

  const paragraphs = splitParagraphs(content);

  for (const paragraph of paragraphs) {
    const sentences = splitSentences(content, paragraph);
    let lastLeadEntity: CatalogEntity | undefined;
    let prevSingleSentence: { span: SpanSlice; entity: CatalogEntity } | undefined;

    for (const sentence of sentences) {
      const clauses = splitCompoundClauses(content, sentence);
      const clauseOccurrences = clauses.map(c => ({
        clause: c,
        occurrences: findEntityOccurrences(c.text, surfaces),
      }));

      // Use clause-level splitting when multiple clauses carry entity mentions
      const clausesWithEntities = clauseOccurrences.filter(c => c.occurrences.length > 0);
      if (clauses.length > 1 && clausesWithEntities.length >= 2) {
        let clauseLead = lastLeadEntity;
        for (const { clause, occurrences } of clauseOccurrences) {
          if (occurrences.length >= 2) {
            extractFromSpan(clause, occurrences);
            clauseLead = occurrences[0].entity;
          } else if (occurrences.length === 1 && clauseLead && clauseLead.id !== occurrences[0].entity.id) {
            extractFromSpan(clause, occurrences, clauseLead);
          }
        }
        if (clauseLead) lastLeadEntity = clauseLead;
        prevSingleSentence = undefined;
        continue;
      }

      const occurrences = findEntityOccurrences(sentence.text, surfaces);
      if (occurrences.length >= 2) {
        extractFromSpan(sentence, occurrences);
        lastLeadEntity = occurrences[0].entity;
        prevSingleSentence = undefined;
      } else if (occurrences.length === 1) {
        const currentEntity = occurrences[0].entity;
        const hasReported = REPORTED_MARKER_RE.test(sentence.text);
        const hasInferred = INFERRED_MARKER_RE.test(sentence.text);
        const hasPronoun = PRONOUN_SUBJECT_RE.test(sentence.text);

        if (hasReported && hasPronoun && lastLeadEntity && lastLeadEntity.id !== currentEntity.id) {
          extractFromSpan(sentence, occurrences, lastLeadEntity, false);
          prevSingleSentence = undefined;
        } else if (
          prevSingleSentence &&
          prevSingleSentence.entity.id !== currentEntity.id &&
          (hasInferred || hasPronoun || INFERRED_MARKER_RE.test(prevSingleSentence.span.text))
        ) {
          const combinedSpan: SpanSlice = {
            startOffset: prevSingleSentence.span.startOffset,
            endOffset: sentence.endOffset,
            text: content.slice(prevSingleSentence.span.startOffset, sentence.endOffset),
          };
          const predicate = classifyPredicate(prevSingleSentence.entity, currentEntity, sentence.text, combinedSpan.text);
          pushCandidate(prevSingleSentence.entity, currentEntity, predicate, 'inferred', combinedSpan);
          lastLeadEntity = prevSingleSentence.entity;
          prevSingleSentence = undefined;
        } else if (hasInferred && hasPronoun && lastLeadEntity && lastLeadEntity.id !== currentEntity.id) {
          extractFromSpan(sentence, occurrences, lastLeadEntity, true);
          prevSingleSentence = undefined;
        } else {
          lastLeadEntity = currentEntity;
          prevSingleSentence = { span: sentence, entity: currentEntity };
        }
      }
    }
  }

  return candidates;
}

/**
 * Verifies whether a candidate's bound excerpt still matches the current article content
 * at its original offsets ('exact'), moved to a new offset ('relocated'), or was edited ('stale').
 */
export function verifyCandidateSourceBinding(
  candidate: CitedLoreCandidate,
  currentContent: string,
): SourceBindingStatus {
  const { startOffset, endOffset, excerpt } = candidate.sourceBinding;
  if (!excerpt) {
    return { status: 'stale' };
  }

  if (
    startOffset >= 0 &&
    endOffset >= startOffset &&
    currentContent.slice(startOffset, endOffset) === excerpt
  ) {
    return { status: 'exact', currentOffset: startOffset };
  }

  // Search for the closest verbatim occurrence if the passage shifted due to earlier edits.
  let bestIdx = -1;
  let bestDistance = Number.POSITIVE_INFINITY;
  let searchFrom = 0;
  while (searchFrom <= currentContent.length - excerpt.length) {
    const idx = currentContent.indexOf(excerpt, searchFrom);
    if (idx === -1) break;
    const distance = Math.abs(idx - startOffset);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestIdx = idx;
    }
    searchFrom = idx + 1;
  }

  if (bestIdx !== -1) {
    return { status: 'relocated', currentOffset: bestIdx };
  }

  return { status: 'stale' };
}
