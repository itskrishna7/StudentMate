import type { Assessment, GradeBoundary, Mark, Subject } from './models'

export const UNIVERSITY_CONFIGURATION_VERSION = 1

export type ComponentSelection = 'total' | 'average' | 'best_of'
export type CreditCategory = 'graded' | 'audit' | 'mandatory_non_credit'
export type RepeatedSubjectRule = 'all_attempts' | 'latest_attempt' | 'best_attempt'

export interface ExaminationComponent {
  id: string
  name: string
  category: string
  maximumMarks?: number
  weightage?: number
  examCount: number
  selection: ComponentSelection
  bestOfCount?: number
  minimumPassingMarks?: number
  mandatory: boolean
}

export interface UniversityGradeBoundary extends GradeBoundary {
  maxPercentage?: number
}

export interface UniversityGradingConfiguration {
  configurationVersion: typeof UNIVERSITY_CONFIGURATION_VERSION
  id: string
  name: string
  universityName: string
  collegeName?: string
  universityAbbreviation?: string
  academicScheme?: string
  regulationYear?: string
  course?: string
  department?: string
  semester?: string
  verificationStatus: 'unverified' | 'community_verified' | 'officially_verified'
  gradingMode: 'absolute' | 'relative'
  components: ExaminationComponent[]
  gradeBoundaries: UniversityGradeBoundary[]
  sgpaMethod: 'credit_weighted' | 'simple'
  cgpaMethod: 'credit_weighted' | 'simple'
  decimalPrecision: number
  repeatedSubjectRule: RepeatedSubjectRule
  createdAt: string
  updatedAt: string
}

export interface ComponentResult {
  componentId: string
  name: string
  enteredExams: number
  requiredExams: number
  selectedMarks: number
  selectedMaximumMarks: number
  contribution: number | null
  maximumContribution: number | null
  complete: boolean
  passed: boolean | null
}

export interface UniversitySubjectResult {
  components: ComponentResult[]
  finalMarks: number | null
  finalMaximumMarks: number
  percentage: number | null
  grade: UniversityGradeBoundary | null
  gradePoint: number | null
  creditPoints: number | null
  complete: boolean
  errors: string[]
}

export interface SubjectAttempt {
  subjectKey: string
  semesterNumber: number
  credits: number
  gradePoint: number
  passed: boolean
  updatedAt: string
}

export interface RequiredAssessmentMarkResult {
  complete: boolean
  possible: boolean
  requiredMarks: number | null
  assessmentMaximum: number
  reason?: string
}

function assertFinite(value: number, label: string, minimum: number, maximum: number): void {
  if (!Number.isFinite(value) || value < minimum || value > maximum) {
    throw new Error(`${label} must be between ${minimum} and ${maximum}`)
  }
}

export function validateUniversityConfiguration(
  value: unknown,
): asserts value is UniversityGradingConfiguration {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('University configuration must be an object')
  }
  const config = value as Partial<UniversityGradingConfiguration>
  if (config.configurationVersion !== UNIVERSITY_CONFIGURATION_VERSION) {
    throw new Error('Unsupported university configuration version')
  }
  for (const [label, field] of [
    ['Configuration id', config.id],
    ['Configuration name', config.name],
    ['University name', config.universityName],
  ] as const) {
    if (typeof field !== 'string' || !field.trim()) throw new Error(`${label} is required`)
  }
  for (const [label, field] of [
    ['Created date', config.createdAt],
    ['Updated date', config.updatedAt],
  ] as const) {
    if (typeof field !== 'string' || !field.trim() || !Number.isFinite(Date.parse(field))) {
      throw new Error(`${label} must be a valid date`)
    }
  }
  for (const [label, field] of [
    ['College', config.collegeName],
    ['University abbreviation', config.universityAbbreviation],
    ['Academic scheme', config.academicScheme],
    ['Regulation year', config.regulationYear],
    ['Course', config.course],
    ['Department', config.department],
    ['Semester', config.semester],
  ] as const) {
    if (field !== undefined && typeof field !== 'string') throw new Error(`${label} must be a string`)
  }
  if (!['unverified', 'community_verified', 'officially_verified'].includes(String(config.verificationStatus))) {
    throw new Error('Configuration verification status is invalid')
  }
  if (!['absolute', 'relative'].includes(String(config.gradingMode))) {
    throw new Error('Grading mode is invalid')
  }
  if (!['credit_weighted', 'simple'].includes(String(config.sgpaMethod)) ||
    !['credit_weighted', 'simple'].includes(String(config.cgpaMethod))) {
    throw new Error('SGPA or CGPA calculation method is invalid')
  }
  if (!['all_attempts', 'latest_attempt', 'best_attempt'].includes(String(config.repeatedSubjectRule))) {
    throw new Error('Repeated-subject rule is invalid')
  }
  if (!Number.isInteger(config.decimalPrecision) || (config.decimalPrecision ?? -1) < 0 ||
    (config.decimalPrecision ?? 7) > 6) {
    throw new Error('Decimal precision must be between 0 and 6')
  }
  if (!Array.isArray(config.components) || !config.components.length) {
    throw new Error('Add at least one examination component')
  }
  const componentIds = new Set<string>()
  for (const component of config.components) {
    if (!component || typeof component !== 'object') throw new Error('Examination component is invalid')
    if (typeof component.id !== 'string' || !component.id.trim() ||
      typeof component.name !== 'string' || !component.name.trim() ||
      typeof component.category !== 'string' || !component.category.trim()) {
      throw new Error('Each examination component needs an id, name, and category')
    }
    if (typeof component.mandatory !== 'boolean') throw new Error(`Mandatory status for ${component.name} is invalid`)
    if (componentIds.has(component.id)) throw new Error('Examination component ids must be unique')
    componentIds.add(component.id)
    if (!Number.isInteger(component.examCount) || component.examCount < 1 || component.examCount > 100) {
      throw new Error(`Exam count for ${component.name} must be from 1 to 100`)
    }
    if (!['total', 'average', 'best_of'].includes(component.selection)) {
      throw new Error(`Selection rule for ${component.name} is invalid`)
    }
    if (component.maximumMarks !== undefined) assertFinite(component.maximumMarks, `${component.name} maximum marks`, 0.01, 1000000)
    if (component.weightage !== undefined) assertFinite(component.weightage, `${component.name} weightage`, 0, 100)
    if (component.minimumPassingMarks !== undefined) {
      assertFinite(component.minimumPassingMarks, `${component.name} passing marks`, 0, 100000000)
    }
    if (component.selection === 'best_of' &&
      (!Number.isInteger(component.bestOfCount) || (component.bestOfCount ?? 0) < 1 ||
        (component.bestOfCount ?? Infinity) > component.examCount)) {
      throw new Error(`Best-of count for ${component.name} must be from 1 to its exam count`)
    }
    if (component.bestOfCount !== undefined &&
      (!Number.isInteger(component.bestOfCount) || component.bestOfCount < 1 || component.bestOfCount > component.examCount)) {
      throw new Error(`Best-of count for ${component.name} must be from 1 to its exam count`)
    }
  }
  const setWeightages = config.components.filter((component) => component.weightage !== undefined)
  const weightageTotal = setWeightages.reduce((total, component) => total + component.weightage!, 0)
  if (weightageTotal > 100.000001) throw new Error('Configured component weightages cannot exceed 100%')
  if (setWeightages.length && setWeightages.every((component) => component.weightage !== undefined) &&
    config.components.every((component) => !component.mandatory || component.weightage !== undefined) &&
    Math.abs(weightageTotal - 100) > 0.000001) {
    throw new Error('Configured component weightages must total 100%')
  }
  if (!Array.isArray(config.gradeBoundaries) || !config.gradeBoundaries.length) {
    throw new Error('Add at least one grade boundary')
  }
  for (const boundary of config.gradeBoundaries) {
    if (!boundary || typeof boundary !== 'object' ||
      typeof boundary.label !== 'string' || !boundary.label.trim()) {
      throw new Error('Grade boundary is invalid')
    }
    assertFinite(boundary.minPercentage, 'Minimum grade percentage', 0, 100)
    if (boundary.maxPercentage !== undefined) {
      assertFinite(boundary.maxPercentage, 'Maximum grade percentage', boundary.minPercentage, 100)
    }
    assertFinite(boundary.gradePoint, 'Grade point', 0, 100)
    if (typeof boundary.pass !== 'boolean') throw new Error('Grade pass status is invalid')
  }
}

export function createInitialUniversityConfiguration(
  input: Pick<UniversityGradingConfiguration, 'id' | 'name' | 'universityName' | 'createdAt' | 'updatedAt'>,
): UniversityGradingConfiguration {
  return {
    ...input,
    configurationVersion: UNIVERSITY_CONFIGURATION_VERSION,
    verificationStatus: 'unverified',
    gradingMode: 'absolute',
    components: [
      {
        id: 'internal',
        name: 'Internal examinations',
        category: 'internal',
        weightage: 50,
        examCount: 3,
        selection: 'best_of',
        bestOfCount: 2,
        mandatory: true,
      },
      {
        id: 'assignments',
        name: 'Assignments or project',
        category: 'assignment',
        examCount: 2,
        selection: 'total',
        mandatory: false,
      },
      {
        id: 'practical',
        name: 'Practical examination',
        category: 'practical',
        examCount: 1,
        selection: 'total',
        mandatory: false,
      },
      {
        id: 'semester-end',
        name: 'Semester-end examination',
        category: 'external',
        maximumMarks: 100,
        weightage: 50,
        examCount: 1,
        selection: 'total',
        mandatory: true,
      },
    ],
    gradeBoundaries: [],
    sgpaMethod: 'credit_weighted',
    cgpaMethod: 'credit_weighted',
    decimalPrecision: 2,
    repeatedSubjectRule: 'latest_attempt',
  }
}

function round(value: number, precision: number): number {
  return Number(value.toFixed(precision))
}

export function calculateUniversitySubjectResult(
  configuration: UniversityGradingConfiguration,
  assessments: Assessment[],
  marks: Mark[],
  credits: number,
  creditCategory: CreditCategory = 'graded',
): UniversitySubjectResult {
  validateUniversityConfiguration(configuration)
  assertFinite(credits, 'Subject credits', 0, 30)
  if (creditCategory !== 'graded') {
    return {
      components: [],
      finalMarks: null,
      finalMaximumMarks: 100,
      percentage: null,
      grade: null,
      gradePoint: null,
      creditPoints: null,
      complete: true,
      errors: [],
    }
  }

  const errors: string[] = []
  const componentResults = configuration.components.map((component): ComponentResult => {
    const componentAssessments = assessments.filter((assessment) =>
      (assessment.category?.trim() || assessment.type).toLowerCase() === component.category.trim().toLowerCase(),
    )
    const scored = componentAssessments.flatMap((assessment) => {
      const mark = marks.find((item) => item.assessmentId === assessment.id)
      if (!mark) return []
      if (!Number.isFinite(mark.marksObtained) || mark.marksObtained < 0 ||
        mark.marksObtained > assessment.maxMarks || assessment.maxMarks <= 0) {
        errors.push(`${assessment.name} has marks outside its maximum`)
        return []
      }
      if (component.maximumMarks !== undefined && assessment.maxMarks !== component.maximumMarks) {
        errors.push(`${assessment.name} maximum does not match the configured ${component.name} maximum`)
        return []
      }
      return [{ mark: mark.marksObtained, maximum: assessment.maxMarks }]
    })
    const missingAssessments = Math.max(0, component.examCount - componentAssessments.length)
    const missingMarks = componentAssessments.length - scored.length
    const requiredExams = component.mandatory ? component.examCount : 0
    const complete = !component.mandatory && component.weightage === undefined
      ? true
      : scored.length >= requiredExams && missingAssessments === 0 && missingMarks === 0
    let selected = scored
    if (component.selection === 'best_of') {
      selected = [...scored]
        .sort((a, b) => b.mark / b.maximum - a.mark / a.maximum)
        .slice(0, component.bestOfCount ?? component.examCount)
    }
    const selectedMarks = selected.reduce((total, item) => total + item.mark, 0)
    const selectedMaximumMarks = selected.reduce((total, item) => total + item.maximum, 0)
    const selectedPercentage = selectedMaximumMarks > 0
      ? component.selection === 'total'
        ? selectedMarks / selectedMaximumMarks
        : selected.reduce((total, item) => total + item.mark / item.maximum, 0) / selected.length
      : null
    const contribution = component.weightage === undefined || selectedPercentage === null
      ? null
      : selectedPercentage * component.weightage
    const passed = component.minimumPassingMarks === undefined || contribution === null
      ? null
      : selectedMarks >= component.minimumPassingMarks
    if (!complete && component.mandatory) {
      errors.push(`${component.name} needs ${component.examCount} entered result(s)`)
    }
    if (passed === false) errors.push(`${component.name} is below its passing marks`)
    return {
      componentId: component.id,
      name: component.name,
      enteredExams: scored.length,
      requiredExams: component.examCount,
      selectedMarks,
      selectedMaximumMarks,
      contribution: contribution === null ? null : round(contribution, configuration.decimalPrecision),
      maximumContribution: component.weightage ?? null,
      complete,
      passed,
    }
  })

  const configuredComponents = configuration.components.filter((component) => component.weightage !== undefined)
  const allWeightsSet = configuration.components.every((component) =>
    !component.mandatory || component.weightage !== undefined,
  )
  const totalWeight = configuredComponents.reduce((sum, component) => sum + (component.weightage ?? 0), 0)
  const activeWeight = componentResults.reduce((sum, result) =>
    sum + (result.contribution === null ? 0 : result.maximumContribution ?? 0), 0)
  const hasInvalidInput = errors.some((error) =>
    error.includes('outside its maximum') || error.includes('does not match the configured'),
  )
  const complete = allWeightsSet && Math.abs(totalWeight - 100) <= 0.000001 &&
    componentResults.every((result, index) =>
      !configuration.components[index]!.mandatory || result.complete,
    ) &&
    !hasInvalidInput &&
    activeWeight > 0
  if (!allWeightsSet || Math.abs(totalWeight - 100) > 0.000001) {
    errors.push(`Component weightages must be configured to total 100% (currently ${round(totalWeight, 2)}%)`)
  }
  const calculatedMarks = complete
    ? round(componentResults.reduce((sum, result) => sum + (result.contribution ?? 0), 0) * (100 / activeWeight), configuration.decimalPrecision)
    : null
  const failingComponent = componentResults.some((result) => result.passed === false)
  const grade = calculatedMarks === null
    ? null
    : failingComponent
      ? configuration.gradeBoundaries.find((boundary) => !boundary.pass) ?? null
      : [...configuration.gradeBoundaries]
      .sort((a, b) => b.minPercentage - a.minPercentage)
      .find((boundary) =>
        calculatedMarks >= boundary.minPercentage &&
        (boundary.maxPercentage === undefined || calculatedMarks <= boundary.maxPercentage),
      ) ?? null
  if (calculatedMarks !== null && grade === null) errors.push('No configured grade boundary covers the calculated result')
  const completeResult = complete && grade !== null
  const finalMarks = completeResult ? calculatedMarks : null
  const percentage = finalMarks
  const gradePoint = grade?.gradePoint ?? null
  return {
    components: componentResults,
    finalMarks,
    finalMaximumMarks: 100,
    percentage,
    grade,
    gradePoint,
    creditPoints: gradePoint === null || credits === 0 ? null : round(gradePoint * credits, configuration.decimalPrecision),
    complete,
    errors: [...new Set(errors)],
  }
}

export function calculateUniversityWhatIfResult(
  configuration: UniversityGradingConfiguration,
  assessments: Assessment[],
  actualMarks: Mark[],
  credits: number,
  overrides: Record<string, number>,
  creditCategory: CreditCategory = 'graded',
): UniversitySubjectResult {
  const assessmentIds = new Set(assessments.map((assessment) => assessment.id))
  for (const [assessmentId, marksObtained] of Object.entries(overrides)) {
    if (!assessmentIds.has(assessmentId)) throw new Error('What-if result references an unknown assessment')
    if (!Number.isFinite(marksObtained) || marksObtained < 0) throw new Error('What-if marks must be valid non-negative values')
  }
  const changedMarks = actualMarks.map((mark) => ({
    ...mark,
    ...(overrides[mark.assessmentId] !== undefined ? { marksObtained: overrides[mark.assessmentId]! } : {}),
  }))
  const knownMarkIds = new Set(changedMarks.map((mark) => mark.assessmentId))
  for (const [assessmentId, marksObtained] of Object.entries(overrides)) {
    if (knownMarkIds.has(assessmentId)) continue
    const assessment = assessments.find((row) => row.id === assessmentId)!
    changedMarks.push({
      id: `what-if-${assessmentId}`,
      assessmentId,
      subjectId: assessment.subjectId,
      marksObtained,
      enteredAt: '',
      createdAt: '',
      updatedAt: '',
    })
  }
  return calculateUniversitySubjectResult(configuration, assessments, changedMarks, credits, creditCategory)
}

export function calculateRequiredUniversityAssessmentMark(
  configuration: UniversityGradingConfiguration,
  assessments: Assessment[],
  actualMarks: Mark[],
  credits: number,
  assessmentId: string,
  targetPercentage: number,
  creditCategory: CreditCategory = 'graded',
): RequiredAssessmentMarkResult {
  assertFinite(targetPercentage, 'Target subject percentage', 0, 100)
  const assessment = assessments.find((row) => row.id === assessmentId)
  if (!assessment) throw new Error('Target assessment no longer exists')
  const component = configuration.components.find((row) =>
    row.category.trim().toLowerCase() ===
    (assessment.category?.trim() || assessment.type).toLowerCase(),
  )
  if (!component || component.weightage === undefined || component.weightage <= 0) {
    return {
      complete: false,
      possible: false,
      requiredMarks: null,
      assessmentMaximum: assessment.maxMarks,
      reason: 'This assessment is not part of a weighted university component.',
    }
  }
  const resultAtMaximum = calculateUniversityWhatIfResult(
    configuration,
    assessments,
    actualMarks,
    credits,
    { [assessmentId]: assessment.maxMarks },
    creditCategory,
  )
  if (!resultAtMaximum.complete || resultAtMaximum.percentage === null) {
    return {
      complete: false,
      possible: false,
      requiredMarks: null,
      assessmentMaximum: assessment.maxMarks,
      reason: resultAtMaximum.errors.join(' ') || 'Complete the other required assessment marks first.',
    }
  }
  if (resultAtMaximum.percentage < targetPercentage) {
    return {
      complete: true,
      possible: false,
      requiredMarks: null,
      assessmentMaximum: assessment.maxMarks,
      reason: `The target cannot be reached; the highest possible result is ${resultAtMaximum.percentage}%.`,
    }
  }
  const resultAtZero = calculateUniversityWhatIfResult(
    configuration,
    assessments,
    actualMarks,
    credits,
    { [assessmentId]: 0 },
    creditCategory,
  )
  if (!resultAtZero.complete || resultAtZero.percentage === null) {
    return {
      complete: false,
      possible: false,
      requiredMarks: null,
      assessmentMaximum: assessment.maxMarks,
      reason: resultAtZero.errors.join(' ') || 'Complete the other required assessment marks first.',
    }
  }
  if (resultAtZero.percentage >= targetPercentage) {
    return { complete: true, possible: true, requiredMarks: 0, assessmentMaximum: assessment.maxMarks }
  }
  let low = 0
  let high = assessment.maxMarks
  for (let iteration = 0; iteration < 60; iteration += 1) {
    const midpoint = (low + high) / 2
    const result = calculateUniversityWhatIfResult(
      configuration,
      assessments,
      actualMarks,
      credits,
      { [assessmentId]: midpoint },
      creditCategory,
    )
    if (result.percentage !== null && result.percentage >= targetPercentage) high = midpoint
    else low = midpoint
  }
  const markPrecision = 10 ** configuration.decimalPrecision
  let requiredMarks = Math.min(assessment.maxMarks, Math.ceil((high - 1e-10) * markPrecision) / markPrecision)
  let roundedResult = calculateUniversityWhatIfResult(
    configuration,
    assessments,
    actualMarks,
    credits,
    { [assessmentId]: requiredMarks },
    creditCategory,
  )
  if ((roundedResult.percentage ?? -1) < targetPercentage && requiredMarks < assessment.maxMarks) {
    requiredMarks = Math.min(assessment.maxMarks, requiredMarks + 1 / markPrecision)
    roundedResult = calculateUniversityWhatIfResult(
      configuration,
      assessments,
      actualMarks,
      credits,
      { [assessmentId]: requiredMarks },
      creditCategory,
    )
  }
  if ((roundedResult.percentage ?? -1) < targetPercentage) {
    return {
      complete: true,
      possible: false,
      requiredMarks: null,
      assessmentMaximum: assessment.maxMarks,
      reason: 'The target cannot be reached at the configured marks precision.',
    }
  }
  return {
    complete: true,
    possible: true,
    requiredMarks: round(requiredMarks, configuration.decimalPrecision),
    assessmentMaximum: assessment.maxMarks,
  }
}

export function calculateUniversitySGPA(
  subjects: Array<{ credits: number; gradePoint: number; creditCategory?: CreditCategory }>,
  method: UniversityGradingConfiguration['sgpaMethod'],
  precision: number,
): number | null {
  if (!Number.isInteger(precision) || precision < 0 || precision > 6) {
    throw new Error('Decimal precision must be between 0 and 6')
  }
  const applicable = subjects.filter((subject) => (subject.creditCategory ?? 'graded') === 'graded' && subject.credits > 0)
  if (applicable.some((subject) => !Number.isFinite(subject.credits) || subject.credits < 0 ||
    !Number.isFinite(subject.gradePoint) || subject.gradePoint < 0)) {
    throw new Error('Subject credits and grade points must be valid non-negative values')
  }
  if (!applicable.length) return null
  const totalCredits = applicable.reduce((sum, subject) => sum + subject.credits, 0)
  if (method === 'credit_weighted' && totalCredits === 0) return null
  const value = method === 'simple'
    ? applicable.reduce((sum, subject) => sum + subject.gradePoint, 0) / applicable.length
    : applicable.reduce((sum, subject) => sum + subject.gradePoint * subject.credits, 0) / totalCredits
  return round(value, precision)
}

export function calculateUniversityCGPA(
  attempts: SubjectAttempt[],
  configuration: UniversityGradingConfiguration,
): number | null {
  validateUniversityConfiguration(configuration)
  const grouped = new Map<string, SubjectAttempt[]>()
  for (const attempt of attempts) {
    if (typeof attempt.subjectKey !== 'string' || !attempt.subjectKey.trim()) {
      throw new Error('Attempt subject key is required')
    }
    if (!Number.isInteger(attempt.semesterNumber) || attempt.semesterNumber < 1) {
      throw new Error('Attempt semester must be a positive whole number')
    }
    assertFinite(attempt.credits, 'Attempt credits', 0, 30)
    assertFinite(attempt.gradePoint, 'Attempt grade point', 0, 100)
    if (typeof attempt.passed !== 'boolean') throw new Error('Attempt pass status is invalid')
    if (!Number.isFinite(Date.parse(attempt.updatedAt))) throw new Error('Attempt update date is invalid')
    const rows = grouped.get(attempt.subjectKey) ?? []
    rows.push(attempt)
    grouped.set(attempt.subjectKey, rows)
  }
  const included = [...grouped.values()].flatMap((rows) => {
    if (configuration.repeatedSubjectRule === 'all_attempts') return rows
    if (configuration.repeatedSubjectRule === 'best_attempt') {
      return [[...rows].sort((a, b) => b.gradePoint - a.gradePoint || b.updatedAt.localeCompare(a.updatedAt))[0]!]
    }
    return [[...rows].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]!]
  }).filter((attempt) => attempt.credits > 0)
  if (!included.length) return null
  const totalCredits = included.reduce((sum, attempt) => sum + attempt.credits, 0)
  if (configuration.cgpaMethod === 'simple') {
    return round(included.reduce((sum, attempt) => sum + attempt.gradePoint, 0) / included.length, configuration.decimalPrecision)
  }
  return round(included.reduce((sum, attempt) => sum + attempt.gradePoint * attempt.credits, 0) / totalCredits, configuration.decimalPrecision)
}

export interface UniversityGradeImprovementSimulation {
  beforeCGPA: number | null
  afterCGPA: number | null
  cgpaChange: number | null
  subjects: Array<{
    subjectKey: string
    previousGradePoint: number
    simulatedGradePoint: number
    weightedGradePointChange: number
  }>
}

export function simulateUniversityGradeImprovement(
  attempts: SubjectAttempt[],
  simulatedGradePoints: Record<string, number>,
  configuration: UniversityGradingConfiguration,
): UniversityGradeImprovementSimulation {
  validateUniversityConfiguration(configuration)
  const maximumGradePoint = Math.max(...configuration.gradeBoundaries.map((boundary) => boundary.gradePoint))
  const projectedAttempts = [...attempts]
  const subjects: UniversityGradeImprovementSimulation['subjects'] = []
  for (const [subjectKey, gradePoint] of Object.entries(simulatedGradePoints)) {
    requireSubjectKey(subjectKey)
    assertFinite(gradePoint, 'Simulated grade point', 0, maximumGradePoint)
    const subjectAttempts = attempts.filter((attempt) => attempt.subjectKey === subjectKey)
    if (!subjectAttempts.length) throw new Error(`No recorded attempt exists for subject "${subjectKey}"`)
    const previousAttempt = configuration.repeatedSubjectRule === 'best_attempt'
      ? [...subjectAttempts].sort((a, b) =>
        b.gradePoint - a.gradePoint || b.updatedAt.localeCompare(a.updatedAt),
      )[0]!
      : [...subjectAttempts].sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt) || b.semesterNumber - a.semesterNumber,
      )[0]!
    const latestAttemptDate = new Date(Math.max(...subjectAttempts.map((attempt) => Date.parse(attempt.updatedAt))))
    const updatedAt = new Date(Math.max(Date.now(), latestAttemptDate.getTime() + 1)).toISOString()
    projectedAttempts.push({
      ...previousAttempt,
      semesterNumber: Math.max(...subjectAttempts.map((attempt) => attempt.semesterNumber)) + 1,
      gradePoint,
      passed: configuration.gradeBoundaries.some((boundary) =>
        boundary.gradePoint === gradePoint && boundary.pass,
      ),
      updatedAt,
    })
    subjects.push({
      subjectKey,
      previousGradePoint: previousAttempt.gradePoint,
      simulatedGradePoint: gradePoint,
      weightedGradePointChange: round(
        (gradePoint - previousAttempt.gradePoint) * previousAttempt.credits,
        configuration.decimalPrecision,
      ),
    })
  }
  const beforeCGPA = calculateUniversityCGPA(attempts, configuration)
  const afterCGPA = calculateUniversityCGPA(projectedAttempts, configuration)
  return {
    beforeCGPA,
    afterCGPA,
    cgpaChange: beforeCGPA === null || afterCGPA === null
      ? null
      : round(afterCGPA - beforeCGPA, configuration.decimalPrecision),
    subjects,
  }
}

function requireSubjectKey(subjectKey: string): void {
  if (!subjectKey.trim()) throw new Error('Simulation subject is required')
}

export function calculateRequiredSubjectGradePoint(
  completed: Array<{ credits: number; gradePoint: number }>,
  remainingSubjectsOrCredits: number,
  targetSGPA: number,
  method: UniversityGradingConfiguration['sgpaMethod'],
  maxGradePoint: number,
  precision: number,
): { requiredGradePoint: number | null; maximumPossibleSGPA: number | null; possible: boolean } {
  assertFinite(remainingSubjectsOrCredits, 'Remaining subjects or credits', 0, 10000)
  assertFinite(targetSGPA, 'Target SGPA', 0, maxGradePoint)
  assertFinite(maxGradePoint, 'Maximum grade point', 0.01, 100)
  const completeCredits = completed.reduce((sum, row) => sum + row.credits, 0)
  const completePoints = completed.reduce((sum, row) => sum + row.credits * row.gradePoint, 0)
  if (method === 'simple') {
    if (!Number.isInteger(remainingSubjectsOrCredits) || remainingSubjectsOrCredits <= 0) {
      return { requiredGradePoint: null, maximumPossibleSGPA: null, possible: false }
    }
    const required = (targetSGPA * (completed.length + remainingSubjectsOrCredits) - completed.reduce((sum, row) => sum + row.gradePoint, 0)) /
      remainingSubjectsOrCredits
    const maximumPossibleSGPA = (
      completed.reduce((sum, row) => sum + row.gradePoint, 0) +
      remainingSubjectsOrCredits * maxGradePoint
    ) / (completed.length + remainingSubjectsOrCredits)
    return {
      requiredGradePoint: round(Math.max(0, required), precision),
      maximumPossibleSGPA: round(maximumPossibleSGPA, precision),
      possible: required <= maxGradePoint,
    }
  }
  if (remainingSubjectsOrCredits <= 0) return { requiredGradePoint: null, maximumPossibleSGPA: null, possible: false }
  const required = (targetSGPA * (completeCredits + remainingSubjectsOrCredits) - completePoints) / remainingSubjectsOrCredits
  const maximumPossibleSGPA = (
    completePoints + remainingSubjectsOrCredits * maxGradePoint
  ) / (completeCredits + remainingSubjectsOrCredits)
  return {
    requiredGradePoint: round(Math.max(0, required), precision),
    maximumPossibleSGPA: round(maximumPossibleSGPA, precision),
    possible: required <= maxGradePoint,
  }
}

export function subjectCreditCategory(subject: Pick<Subject, 'creditType'>): CreditCategory {
  return subject.creditType ?? 'graded'
}
