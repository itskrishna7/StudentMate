import { describe, expect, it } from 'vitest'
import { extractUniversityRuleSuggestions } from './universityRuleExtraction'

describe('local university rule suggestions', () => {
  it('identifies simple best-of, exam-count, and conversion statements for manual review', () => {
    const suggestions = extractUniversityRuleSuggestions(
      'There are three internal examinations. Select the highest two of three. ' +
      'The semester-end examination is conducted for 100 marks. The score is converted to 50 marks.',
    )

    expect(suggestions).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'best-of', value: 'Select best 2 from 3', confidence: 'low', requiresReview: true }),
      expect.objectContaining({ id: 'internal-count', value: '3 assessments' }),
      expect.objectContaining({ id: 'external-conversion', value: '100 converted to 50' }),
    ]))
  })

  it('does not invent a rule when the text does not contain a supported pattern', () => {
    expect(extractUniversityRuleSuggestions('Grades are awarded as per department guidelines.')).toEqual([])
  })
})
