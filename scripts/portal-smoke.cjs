const { chromium } = require('playwright')

async function run() {
  const browser = await chromium.launch({ headless: true })
  const page = await browser.newPage()
  const errors = []

  page.on('pageerror', (error) => errors.push('PAGEERROR: ' + error.stack))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push('CONSOLE: ' + message.text())
  })

  await page.goto('http://127.0.0.1:5173/auth/teacher/login', { waitUntil: 'networkidle' })
  await page.locator('input[type="email"]').fill('suresh@example.com')
  await page.locator('input[type="password"]').fill('Kakshya123')
  await page.locator('button[type="submit"]').click()
  await page.waitForTimeout(1200)

  console.log('TEACHER_URL=' + page.url())
  console.log('TEACHER_TEXT=' + JSON.stringify((await page.locator('body').innerText()).slice(0, 1000)))

  await page.goto('http://127.0.0.1:5173/classes/dbms-tuition/students', { waitUntil: 'networkidle' })
  await page.waitForTimeout(500)
  console.log('STUDENTS_URL=' + page.url())
  console.log('STUDENTS_TEXT=' + JSON.stringify((await page.locator('body').innerText()).slice(0, 1000)))

  await page.evaluate(() => localStorage.clear())
  await page.goto('http://127.0.0.1:5173/auth/student/login', { waitUntil: 'networkidle' })
  await page.locator('input[autocomplete="username"]').fill('aarav')
  await page.locator('input[type="password"]').fill('Kakshya123')
  await page.locator('button[type="submit"]').click()
  await page.waitForTimeout(1200)
  console.log('STUDENT_URL=' + page.url())
  console.log('STUDENT_TEXT=' + JSON.stringify((await page.locator('body').innerText()).slice(0, 1000)))

  if (errors.length) {
    console.error(errors.join('\n\n'))
    process.exitCode = 1
  }

  await browser.close()
}

run().catch((error) => {
  console.error(error)
  process.exit(1)
})
