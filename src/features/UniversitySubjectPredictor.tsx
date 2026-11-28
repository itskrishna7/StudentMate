import { useEffect, useMemo, useState } from 'react'
import {
  listAssessments,
  listMarks,
} from '../data/academicsRepository'
import { listSemesters, listSubjects } from '../data/academicRepositories'
import {
  calculateRequiredSubjectGradePoint,
  calculateUniversitySGPA,
  calculateUniversitySubjectResult,
  subjectCreditCategory,
  type UniversityGradingConfiguration,
} from '../data/universityGrading'
import {
  listSubjectConfigurationAssignments,
} from '../data/universityGradingRepository'
import type { Assessment, Mark, Semester, Subject } from '../data/models'

interface UniversitySubjectPredictorProps {
  configurations: UniversityGradingConfiguration[]
}

type PredictorResult = ReturnType<typeof calculateRequiredSubjectGradePoint> & {
  currentSGPA?: number | null
  targetAlreadyMet?: boolean
}

export default function UniversitySubjectPredictor({ configurations }: UniversitySubjectPredictorProps) {
  const [semesters, setSemesters] = useState<Semester[]>([])
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [assessments, setAssessments] = useState<Assessment[]>([])
  const [marks, setMarks] = useState<Mark[]>([])
  const [assignments, setAssignments] = useState<Record<string, string>>({})
  const [semesterId, setSemesterId] = useState('')
  const [configurationId, setConfigurationId] = useState('')
  const [targetSGPA, setTargetSGPA] = useState('')
  const [result, setResult] = useState<PredictorResult | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    void Promise.all([
      listSemesters(),
      listSubjects(),
      listAssessments(),
      listMarks(),
      listSubjectConfigurationAssignments(),
    ]).then(([semesterRows, subjectRows, assessmentRows, markRows, assignmentRows]) => {
      if (!active) return
      setSemesters(semesterRows)
      setSubjects(subjectRows)
      setAssessments(assessmentRows)
      setMarks(markRows)
      setAssignments(assignmentRows)
      setSemesterId(semesterRows.find((semester) => semester.isCurrent)?.id ?? semesterRows[0]?.id ?? '')
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : 'Could not load subject predictor data')
    })
    return () => { active = false }
  }, [])

  const availableConfigurations = useMemo(() => configurations.filter((profile) =>
    subjects.some((subject) => subject.semesterId === semesterId && assignments[subject.id] === profile.id),
  ), [assignments, configurations, semesterId, subjects])
  const selectedConfigurationId = availableConfigurations.some((profile) => profile.id === configurationId)
    ? configurationId
    : availableConfigurations[0]?.id ?? ''
  const configuration = configurations.find((item) => item.id === selectedConfigurationId)

  const calculate = () => {
    setError('')
    setResult(null)
    const target = Number(targetSGPA)
    if (!configuration) {
      setError('Assign a university grading profile to subjects in this semester.')
      return
    }
    if (!targetSGPA.trim() || !Number.isFinite(target) || target < 0) {
      setError('Enter a valid target SGPA.')
      return
    }
    const maximumGradePoint = Math.max(...configuration.gradeBoundaries.map((boundary) => boundary.gradePoint))
    if (target > maximumGradePoint) {
      setError(`Target SGPA cannot exceed the profile maximum of ${maximumGradePoint}.`)
      return
    }
    const profileSubjects = subjects.filter((subject) =>
      subject.semesterId === semesterId &&
      assignments[subject.id] === configuration.id &&
      subjectCreditCategory(subject) === 'graded' &&
      subject.credits > 0,
    )
    if (!profileSubjects.length) {
      setError('No graded subjects are assigned to this profile in the selected semester.')
      return
    }
    try {
      const completed: Array<{ credits: number; gradePoint: number }> = []
      let remainingSubjectsOrCredits = 0
      for (const subject of profileSubjects) {
        const subjectAssessments = assessments.filter((assessment) => assessment.subjectId === subject.id)
        const subjectMarks = marks.filter((mark) => mark.subjectId === subject.id)
        const subjectResult = calculateUniversitySubjectResult(
          configuration,
          subjectAssessments,
          subjectMarks,
          subject.credits,
          subjectCreditCategory(subject),
        )
        if (subjectResult.complete && subjectResult.gradePoint === null) {
          throw new Error(`${subject.name}: ${subjectResult.errors.join(' ') || 'No configured grade boundary covers this result.'}`)
        }
        if (subjectResult.complete && subjectResult.gradePoint !== null) {
          completed.push({ credits: subject.credits, gradePoint: subjectResult.gradePoint })
        } else {
          remainingSubjectsOrCredits += configuration.sgpaMethod === 'simple' ? 1 : subject.credits
        }
      }
      if (remainingSubjectsOrCredits === 0) {
        const currentSGPA = calculateUniversitySGPA(
          completed.map((subject) => ({ ...subject, gradePoint: subject.gradePoint })),
          configuration.sgpaMethod,
          configuration.decimalPrecision,
        )
        setResult({
          requiredGradePoint: null,
          maximumPossibleSGPA: currentSGPA,
          possible: currentSGPA !== null && currentSGPA >= target,
          currentSGPA,
          targetAlreadyMet: currentSGPA !== null && currentSGPA >= target,
        })
        return
      }
      const prediction = calculateRequiredSubjectGradePoint(
        completed,
        remainingSubjectsOrCredits,
        target,
        configuration.sgpaMethod,
        maximumGradePoint,
        configuration.decimalPrecision,
      )
      setResult(prediction)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not calculate required grade points')
    }
  }

  return (
    <section className="editor-card university-subject-predictor">
      <div className="section-heading">
        <div><h2>Subject grade predictor</h2><p>Estimate the grade points needed in uncompleted subjects for a target SGPA.</p></div>
      </div>
      <div className="form-grid university-predictor-fields">
        <label>Semester
          <select aria-label="Predictor semester" value={semesterId} onChange={(event) => {
            setSemesterId(event.target.value)
            setResult(null)
          }}>
            <option value="">Select semester</option>
            {semesters.map((semester) => <option key={semester.id} value={semester.id}>{semester.name}</option>)}
          </select>
        </label>
        <label>University profile
          <select aria-label="Predictor grading profile" value={selectedConfigurationId} onChange={(event) => {
            setConfigurationId(event.target.value)
            setResult(null)
          }}>
            <option value="">Select assigned profile</option>
            {availableConfigurations.map((profile) => <option key={profile.id} value={profile.id}>{profile.universityName} · {profile.name}</option>)}
          </select>
        </label>
        <label>Target SGPA
          <input aria-label="Predictor target SGPA" type="number" min="0" max={configuration ? Math.max(...configuration.gradeBoundaries.map((boundary) => boundary.gradePoint)) : undefined} step="any" value={targetSGPA} onChange={(event) => {
            setTargetSGPA(event.target.value)
            setResult(null)
          }} />
        </label>
      </div>
      {error && <div className="error-banner" role="alert">{error}</div>}
      <button className="primary-button academic-performance-submit" type="button" onClick={calculate}>Calculate required grade points</button>
      {result && <p className={`academic-performance-result ${result.possible ? '' : 'warning'}`} role="status">
        {result.targetAlreadyMet
          ? `Current SGPA ${result.currentSGPA} already meets this target.`
          : result.requiredGradePoint === null
            ? 'The current result is below this target and no subjects remain.'
            : result.possible
              ? `Required average grade point for remaining subjects: ${result.requiredGradePoint}.`
              : `This target is not reachable with the remaining subjects. Required grade point: ${result.requiredGradePoint}.`}
        {result.maximumPossibleSGPA !== null && result.requiredGradePoint !== null && ` Maximum possible SGPA: ${result.maximumPossibleSGPA}.`}
      </p>}
      <p className="academic-performance-note">Only completed subjects with configured results count as actual grades. Incomplete results remain uncounted.</p>
    </section>
  )
}
