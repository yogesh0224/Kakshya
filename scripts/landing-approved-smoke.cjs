const { chromium } = require('playwright')

async function assert(condition, message) {
  if (!condition) throw new Error(message)
}

async function run() {
  const browser = await chromium.launch({ headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } })
  const errors = []
  const externalImages = []

  page.on('pageerror', (error) => errors.push('PAGEERROR: ' + error.stack))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push('CONSOLE: ' + message.text())
  })
  page.on('request', (request) => {
    if (request.resourceType() === 'image' && !request.url().startsWith('data:')) {
      externalImages.push(request.url())
    }
  })

  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' })
  const body = await page.locator('body').innerText()

  assert(body.includes('A calmer way'), 'Hero title missing')
  assert(body.includes('Teach · Share · Grow'), 'Hero eyebrow missing')
  assert(body.includes('Prepare. Teach. Continue.'), 'Hero motion line missing')
  assert(body.includes('Organised resources'), 'Feature rail missing')
  assert(body.includes('One rhythm for every class.'), 'How-it-works title missing')
  assert(body.includes('Keep the class ready.'), 'Teacher panel missing')
  assert(body.includes('Enter the class directly.'), 'Student panel missing')
  assert(externalImages.length === 0, 'Landing page requested image assets: ' + externalImages.join(', '))

  const teacherHref = await page.locator('a', { hasText: "I'm a teacher" }).getAttribute('href')
  const studentHref = await page.locator('a', { hasText: 'Join as a student' }).getAttribute('href')
  assert(teacherHref === '/auth/teacher/login', 'Teacher CTA route is wrong')
  assert(studentHref === '/auth/student/login', 'Student CTA route is wrong')

  const heroBox = await page.locator('.landing-v3-hero').boundingBox()
  assert(heroBox && heroBox.height >= 650, 'Hero height is unexpectedly small')

  const floatCards = await page.locator('.landing-v3-float-card').count()
  assert(floatCards === 4, 'Expected 4 floating hero cards')

  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload({ waitUntil: 'networkidle' })
  await page.locator('button[aria-label="Open navigation"]').click()
  assert((await page.locator('body').innerText()).includes('For teachers'), 'Mobile navigation failed')

  if (errors.length) throw new Error(errors.join('\n\n'))

  console.log('LANDING_APPROVED_DESIGN_DESKTOP_OK')
  console.log('LANDING_APPROVED_DESIGN_MOBILE_OK')
  console.log('NO_BACKGROUND_IMAGES')
  console.log('NO_RUNTIME_ERRORS')
  await browser.close()
}

run().catch((error) => {
  console.error(error)
  process.exit(1)
})
