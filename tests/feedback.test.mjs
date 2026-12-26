import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { confirmAction, cancelConfirmation } from '../src/lib/feedback.js'

function setup(t) {
  const browser = new EventTarget()
  let focused
  let dialog
  function element() {
    return {
      dataset: {},
      setAttribute(key, value) { this[key] = value },
      append(...children) { this.children = children },
      focus() { focused = this },
      showModal() { this.open = true },
      close() { this.open = false },
      remove() { this.removed = true },
    }
  }
  const trigger = { ...element(), isConnected: true }
  globalThis.window = browser
  globalThis.document = {
    activeElement: trigger,
    createElement: element,
    body: { append(node) { dialog = node } },
  }
  t.after(() => {
    cancelConfirmation()
    delete globalThis.document
    delete globalThis.window
  })
  return { browser, trigger, dialog: () => dialog, focus: () => focused }
}

test('only the explicit action accepts and returns focus to the initiating control', async t => {
  const ui = setup(t)
  const result = confirmAction('Remove <item>?')
  const dialog = ui.dialog()
  const [, description, actions] = dialog.children
  const [cancel, accept] = actions.children
  assert.equal(description.textContent, 'Remove <item>?')
  assert.equal(ui.focus(), cancel)
  assert.equal(accept.textContent, 'Remove')
  assert.equal(await confirmAction('A second request'), false)
  accept.onclick()
  assert.equal(await result, true)
  assert.equal(dialog.removed, true)
  assert.equal(ui.focus(), ui.trigger)
})

test('Cancel, Escape, navigation and account changes cannot approve an operation', async t => {
  const ui = setup(t)
  for (const dismiss of [
    dialog => dialog.children[2].children[0].onclick(),
    dialog => dialog.oncancel(new Event('cancel')),
    cancelConfirmation,
    () => ui.browser.dispatchEvent(new Event('pagehide')),
    () => ui.browser.dispatchEvent(new Event('kakshya:auth-changed')),
  ]) {
    const result = confirmAction('Discard changes?')
    const dialog = ui.dialog()
    dismiss(dialog)
    dialog.children[2].children[1].onclick()
    assert.equal(await result, false)
    assert.equal(dialog.open, false)
  }
})

test('no page calls browser dialogs', () => {
  const src = new URL('../src/', import.meta.url)
  for (const path of readdirSync(src, { recursive: true })) {
    if (!/\.jsx?$/.test(path)) continue
    assert.doesNotMatch(readFileSync(new URL(path, src), 'utf8'),
      /\b(?:window|globalThis)\s*\.\s*(?:alert|confirm|prompt)\s*\(/, path)
  }
})
