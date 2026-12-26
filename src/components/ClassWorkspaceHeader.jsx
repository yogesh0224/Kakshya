import { useState } from 'react'
import { Check, ChevronLeft, Copy, Presentation, UsersRound } from 'lucide-react'
import { Link, NavLink } from 'react-router-dom'
import FeedbackToast from './FeedbackToast'
import '../pages/WorkspaceHome.css'
import '../styles/ClassWorkspace.css'

const tabs = [
  { label: 'Overview', suffix: '' },
  { label: 'Resources', suffix: '/resources' },
  { label: 'Past lessons', suffix: '/memories' },
]

export function TeachingLink({ item, label }) {
  const managed = item.serverBacked && item.organizationId
  return (
    <Link className="class-button bg-brand text-white hover:bg-brand-strong"
      to={managed ? '/institution-workspace/' + encodeURIComponent(item.organizationId) : '/classes/' + item.id + '/start'}>
      <Presentation size={17} aria-hidden="true" />
      {label || (managed ? 'Board access & PIN' : 'Start teaching')}
    </Link>
  )
}

function ClassWorkspaceHeader({ item, showActions = true, children }) {
  const basePath = '/classes/' + item.id
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState('')
  const subject = item.subject !== 'No subject selected' && item.subject
  const institution = item.institution !== 'Kakshya class' && item.institution

  async function copyClassCode() {
    if (!item.classCode) return
    try {
      await navigator.clipboard.writeText(item.classCode)
      setCopyError('')
      setCopied(true)
    } catch {
      setCopied(false)
      setCopyError('Could not copy the code. Select it manually instead.')
    }
  }

  return (
    <header className="class-heading ui-container-standard">
      <nav aria-label="Class breadcrumb" className="class-back">
        <Link to="/classes" className="text-muted hover:text-brand">
          <ChevronLeft size={16} aria-hidden="true" /> Classes
        </Link>
      </nav>
      <div className="class-title-row">
        <div className="min-w-0">
          <h1 aria-current="page" className="ui-page-title text-ink">{item.name}</h1>
          <div className="class-meta text-muted">
            {(subject || institution) && <span>{[subject, institution].filter(Boolean).join(' · ')}</span>}
            {item.operationalStatus && item.operationalStatus !== 'active' && (
              <span role="status" className="font-semibold text-attention-strong">
                {item.operationalStatus === 'archived' ? 'Archived' : 'Teaching paused'}
              </span>
            )}
            <NavLink to={basePath + '/students'} className="hover:text-brand">
              <UsersRound size={15} aria-hidden="true" />
              {item.students ?? 0} {Number(item.students) === 1 ? 'student' : 'students'}
            </NavLink>
            {!item.organizationId && (item.classCode ? (
              <button type="button" onClick={copyClassCode} className="hover:text-brand"
                aria-label={'Copy class code ' + item.classCode}>
                Code <span className="select-all font-semibold tracking-wide text-ink">{item.classCode}</span>
                {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
              </button>
            ) : <span>Class code unavailable</span>)}
            {copied && <FeedbackToast message="Class code copied" onDismiss={() => setCopied(false)} />}
            {copyError && <FeedbackToast message={copyError} tone="error" onDismiss={() => setCopyError('')} />}
          </div>
        </div>
        {children}
        {showActions && (!item.operationalStatus || item.operationalStatus === 'active') && <TeachingLink item={item} />}
      </div>
      <nav aria-label="Class sections" className="class-tabs">
        {tabs.map(tab => (
          <NavLink key={tab.label} to={basePath + tab.suffix} end={tab.suffix === ''} className="text-muted">
            {tab.label}
          </NavLink>
        ))}
      </nav>
    </header>
  )
}

export default ClassWorkspaceHeader
