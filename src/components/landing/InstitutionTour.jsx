import { useLayoutEffect, useRef, useState } from 'react'
import { select } from 'd3-selection'
import '@fontsource/caveat/latin-600.css'
import { timer } from 'd3-timer'
import { easeCubicOut } from 'd3-ease'
import { ArrowRight, ChevronLeft, ChevronRight, Pause, Play, Monitor } from 'lucide-react'
import Brand from '../BrandMark'
import { Desk, SamplePin } from './SharedBoardDemo'
import { useBoardFocus, useDemoVisibility, useReducedMotion } from './lessonMotion'
import Teacher from '../TimetableTeacherField'
import Weekly from '../WeeklyRoutine'
import { WEEK_DAYS } from '../../lib/timetableModel'
const staff = ['Anita Rai', 'Suman Shah', 'Rita Gurung'].map((name, i) => ({
  name,
  id: String(i + 1),
}))
const periods = [
  ['09:00', '09:45'],
  ['10:00', '10:45'],
  ['11:00', '11:45'],
]
const defaultRows = [6, 0, 1, 2, 3, 4].map((day, i) => ({
  day,
  who: [1, 0, 2, 0, 1, 2][i],
  slot: [0, 1, 2, 0, 1, 0][i],
}))
const stages = ['Assign a teacher', 'Weekly timetable', 'Teacher PIN', 'Teaching board']
const durations = [4300, 5200, 3300, 7000]
const clamp = (x) => Math.max(0, Math.min(1, x))
export default function InstitutionTour({ modal }) {
  const [rows, update] = useState(defaultRows),
    [index, setIndex] = useState(1),
    [step, setStep] = useState(0),
    [auto, setAuto] = useState(null),
    [full, expand] = useState(false),
    [revision, restart] = useState(0)
  const root = useRef(),
    clock = useRef(0),
    reduced = useReducedMotion(),
    visible = useDemoVisibility(root)
  const playing = auto ?? !reduced
  const row = rows[index],
    name = staff[row.who].name,
    day = WEEK_DAYS[index].name,
    [start, end] = periods[row.slot]
  useBoardFocus(root, full, expand)
  function change(patch) {
    update(rows.map((r, i) => (i === index ? { ...r, ...patch } : r)))
  }
  function pause() {
    setAuto(false)
  }
  function go(n, manual = true) {
    if (manual) pause()
    expand(false)
    clock.current = 0
    setStep((n + 4) % 4)
    restart((i) => i + 1)
  }
  useLayoutEffect(() => {
    if (reduced) setAuto(null)
  }, [reduced])
  useLayoutEffect(() => {
    const wrap = select(root.current),
      scene = wrap.select('.content'),
      bar = wrap.select('.fill'),
      paths = scene.selectAll('[data-line]'),
      words = scene.selectAll('[data-write]'),
      field = scene.select('input'),
      action = scene.select('.primary, .entry-primary'),
      focus = scene.selectAll('.week section>div>div').filter((d, i) => i === index)
    const controls = scene.selectAll('.editor select')
    const length = durations[step]
    function paint() {
      const t = clock.current,
        ink = playing ? t : 6000,
        a = playing && !reduced ? easeCubicOut(clamp(t / 360)) * clamp((length - t) / 225) : 1
      scene.style('opacity', a).style('transform', 'translateY(' + (1 - a) * 6 + 'px)')
      bar.style('transform', 'scaleX(' + (step + t / length) / 4 + ')')
      controls.style('box-shadow', (_, i) => {
        const phase = clamp((t - 450 - i * 1200) / 1100)
        return playing && !reduced && phase > 0 && phase < 1
          ? '0 0 0 4px rgba(15,82,245,' + 0.17 * Math.sin(Math.PI * phase) + ')'
          : null
      })
      focus
        .classed('current', true)
        .style(
          'background-color',
          playing && !reduced
            ? 'rgba(32,100,255,' + 0.08 * easeCubicOut(clamp((t - 300) / 550)) + ')'
            : null,
        )
      action.classed('cue', playing && t > length - 930)
      if (!field.empty())
        field.property('value', '•'.repeat(playing ? Math.floor(clamp((t - 350) / 1450) * 4) : 4))
      paths.attr('stroke-dashoffset', function () {
        return 1 - clamp((ink - this.dataset.line) / this.dataset.span)
      })
      words.style('clip-path', function () {
        return (
          'inset(-40% ' + (100 - 110 * clamp((ink - this.dataset.write) / 950)) + '% -40% -10%)'
        )
      })
    }
    paint()
    if (modal || !visible || !playing) return
    let last = performance.now()
    const loop = timer(() => {
      let now = performance.now()
      clock.current += Math.min(now - last, 180)
      last = now
      paint()
      if (clock.current >= length) {
        loop.stop()
        go(step + 1, false)
      }
    })
    return () => loop.stop()
  }, [modal, step, playing, visible, revision, index, reduced])
  const rule = {
    effective_from: '2026-12-13',
    weekdays: rows.map((r) => r.day),
    periods: rows.map((r) => ({
      weekdays: [r.day],
      start_time: periods[r.slot][0],
      end_time: periods[r.slot][1],
      teacher_id: staff[r.who].id,
      subject: 'Computer Science',
    })),
  }
  return (
    <section className="tour" aria-label="Classroom demonstration">
      <div className="rail">
        {['Assign teachers', 'Schedule lessons', 'Open the board'].map((label, i) => (
          <button key={i} aria-pressed={Math.min(step, 2) === i} onClick={() => go(i)}>
            <strong>{label}</strong>
            <span>{[name, day + ' · ' + start + '–' + end, 'Room 204'][i]}</span>
          </button>
        ))}
      </div>
      <div className="shared-demo">
        <div className={'preview ' + (full ? 'full' : '')} ref={root}>
          <div className="display">
            <div className="statusline">
              <Brand compact />
              <strong>Everest Academy</strong>
              <small>Demo</small>
            </div>
            <div
              className={'content scene stage' + step}
              key={step}
              onPointerDownCapture={pause}
              onFocusCapture={pause}
              onKeyDownCapture={pause}
            >
              {step === 0 ? (
                <div className="editor">
                  <h2>Grade 11 · Computer Science</h2>
                  <p>{day} · Room 204</p>
                  <div className="fields">
                    <Teacher
                      index={0}
                      value={staff[row.who].id}
                      picker={{ assigned: staff, available: [] }}
                      onChange={(id) => id && change({ who: Number(id) - 1 })}
                    />
                    <label>
                      Time
                      <select value={row.slot} onChange={(e) => change({ slot: +e.target.value })}>
                        {periods.map(([a, b], i) => (
                          <option key={i} value={i}>
                            {a}–{b}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <button className="primary" onClick={() => go(1)}>
                    View timetable <ArrowRight />
                  </button>
                </div>
              ) : step === 1 ? (
                <div className="week">
                  <Weekly
                    rule={rule}
                    teachers={staff}
                    onEdit={(d) => {
                      setIndex(rows.findIndex((r) => r.day === d))
                      go(0)
                    }}
                  />
                  <button className="primary" onClick={() => go(2)}>
                    Open room board <Monitor />
                  </button>
                </div>
              ) : step === 2 ? (
                <div className="editor">
                  <h2>Room 204 · Grade 11</h2>
                  <p>
                    {day} · {start}–{end} · Sample PIN
                  </p>
                  <SamplePin name={name} onContinue={() => go(3)} back={() => go(1)} />
                </div>
              ) : (
                <Desk room={false} finish={() => go(1)} stop={pause} full={full} expand={expand} />
              )}
            </div>
          </div>
          <div className="track">
            <div className="fill" />
          </div>
          <div className="transport">
            <button
              aria-label={playing ? 'Pause tour' : 'Play tour'}
              onClick={() => setAuto(!playing)}
            >
              {playing ? <Pause /> : <Play />}
            </button>
            <span>{stages[step]}</span>
            <button aria-label="Previous step" onClick={() => go(step - 1)}>
              <ChevronLeft />
            </button>
            <small>{step + 1} / 4</small>
            <button aria-label="Next step" onClick={() => go(step + 1)}>
              <ChevronRight />
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}
