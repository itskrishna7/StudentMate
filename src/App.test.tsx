import { MemoryRouter } from 'react-router-dom'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import App from './App'
import { db } from './data/database'

afterEach(cleanup)
afterEach(async () => {
  await db.transaction('rw', db.tables, async () => {
    await Promise.all(db.tables.map((table) => table.clear()))
  })
})

describe('App', () => {
  it('renders the dashboard empty state', async () => {
    render(
      <MemoryRouter>
        <App />
      </MemoryRouter>,
    )

    expect(await screen.findByRole('heading', { name: /Good (morning|afternoon|evening)!/ })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Build your academic workspace' })).toBeInTheDocument()
  })

  it('shows an offline status banner after going offline', () => {
    render(
      <MemoryRouter>
        <App />
      </MemoryRouter>,
    )
    fireEvent(window, new Event('offline'))
    expect(screen.getByText(/Offline - local academic data/)).toBeInTheDocument()
  })

  it('lets a student select a semester and opens the performance tracker', async () => {
    render(
      <MemoryRouter initialEntries={['/performance']}>
        <App />
      </MemoryRouter>,
    )

    expect(await screen.findByRole('heading', { name: 'Academic performance' })).toBeInTheDocument()
    const currentSemester = await screen.findByRole('combobox', { name: 'Current semester' })
    fireEvent.change(currentSemester, { target: { value: '3' } })
    expect(await screen.findByText('Semester history is ready.')).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Semester results' })).toBeInTheDocument()
  })

  it('records a completed subject attempt from the performance page', async () => {
    await db.subjects.add({
      id: 'history-subject',
      semesterId: 'semester-1',
      name: 'Mathematics',
      code: 'MA101',
      facultyName: '',
      credits: 4,
      kind: 'theory',
      attendanceTarget: 75,
      color: '#4f46e5',
      archived: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    })
    render(
      <MemoryRouter initialEntries={['/performance']}>
        <App />
      </MemoryRouter>,
    )

    await screen.findByRole('combobox', { name: 'Attempt subject' })
    fireEvent.change(screen.getByLabelText('Attempt result status'), { target: { value: 'failed' } })
    fireEvent.change(screen.getByLabelText('Attempt marks obtained'), { target: { value: '32' } })
    fireEvent.change(screen.getByLabelText('Attempt maximum marks'), { target: { value: '100' } })
    fireEvent.change(screen.getByLabelText('Attempt grade'), { target: { value: 'F' } })
    fireEvent.change(screen.getByLabelText('Attempt grade points'), { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: 'Record attempt' }))

    expect(await screen.findByText('Examination attempt recorded.')).toBeInTheDocument()
    expect(await screen.findByText('32 / 100')).toBeInTheDocument()
  })

  it('edits attendance for a selected subject and an earlier class date', async () => {
    const now = new Date().toISOString()
    await db.subjects.add({
      id: 'attendance-history-subject',
      semesterId: 'semester-1',
      name: 'History Mathematics',
      code: 'HM101',
      facultyName: '',
      credits: 4,
      kind: 'theory',
      attendanceTarget: 75,
      color: '#4f46e5',
      archived: false,
      createdAt: now,
      updatedAt: now,
    })
    await db.classSessions.bulkAdd([
      {
        id: 'attendance-history-session',
        date: '2026-10-12',
        timetableRuleId: 'history-rule',
        subjectId: 'attendance-history-subject',
        status: 'conducted',
        notes: '',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'attendance-history-other-session',
        date: '2026-10-11',
        timetableRuleId: 'history-rule',
        subjectId: 'attendance-history-subject',
        status: 'conducted',
        notes: '',
        createdAt: now,
        updatedAt: now,
      },
    ])
    await db.attendanceRecords.bulkAdd([
      {
        id: 'attendance-history-record',
        sessionId: 'attendance-history-session',
        subjectId: 'attendance-history-subject',
        status: 'absent',
        recordedAt: now,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'attendance-history-other-record',
        sessionId: 'attendance-history-other-session',
        subjectId: 'attendance-history-subject',
        status: 'present',
        recordedAt: now,
        createdAt: now,
        updatedAt: now,
      },
    ])

    render(
      <MemoryRouter initialEntries={['/attendance']}>
        <App />
      </MemoryRouter>,
    )

    const dateSelect = await screen.findByRole('combobox', { name: 'Attendance history date' })
    fireEvent.change(dateSelect, { target: { value: '2026-10-12' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'Attendance history status 1' }), { target: { value: 'present' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save change' }))

    expect(await screen.findByText('Attendance updated for History Mathematics on 2026-10-12.')).toBeInTheDocument()
    expect((await db.attendanceRecords.get('attendance-history-record'))?.status).toBe('present')
    expect((await db.attendanceRecords.get('attendance-history-other-record'))?.status).toBe('present')
    expect(await db.attendanceChangeLog.where('entityId').equals('attendance-history-record').count()).toBe(1)
  })
})
