const { chromium } = require('playwright')

async function assert(condition, message) {
  if (!condition) throw new Error(message)
}

async function run() {
  const browser = await chromium.launch({ headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  const errors = []

  page.on('pageerror', (error) => errors.push('PAGEERROR: ' + error.stack))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push('CONSOLE: ' + message.text())
  })

  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' })
  const landingText = await page.locator('body').innerText()
  assert(landingText.includes('One teaching space for every class.'), 'Public landing hero did not render')
  assert(page.url().endsWith('/'), 'Root route should remain public')

  await page.goto('http://127.0.0.1:5173/auth/teacher/login', { waitUntil: 'networkidle' })
  await page.locator('input[type="email"]').fill('suresh@example.com')
  await page.locator('input[type="password"]').fill('Kakshya123')
  await page.locator('button[type="submit"]').click()
  await page.waitForURL('**/app')
  await page.waitForTimeout(450)
  const teacherText = await page.locator('body').innerText()
  assert(teacherText.includes('Your teaching day'), 'Teacher home did not render at /app')

  const teacherHomeHref = await page.locator('a[href="/app"]').first().getAttribute('href')
  assert(teacherHomeHref === '/app', 'Teacher home navigation was not migrated to /app')

  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' })
  const signedLandingText = await page.locator('body').innerText()
  assert(signedLandingText.includes('Open workspace'), 'Signed-in landing CTA did not expose workspace')

  await page.evaluate(() => localStorage.clear())
  await page.goto('http://127.0.0.1:5173/auth/student/login', { waitUntil: 'networkidle' })
  await page.locator('input[autocomplete="username"]').fill('aarav')
  await page.locator('input[type="password"]').fill('Kakshya123')
  await page.locator('button[type="submit"]').click()
  await page.waitForURL('**/student')
  await page.waitForTimeout(450)
  const studentText = await page.locator('body').innerText()
  assert(studentText.includes('What’s happening now'), 'Student home did not remain at /student')

  await page.goto('http://127.0.0.1:5173/not-a-real-route', { waitUntil: 'networkidle' })
  await page.waitForTimeout(200)
  assert(page.url().endsWith('/'), 'Unknown public route should fall back to landing page')

  if (errors.length) {
    throw new Error(errors.join('\n\n'))
  }

  console.log('LANDING_ROUTE_OK')
  console.log('TEACHER_APP_ROUTE_OK')
  console.log('STUDENT_ROUTE_OK')
  console.log('NO_RUNTIME_ERRORS')
  await browser.close()
}

run().catch((error) => {
  console.error(error)
  process.exit(1)
})
