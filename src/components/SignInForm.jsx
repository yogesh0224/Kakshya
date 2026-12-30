import { useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, ChevronDown, Eye, EyeOff, Monitor, Building2, UserRound } from 'lucide-react'
import { select } from 'd3-selection'
import 'd3-transition'
import { easeCubicOut } from 'd3-ease'
import BrandMark from './BrandMark'
import { useReducedMotion } from './landing/lessonMotion'
import '../styles/SignInForm.css'

function enter(nodes, reduced) {
  if (!reduced) {
    nodes
      .style('opacity', 0)
      .style('transform', 'translateY(8px)')
      .transition()
      .delay((_, i) => i * 42)
      .duration(320)
      .ease(easeCubicOut)
      .style('opacity', 1)
      .style('transform', 'translateY(0px)')
  }
  return () => nodes.interrupt().style('opacity', null).style('transform', null)
}

function BoardLinks({ reduced }) {
  const [open, setOpen] = useState(false)
  const root = useRef(null)
  const trigger = useRef(null)
  useLayoutEffect(() => {
    if (!open) return
    const cancel = enter(select(root.current).select('nav'), reduced)
    function outside(event) {
      if (!root.current.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
      cancel()
    }
  }, [open, reduced])
  return (
    <div
      className="boards"
      ref={root}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          setOpen(false)
          trigger.current.focus()
        }
      }}
    >
      <button
        type="button"
        ref={trigger}
        className="trigger"
        aria-expanded={open}
        aria-controls="board-links"
        onClick={() => setOpen((v) => !v)}
      >
        <Monitor />
        Open board
        <ChevronDown />
      </button>
      <nav id="board-links" hidden={!open} aria-label="Shared board access">
        <Link to="/board">
          <UserRound />
          Personal board
        </Link>
        <Link to="/classroom">
          <Building2 />
          Institution board
        </Link>
      </nav>
    </div>
  )
}

export default function SignInForm({
  identifier,
  setIdentifier,
  password,
  setPassword,
  error,
  clearError,
  busy,
  googleBusy,
  children,
  onSubmit,
  returnToInstitution,
}) {
  const [visible, setVisible] = useState(false)
  const reduced = useReducedMotion()
  const form = useRef(null)
  const progress = useRef(null)
  useLayoutEffect(() => enter(select(form.current).selectAll('.enter'), reduced), [reduced])
  useLayoutEffect(() => {
    if (!busy) return
    setVisible(false)
    const bar = select(progress.current)
    if (!reduced)
      bar
        .style('transform', 'scaleX(0)')
        .transition()
        .duration(780)
        .ease(easeCubicOut)
        .style('transform', 'scaleX(1)')
    return () => bar.interrupt().style('transform', null)
  }, [busy, reduced])
  return (
    <div className="sign-in">
      <header>
        <div className="wrap">
          <Link to="/" aria-label="Kakshya home">
            <BrandMark />
          </Link>
          <BoardLinks reduced={reduced} />
        </div>
      </header>
      <main>
        <form ref={form} onSubmit={onSubmit} onInput={clearError} aria-busy={busy || googleBusy} noValidate>
          <h1 className="enter">
            Sign in to <span>Kakshya</span>
          </h1>
          <div className="enter">
            <label htmlFor="login-identifier">Email or username</label>
            <input
              id="login-identifier"
              name="username"
              type="text"
              autoCapitalize="none"
              spellCheck={false}
              autoComplete="username"
              required
              readOnly={busy || googleBusy}
              value={identifier}
              onChange={(event) => setIdentifier(event.target.value)}
            />
          </div>
          <div className="enter">
            <div className="row">
              <label htmlFor="login-password">Password</label>
              <Link to="/auth/forgot-password">Forgot password?</Link>
            </div>
            <div className="pass">
              <input
                id="login-password"
                name="password"
                type={visible ? 'text' : 'password'}
                autoComplete="current-password"
                required
                readOnly={busy || googleBusy}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
              <button
                type="button"
                disabled={busy || googleBusy}
                aria-pressed={visible}
                aria-label={visible ? 'Hide password' : 'Show password'}
                onClick={() => setVisible((v) => !v)}
              >
                {visible ? <EyeOff /> : <Eye />}
              </button>
            </div>
          </div>
          {error && <div role="alert">{error}</div>}
          <div className="enter">
            <button type="submit" className="primary" disabled={busy || googleBusy || !identifier.trim() || !password} aria-live="polite">
              {busy ? (
                'Signing in…'
              ) : (
                <>
                  Sign in <ArrowRight />
                </>
              )}
              <i aria-hidden="true" ref={progress} hidden={!busy} />
            </button>
          </div>
          {children}
          <p className="enter">
            New to Kakshya?{' '}
            <Link
              to="/auth/register"
              state={returnToInstitution ? { from: '/institutions' } : undefined}
            >
              Create account
            </Link>
          </p>
        </form>
      </main>
      <footer>
        <div className="wrap">
          <span>© {new Date().getFullYear()} Kakshya</span>
          <Link to="/for-institutions">For institutions</Link>
        </div>
      </footer>
    </div>
  )
}
