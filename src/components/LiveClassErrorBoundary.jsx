import { Component } from 'react'

/**
 * Catch render errors in the live teaching UI so a media/presentation component
 * never turns the whole classroom into an unexplained empty browser window.
 */
export default class LiveClassErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    console.error('Kakshya live classroom render failed:', error, info)
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children

    return (
      <main className="flex min-h-screen items-center justify-center bg-[#F4F7FB] px-4 py-12">
        <section role="alert" className="w-full max-w-xl rounded-xl border border-[#E4E7EC] bg-white p-6 shadow-lg">
          <h1 className="text-[20px] font-bold text-[#101828]">The live classroom could not load</h1>
          <p className="mt-3 text-[14px] leading-6 text-[#475467]">
            Your existing class data is still stored on the server. Reload to try again,
            or return to your classes. If this happens again, open the browser
            developer console (F12) and share the first red error message.
          </p>
          {import.meta.env.DEV ? (
            <pre className="mt-4 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-[#F2F4F7] p-3 text-[12px] text-[#B42318]">
              {error?.name ? error.name + ': ' : ''}{error?.message || 'Unexpected classroom error'}
            </pre>
          ) : null}
          <div className="mt-5 flex flex-wrap gap-3">
            <button type="button" onClick={() => window.location.reload()}
              className="rounded-lg bg-[#155EEF] px-4 py-2 text-[13px] font-semibold text-white">
              Reload classroom
            </button>
            <button type="button" onClick={() => { window.location.href = '/classes' }}
              className="rounded-lg border border-[#D0D5DD] px-4 py-2 text-[13px] font-semibold text-[#344054]">
              Return to classes
            </button>
          </div>
        </section>
      </main>
    )
  }
}
