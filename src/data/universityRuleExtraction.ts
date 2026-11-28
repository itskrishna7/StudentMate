export interface UniversityRuleSuggestion {
  id: string
  description: string
  value: string
  evidence: string
  confidence: 'medium' | 'low'
  requiresReview: true
}

function suggestion(
  id: string,
  description: string,
  value: string,
  evidence: string,
): UniversityRuleSuggestion {
  return {
    id,
    description,
    value,
    evidence: evidence.trim(),
    confidence: 'low',
    requiresReview: true,
  }
}

function countValue(value: string): number | undefined {
  const words: Record<string, number> = {
    one: 1, two: 2, three: 3, four: 4, five: 5,
    six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  }
  const normalized = value.toLowerCase()
  return words[normalized] ?? (/^\d+$/.test(normalized) ? Number(normalized) : undefined)
}

export function extractUniversityRuleSuggestions(text: string): UniversityRuleSuggestion[] {
  const suggestions: UniversityRuleSuggestion[] = []
  const normalized = text.replace(/\s+/g, ' ')
  const bestOf = /\b(?:best|highest)\s+(?:of\s+)?(one|two|three|four|five|[1-9]\d*)\s+(?:out\s+of|of|from)\s+(one|two|three|four|five|[1-9]\d*)\b/i.exec(normalized)
  const bestCount = bestOf ? countValue(bestOf[1]!) : undefined
  const examCount = bestOf ? countValue(bestOf[2]!) : undefined
  if (bestOf && bestCount !== undefined && examCount !== undefined && bestCount <= examCount) {
    const start = Math.max(0, bestOf.index - 70)
    const end = Math.min(normalized.length, bestOf.index + bestOf[0].length + 70)
    suggestions.push(suggestion(
      'best-of',
      'Possible best-of assessment rule',
      `Select best ${bestCount} from ${examCount}`,
      normalized.slice(start, end),
    ))
  }

  const internalCount = /\b(one|two|three|four|five|[1-9]\d*)\s+(?:internal|sessional|continuous assessment)\s+(?:examinations?|assessments?|tests?)\b/i.exec(normalized)
  const internalExamCount = internalCount ? countValue(internalCount[1]!) : undefined
  if (internalCount && internalExamCount !== undefined && internalExamCount > 0) {
    const start = Math.max(0, internalCount.index - 60)
    const end = Math.min(normalized.length, internalCount.index + internalCount[0].length + 60)
    suggestions.push(suggestion(
      'internal-count',
      'Possible internal assessment count',
      `${internalExamCount} assessments`,
      normalized.slice(start, end),
    ))
  }

  const externalIndex = normalized.search(/\b(?:semester[- ]end|end[- ]semester|external)\b/i)
  const externalContext = externalIndex < 0 ? '' : normalized.slice(externalIndex, externalIndex + 260)
  const conversion = /\b(\d{1,3})\s+marks?\b[\s\S]{0,160}?\b(?:converted|scaled|reduced)\s+to\s+(\d{1,3})\s+marks?\b/i.exec(externalContext)
  if (conversion) {
    suggestions.push(suggestion(
      'external-conversion',
      'Possible semester-end marks conversion',
      `${conversion[1]} converted to ${conversion[2]}`,
      conversion[0],
    ))
  }

  return suggestions
}
