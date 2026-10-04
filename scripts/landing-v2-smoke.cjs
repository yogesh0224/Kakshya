const { chromium } = require('playwright')

async function assert(condition, message) {
  if (!condition) throw new Error(message)
}

async function run() {
  const browser = await chromium.launch({ headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  const errors = []
  const badResponses = []

  page.on('pageerror', (error) => errors.push('PAGEERROR: ' + error.stack))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push('CONSOLE: ' + message.text())
  })
  page.on('response', (response) => {
    if (response.status() >= 400 && response.url().includes('pexels')) {
      badResponses.push(response.status() + ' ' + response.url())
    }
  })

  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' })
  const text = await page.locator('body').innerText()
  assert(text.includes('A calmer way'), 'Landing hero did not render')
  assert(text.includes('Prepare. Teach. Continue.'), 'Typewriter line missing')
  assert(text.includes('Reusable materials'), 'Feature bar missing')
  assert(text.includes('One rhythm for every class.'), 'How it works section missing')

  const teacherHref = await page.locator('a', { hasText: "I'm a teacher" }).getAttribute('href')
  const studentHref = await page.locator('a', { hasText: "I'm a student" }).getAttribute('href')
  assert(teacherHref === '/auth/teacher/login', 'Teacher CTA points to wrong route')
  assert(studentHref === '/auth/student/login', 'Student CTA points to wrong route')

  await page.goto('http://127.0.0.1:5173/auth/teacher/login', { waitUntil: 'networkidle' })
  await page.locator('input[type="email"]').fill('suresh@example.com')
  await page.locator('input[type="password"]').fill('Kakshya123')
  await page.locator('button[type="submit"]').click()
  await page.waitForURL('**/app')
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' })
  const signedText = await page.locator('body').innerText()
  assert(signedText.includes('Open workspace'), 'Signed-in landing state missing')

  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload({ waitUntil: 'networkidle' })
  await page.locator('button[aria-label="Open navigation"]').click()
  const mobileText = await page.locator('body').innerText()
  assert(mobileText.includes('How it works'), 'Mobile navigation did not open')

  if (badResponses.length) {
    throw new Error('Hero photo failed to load: ' + badResponses.join(', '))
  }
  if (errors.length) {
    throw new Error(errors.join('\n\n'))
  }

  console.log('LANDING_V2_DESKTOP_OK')
  console.log('LANDING_V2_MOBILE_OK')
  console.log('LANDING_V2_ROUTES_OK')
  console.log('LANDING_V2_HERO_IMAGE_OK')
  console.log('NO_RUNTIME_ERRORS')

  await browser.close()
}

run().catch((error) => {
  console.error(error)
  process.exit(1)
})
