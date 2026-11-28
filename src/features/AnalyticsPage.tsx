import { useEffect, useState } from 'react'
import { Calculator } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { listSubjects } from '../data/academicRepositories'
import { calculateAttendanceSummary } from '../data/attendance'
import { listAttendanceRecords, listSessions } from '../data/attendanceRepository'
import { calculateAssessmentPercentage } from '../data/grades'
import { listAssessments, listGradingScales, listMarks } from '../data/academicsRepository'
import { listSubjectMarkingSchemes } from '../data/markingSchemes'
import { listSemesters } from '../data/academicRepositories'
import { getAcademicPerformanceData, type AcademicPerformanceData } from '../data/academicPerformanceRepository'
import { gradeForSubjectPercentage } from '../data/grades'
import { listSubjectConfigurationAssignments, listUniversityGradingConfigurations } from '../data/universityGradingRepository'
import { calculateUniversitySubjectResult, subjectCreditCategory, type UniversityGradingConfiguration } from '../data/universityGrading'
import { exportAttendanceCsv, exportSemesterCsv } from '../data/reports'
import type { Assessment, AttendanceRecord, ClassSession, Mark, Semester, Subject, SubjectMarkingScheme } from '../data/models'

export default function AnalyticsPage() {
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [sessions, setSessions] = useState<ClassSession[]>([])
  const [records, setRecords] = useState<AttendanceRecord[]>([])
  const [assessments, setAssessments] = useState<Assessment[]>([])
  const [marks, setMarks] = useState<Mark[]>([])
  const [semesters, setSemesters] = useState<Semester[]>([])
  const [gradingScales, setGradingScales] = useState<Awaited<ReturnType<typeof listGradingScales>>>([])
  const [performance, setPerformance] = useState<AcademicPerformanceData | null>(null)
  const [markingSchemes, setMarkingSchemes] = useState<Record<string, SubjectMarkingScheme>>({})
  const [universityConfigurations, setUniversityConfigurations] = useState<UniversityGradingConfiguration[]>([])
  const [configurationAssignments, setConfigurationAssignments] = useState<Record<string, string>>({})
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    void Promise.all([
      listSubjects(true),
      listSessions(),
      listAttendanceRecords(),
      listAssessments(),
      listMarks(),
      listSemesters(),
      listSubjectMarkingSchemes(),
      listUniversityGradingConfigurations(),
      listSubjectConfigurationAssignments(),
      listGradingScales(),
      getAcademicPerformanceData(),
    ]).then(([subjectRows, sessionRows, recordRows, assessmentRows, markRows, semesterRows, schemeRows, configRows, assignmentRows, scaleRows, performanceData]) => {
      if (active) {
        setSubjects(subjectRows)
        setSessions(sessionRows)
        setRecords(recordRows)
        setAssessments(assessmentRows)
        setMarks(markRows)
        setSemesters(semesterRows)
        setMarkingSchemes(schemeRows)
        setUniversityConfigurations(configRows)
        setConfigurationAssignments(assignmentRows)
        setGradingScales(scaleRows)
        setPerformance(performanceData)
      }
    }).catch((cause) => {
      if (active) setError(cause instanceof Error ? cause.message : 'Could not load analytics')
    })
    return () => { active = false }
  }, [])

  const attendanceData = subjects.map((subject) => {
    const summary = calculateAttendanceSummary(
      sessions.filter((session) => session.subjectId === subject.id),
      records.filter((record) => record.subjectId === subject.id),
      subject.attendanceTarget,
    )
    return { name: subject.code || subject.name, attendance: summary.displayPercentage, target: subject.attendanceTarget, color: subject.color }
  })
  const defaultScale = gradingScales.find((scale) => scale.isDefault) ?? gradingScales[0]
  const configById = new Map(universityConfigurations.map((configuration) => [configuration.id, configuration]))
  const academicData = subjects.map((subject) => {
    const subjectAssessments = assessments.filter((assessment) => assessment.subjectId === subject.id)
    const subjectMarks = marks.filter((mark) => mark.subjectId === subject.id)
    const configuration = configById.get(configurationAssignments[subject.id] ?? '')
    const result = configuration
      ? calculateUniversitySubjectResult(configuration, subjectAssessments, subjectMarks, subject.credits, subjectCreditCategory(subject))
      : null
    const allAssessmentsCompleted = subjectAssessments.length > 0 &&
      subjectAssessments.every((assessment) => subjectMarks.some((mark) => mark.assessmentId === assessment.id))
    const percentage = result
      ? result.complete ? result.percentage ?? undefined : undefined
      : allAssessmentsCompleted
        ? calculateAssessmentPercentage(subjectAssessments, subjectMarks, markingSchemes[subject.id])
        : undefined
    const grade = result
      ? result.complete ? result.grade?.label ?? null : null
      : percentage === undefined
        ? null
        : gradeForSubjectPercentage(
          percentage,
          markingSchemes[subject.id]?.boundaries ?? defaultScale?.boundaries ?? [],
          markingSchemes[subject.id],
        )?.label ?? null
    return {
      name: subject.code || subject.name,
      percentage,
      grade,
      color: subject.color,
    }
  })
  const gradeDistribution = [...academicData.reduce((counts, item) => {
    if (item.grade) counts.set(item.grade, (counts.get(item.grade) ?? 0) + 1)
    return counts
  }, new Map<string, number>())].map(([grade, count]) => ({ grade, count }))
  const axisTick = { fill: 'var(--chart-text)', fontSize: 12 }
  const tooltipStyle = {
    borderRadius: 10,
    border: '1px solid var(--border)',
    background: 'var(--surface)',
    color: 'var(--text)',
    boxShadow: 'var(--shadow-popover)',
    fontSize: 13,
  }

  return (
    <div className="page">
      <div className="page-heading">
        <div><p className="eyebrow">Academic insights</p><h1>Analytics</h1></div>
        <div className="heading-actions">
          <button className="secondary-button" type="button" onClick={() => exportAttendanceCsv(subjects, sessions, records)}>Attendance CSV</button>
          <button className="primary-button" type="button" onClick={() => exportSemesterCsv(semesters, subjects, assessments, marks, markingSchemes, universityConfigurations, configurationAssignments)}>Semester report</button>
        </div>
      </div>
      {error && <div className="error-banner" role="alert">{error}</div>}
      {subjects.length === 0 ? (
        <section className="empty-dashboard"><div className="empty-icon"><Calculator size={30} /></div><h2>No academic data yet</h2><p>Add subjects and attendance or assessment records to populate analytics.</p></section>
      ) : (
        <>
          <div className="analytics-grid">
            <section className="chart-card">
              <div className="section-heading"><div><h2>Attendance by subject</h2><p>Exact records summarized for display</p></div></div>
              <div className="chart-box">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={attendanceData}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--chart-grid)" />
                    <XAxis dataKey="name" tick={axisTick} axisLine={false} tickLine={false} />
                    <YAxis domain={[0, 100]} tick={axisTick} axisLine={false} tickLine={false} />
                    <Tooltip cursor={{ fill: 'var(--chart-cursor)' }} contentStyle={tooltipStyle} />
                    <Bar dataKey="attendance" radius={[6, 6, 0, 0]}>
                      {attendanceData.map((entry, index) => <Cell key={`${entry.name}-${index}`} fill={entry.color} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
            <section className="chart-card">
              <div className="section-heading"><div><h2>Assessment performance</h2><p>Configured results; incomplete university assessments are omitted</p></div></div>
              <div className="chart-box">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={academicData}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--chart-grid)" />
                    <XAxis dataKey="name" tick={axisTick} axisLine={false} tickLine={false} />
                    <YAxis domain={[0, 100]} tick={axisTick} axisLine={false} tickLine={false} />
                    <Tooltip cursor={{ fill: 'var(--chart-cursor)' }} contentStyle={tooltipStyle} />
                    <Bar dataKey="percentage" radius={[6, 6, 0, 0]}>
                      {academicData.map((entry, index) => <Cell key={`${entry.name}-${index}`} fill={entry.color} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>
          <div className="analytics-grid">
            <section className="chart-card">
              <div className="section-heading"><div><h2>Grade distribution</h2><p>Grades from completed subject results only</p></div></div>
              <div className="chart-box">
                {gradeDistribution.length === 0 ? <p className="academic-performance-empty">Completed grades will appear after assessment results are available.</p> : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={gradeDistribution}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--chart-grid)" />
                      <XAxis dataKey="grade" tick={axisTick} axisLine={false} tickLine={false} />
                      <YAxis allowDecimals={false} tick={axisTick} axisLine={false} tickLine={false} />
                      <Tooltip cursor={{ fill: 'var(--chart-cursor)' }} contentStyle={tooltipStyle} />
                      <Bar dataKey="count" name="Subjects" fill="var(--primary)" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </section>
            <section className="chart-card">
              <div className="section-heading"><div><h2>Semester comparison</h2><p>Recorded SGPA and cumulative CGPA by completed semester</p></div></div>
              <div className="chart-box">
                {!performance?.progression.length ? <p className="academic-performance-empty">Complete semester results to compare SGPA and CGPA.</p> : (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={performance.progression}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--chart-grid)" />
                      <XAxis dataKey="semesterNumber" tick={axisTick} axisLine={false} tickLine={false} tickFormatter={(value: number) => `Sem ${value}`} />
                      <YAxis domain={[0, performance.maxSGPA]} tick={axisTick} axisLine={false} tickLine={false} />
                      <Tooltip cursor={{ stroke: 'var(--chart-grid)' }} contentStyle={tooltipStyle} />
                      <Line type="monotone" dataKey="sgpa" name="SGPA" stroke="var(--muted)" strokeWidth={2} dot={{ r: 3 }} />
                      <Line type="monotone" dataKey="cgpa" name="CGPA" stroke="var(--primary)" strokeWidth={2.5} dot={{ r: 4 }} />
                    </LineChart>
                  </ResponsiveContainer>
                )}
              </div>
            </section>
          </div>
          <section className="insight-list">
            {attendanceData.map((item) => {
              const subject = subjects.find((row) => (row.code || row.name) === item.name)
              const summary = calculateAttendanceSummary(
                sessions.filter((session) => session.subjectId === subject?.id),
                records.filter((record) => record.subjectId === subject?.id),
                subject?.attendanceTarget ?? 75,
              )
              return (
                <article className="insight-card" key={item.name}>
                  <div><h3>{subject?.name ?? item.name}</h3><p>{summary.attended} attended, {summary.missed} missed, {summary.conducted} conducted</p></div>
                  <strong>{item.attendance}%</strong>
                  <p>{summary.classesRequired > 0 ? `${summary.classesRequired} class(es) required to reach ${subject?.attendanceTarget ?? 75}%` : `${summary.maxBunk} class(es) can currently be missed`}</p>
                </article>
              )
            })}
          </section>
        </>
      )}
    </div>
  )
}
