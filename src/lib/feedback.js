// Native <dialog> gives us top-layer placement even above a room or PIN dialog.
let pending = null

export function cancelConfirmation() {
  pending?.(false)
}

export function confirmAction(message) {
  if (pending || typeof document === 'undefined') return Promise.resolve(false)
  const dialog = document.createElement('dialog')
  if (!dialog.showModal) return Promise.resolve(false)
  dialog.className = 'kk-confirm'
  dialog.setAttribute('aria-labelledby', 'kk-confirm-title')
  dialog.setAttribute('aria-describedby', 'kk-confirm-message')
  const heading = document.createElement('h2')
  heading.id = 'kk-confirm-title'
  heading.textContent = 'Confirm action'
  const detail = document.createElement('p')
  detail.id = 'kk-confirm-message'
  detail.textContent = message
  const actions = document.createElement('div')
  const cancel = document.createElement('button')
  const accept = document.createElement('button')
  cancel.type = accept.type = 'button'
  cancel.textContent = 'Cancel'
  cancel.autofocus = true
  const verb = /^(Remove|Discard|Unpair|Clear|Revoke|Deactivate|Disable|Replace|Delete|Decline|Approve|Restore|Skip|Apply|Save|Close)\b/i.exec(message)?.[1]
  accept.textContent = verb || 'Confirm'
  accept.dataset.confirm = 'true'
  if (/^(remove|discard|unpair|clear|revoke|deactivate|disable|delete|decline|cancel)\b/i.test(message)) {
    accept.className = 'kk-danger'
  }
  actions.append(cancel, accept)
  dialog.append(heading, detail, actions)
  const previous = document.activeElement

  return new Promise(resolve => {
    function finish(ok) {
      if (pending !== finish) return
      pending = null
      window.removeEventListener('pagehide', cancelConfirmation)
      window.removeEventListener('kakshya:auth-changed', cancelConfirmation)
      if (dialog.open) dialog.close()
      dialog.remove()
      if (previous?.isConnected) previous.focus({ preventScroll: true })
      resolve(ok)
    }
    pending = finish
    cancel.onclick = () => finish(false)
    accept.onclick = () => finish(true)
    dialog.oncancel = event => { event.preventDefault(); finish(false) }
    dialog.onclose = () => finish(false)
    dialog.onkeydown = event => event.stopPropagation()
    window.addEventListener('pagehide', cancelConfirmation)
    window.addEventListener('kakshya:auth-changed', cancelConfirmation)
    document.body.append(dialog)
    try {
      dialog.showModal()
      cancel.focus()
    } catch {
      finish(false)
    }
  })
}
