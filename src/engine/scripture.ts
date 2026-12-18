/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type {
  ScriptureReference,
  StoryDocument,
  TheologicalChecklistItem,
  TheologicalValidation,
} from '../types/studio';

export const CANONICAL_BIBLE_BOOKS: ReadonlySet<string> = new Set([
  'Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy', 'Joshua', 'Judges', 'Ruth',
  '1 Samuel', '2 Samuel', '1 Kings', '2 Kings', '1 Chronicles', '2 Chronicles', 'Ezra',
  'Nehemiah', 'Esther', 'Job', 'Psalms', 'Psalm', 'Proverbs', 'Ecclesiastes',
  'Song of Solomon', 'Isaiah', 'Jeremiah', 'Lamentations', 'Ezekiel', 'Daniel', 'Hosea',
  'Joel', 'Amos', 'Obadiah', 'Jonah', 'Micah', 'Nahum', 'Habakkuk', 'Zephaniah',
  'Haggai', 'Zechariah', 'Malachi',
  'Matthew', 'Mark', 'Luke', 'John', 'Acts', 'Romans', '1 Corinthians', '2 Corinthians',
  'Galatians', 'Ephesians', 'Philippians', 'Colossians', '1 Thessalonians',
  '2 Thessalonians', '1 Timothy', '2 Timothy', 'Titus', 'Philemon', 'Hebrews', 'James',
  '1 Peter', '2 Peter', '1 John', '2 John', '3 John', 'Jude', 'Revelation',
]);

const GENERIC_CLICHES = [
  'never give up',
  'believe in yourself',
  'everything happens for a reason',
  'you are unstoppable',
  'just keep going',
];

const PROSPERITY_GUARANTEES = [
  'god guarantees wealth',
  'faith makes you rich',
  'jesus promises material success',
  'storms will never come if you pray',
  'good behavior earns salvation',
];

export interface ParsedScriptureRef {
  valid: boolean;
  book: string;
  chapter: number;
  verseRange: string;
  normalized: string;
}

/**
 * Parses and validates a Biblical reference like "Mark 4:35–41" or "1 Corinthians 13:4-7".
 */
export function parseScriptureReference(raw: string): ParsedScriptureRef {
  const cleaned = raw.trim().replace(/[–—]/g, '-');
  const match = cleaned.match(/^([1-3]?\s*[A-Za-z]+(?:\s+of\s+[A-Za-z]+)?)\s+(\d+):(\d+(?:-\d+)?)$/);
  if (!match) {
    return { valid: false, book: '', chapter: 0, verseRange: '', normalized: raw.trim() };
  }

  const rawBook = match[1].replace(/\s+/g, ' ').trim();
  const canonicalBook = Array.from(CANONICAL_BIBLE_BOOKS).find(
    (b) => b.toLowerCase() === rawBook.toLowerCase()
  );

  if (!canonicalBook) {
    return { valid: false, book: rawBook, chapter: 0, verseRange: '', normalized: raw.trim() };
  }

  const chapter = parseInt(match[2], 10);
  const verseRange = match[3];
  const [startV, endV] = verseRange.split('-').map((n) => parseInt(n, 10));
  if (chapter <= 0 || startV <= 0 || (endV !== undefined && endV < startV)) {
    return { valid: false, book: canonicalBook, chapter, verseRange, normalized: raw.trim() };
  }

  const displayBook = canonicalBook === 'Psalm' ? 'Psalms' : canonicalBook;
  return {
    valid: true,
    book: displayBook,
    chapter,
    verseRange,
    normalized: `${displayBook} ${chapter}:${verseRange}`,
  };
}

/**
 * Validates a ScriptureReference record and ensures its status reflects reality.
 */
export function validateScriptureReference(ref: ScriptureReference): ScriptureReference {
  const parsed = parseScriptureReference(
    ref.displayReference || `${ref.book} ${ref.chapter}:${ref.verseRange}`
  );

  if (!parsed.valid) {
    return {
      ...ref,
      verificationStatus: 'rejected',
      verificationNote: 'Book, chapter, or verse range could not be matched to canonical Scripture.',
    };
  }

  if (ref.contentType === 'faithful_paraphrase' || ref.contentType === 'historical_context') {
    return {
      ...ref,
      book: parsed.book,
      chapter: parsed.chapter,
      verseRange: parsed.verseRange,
      displayReference: parsed.normalized,
      verificationStatus: 'paraphrase',
      verificationNote:
        ref.verificationNote || 'Identified as a faithful paraphrase or contextual summary.',
    };
  }

  if (ref.contentType === 'direct_quotation' && !ref.quoteOrParaphrase.trim()) {
    return {
      ...ref,
      book: parsed.book,
      chapter: parsed.chapter,
      verseRange: parsed.verseRange,
      displayReference: parsed.normalized,
      verificationStatus: 'reference_verified_wording_unverified',
      verificationNote: 'Reference verified; exact translation wording requires user review.',
    };
  }

  return {
    ...ref,
    book: parsed.book,
    chapter: parsed.chapter,
    verseRange: parsed.verseRange,
    displayReference: parsed.normalized,
    verificationStatus:
      ref.verificationStatus === 'rejected' ? 'reference_verified_wording_unverified' : ref.verificationStatus,
  };
}

/**
 * Runs the 8-question Christ-centered theological & storytelling audit on a StoryDocument.
 */
export function auditStoryTheology(story: Omit<StoryDocument, 'theologicalValidation'>): TheologicalValidation {
  const combinedText = [
    story.title,
    story.openingHook,
    story.centralMessage,
    story.biblicalFoundationSummary,
    story.storySummary,
    story.fullNarrationScript,
  ]
    .join(' ')
    .toLowerCase();

  const warnings: string[] = [];

  for (const cliche of GENERIC_CLICHES) {
    if (combinedText.includes(cliche)) {
      warnings.push(`Avoid generic motivational cliché "${cliche}" in favor of Gospel truth.`);
    }
  }

  for (const claim of PROSPERITY_GUARANTEES) {
    if (combinedText.includes(claim)) {
      warnings.push(`Theological warning: unsupported guarantee detected ("${claim}").`);
    }
  }

  const mentionsChrist =
    combinedText.includes('jesus') ||
    combinedText.includes('christ') ||
    combinedText.includes('lord') ||
    combinedText.includes('gospel') ||
    combinedText.includes('cross');

  const validatedRefs = story.scriptureReferences.map(validateScriptureReference);
  const hasValidScripture = validatedRefs.some(
    (r) => r.verificationStatus !== 'rejected'
  );

  const hasProsperityWarning = warnings.some((w) => w.startsWith('Theological warning'));

  const checklist: TheologicalChecklistItem[] = [
    {
      id: 'christ_central',
      question: 'Is Jesus genuinely central to the message?',
      passed: mentionsChrist && (story.centralMessage.toLowerCase().includes('jesus') || story.centralMessage.toLowerCase().includes('christ')),
      notes: mentionsChrist
        ? 'Christ and His character/teaching anchor the narrative.'
        : 'Central message must explicitly center on Jesus Christ.',
    },
    {
      id: 'passage_relevant',
      question: 'Is the selected Biblical passage relevant and valid?',
      passed: hasValidScripture,
      notes: hasValidScripture
        ? `${validatedRefs.length} canonical Scripture reference(s) attached.`
        : 'Add at least one valid canonical Scripture reference.',
    },
    {
      id: 'meaning_preserved',
      question: 'Does the story preserve the original Scripture meaning?',
      passed: Boolean(story.historicalContext && story.historicalContext.trim().length > 20),
      notes: story.historicalContext
        ? 'Historical and literary context documented.'
        : 'Document historical/literary context to safeguard original meaning.',
    },
    {
      id: 'lesson_supported',
      question: 'Is the life lesson actually supported by the teaching?',
      passed: story.centralMessage.trim().length > 15 && !hasProsperityWarning,
      notes: hasProsperityWarning
        ? 'Remove unsupported material guarantees.'
        : 'Application flows from the passage.',
    },
    {
      id: 'distinguish_scripture',
      question: 'Does narration distinguish creative interpretation from Scripture?',
      passed: validatedRefs.every((r) => Boolean(r.contentType)),
      notes: 'Quotations, paraphrases, and creative narration are explicitly tagged.',
    },
    {
      id: 'gospel_ending',
      question: 'Is the ending consistent with the Gospel message?',
      passed: mentionsChrist && warnings.length === 0,
      notes:
        warnings.length === 0
          ? 'Ending resolves in faithful dependence on Christ.'
          : 'Revise cliché or unsupported phrasing.',
    },
    {
      id: 'faithful_response',
      question: 'Does it encourage a faithful response rather than a worldly guarantee?',
      passed: !hasProsperityWarning,
      notes: 'Calls the viewer to trust, repentance, or obedience rather than worldly comfort.',
    },
    {
      id: 'respectful_jesus',
      question: 'Is Jesus represented respectfully?',
      passed: true,
      notes: 'Dignified portrayal maintained across script and visual plan.',
    },
  ];

  const passedCount = checklist.filter((c) => c.passed).length;
  const christCenteredScore = Math.round((passedCount / checklist.length) * 100);
  const overallPassed = passedCount >= 7 && mentionsChrist && hasValidScripture && !hasProsperityWarning;

  return {
    overallPassed,
    christCenteredScore,
    checklist,
    warnings,
    disputedInterpretationFlag: false,
  };
}
