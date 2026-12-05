// End-to-end smoke test of the bonus web app in a real browser (Microsoft Edge, headless) against `wrangler dev`.
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
const require = createRequire(path.resolve(process.env.PUPPETEER_FROM ?? new URL('../../package.json', import.meta.url).pathname))
const puppeteer = require('puppeteer-core')
import { runRatesFlow } from './run-rates.mjs'

const BASE = process.env.BASE_URL ?? 'http://localhost:8799'
// The run deletes every saved run ("Xóa toàn bộ"): refuse anything but a local server unless explicitly allowed.
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(BASE) && process.env.E2E_ALLOW_REMOTE !== '1') {
  throw new Error(`refusing to run destructive E2E against ${BASE}; set E2E_ALLOW_REMOTE=1 to override`)
}
const INPUT = new URL('../../data/input.xlsx', import.meta.url).pathname
const OUT = process.env.E2E_OUT ?? '/tmp/e2e'
const DL = OUT + '/dl' // basic-flow downloads (checked by check-export.mjs)
const DL_RATES = OUT + '/dl-rates' // rates-flow downloads (checked inline)
fs.mkdirSync(OUT, { recursive: true })
fs.chmodSync(OUT, 0o700)  // restrict to owner; /tmp/e2e is shared without this
const PW = process.env.E2E_PASSWORD ?? (() => { throw new Error('set E2E_PASSWORD (APP_PASSWORD from .dev.vars)') })()
fs.mkdirSync(DL, { recursive: true })
for (const f of fs.readdirSync(DL)) fs.unlinkSync(`${DL}/${f}`)

const results = []
const step = async (name, fn) => {
  const t = Date.now()
  try { const info = await fn(); results.push({ name, ok: true, ms: Date.now() - t, info }); console.log(`OK   ${name} (${Date.now() - t} ms)${info ? ' — ' + info : ''}`) }
  catch (e) { results.push({ name, ok: false, error: String(e) }); console.log(`FAIL ${name}: ${e}`); throw e }
}

const browser = await puppeteer.launch({ executablePath: process.env.BROWSER ?? '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', headless: true,
  args: ['--no-first-run'] })
const page = await browser.newPage()
await page.setViewport({ width: 1400, height: 1000 })
const cdp = await page.createCDPSession()
await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: DL })
const consoleErrors = []
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()) })
page.on('pageerror', (e) => consoleErrors.push(String(e)))
let beforeUnloadPrompts = 0
page.on('dialog', async (d) => { if (d.type() === 'beforeunload') beforeUnloadPrompts++; await d.accept() })
page.on('workercreated', (w) => { w.on('console', (m) => console.log('WORKER CONSOLE', m.type(), m.text().slice(0, 300))) })
// Long tasks on the main thread (> 50 ms), to check the UI stays responsive while the worker parses/calculates.
await page.evaluateOnNewDocument(() => {
  window.__wm = []
  const W = window.Worker
  window.Worker = class extends W {
    constructor(...a) { super(...a); this.addEventListener('message', (e) => window.__wm.push('in:' + e.data?.type)); this.addEventListener('error', (e) => window.__wm.push('err:' + e.message)) }
    postMessage(m, t) { window.__wm.push('out:' + m?.type); return super.postMessage(m, t) }
  }
  window.__long = []
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push({ d: Math.round(e.duration), t: Math.round(e.startTime) }) })
    .observe({ type: 'longtask', buffered: true })
})
const text = () => page.evaluate(() => document.body.innerText)
const waitText = (re, timeout = 120000) => page.waitForFunction((s) => new RegExp(s).test(document.body.innerText), { timeout }, re.source)
const clickText = async (t) => { const el = await page.waitForSelector(`::-p-xpath(//button[normalize-space(.)=${JSON.stringify(t)}])`, { timeout: 30000 }); await el.click() }
const longSince = async (t0) => (await page.evaluate(() => window.__long)).filter((x) => x.t >= t0)

try {
  await step('login page loads with CSP header', async () => {
    const res = await page.goto(BASE, { waitUntil: 'load' })
    const csp = res.headers()['content-security-policy']
    if (!csp || !csp.includes("script-src 'self'")) throw new Error('CSP missing')
    await waitText(/Đăng nhập/)
  })
  await step('wrong password is rejected', async () => {
    await page.type('input[autocomplete="username"]', 'e2e-user')
    await page.type('input[type="password"]', 'wrong-password-123')
    await clickText('Đăng nhập')
    await waitText(/Sai tên đăng nhập hoặc mật khẩu/)
  })
  await step('login with the configured user', async () => {
    await page.$eval('input[type="password"]', (el) => { el.select() })
    await page.type('input[type="password"]', PW)
    await page.$eval('input[autocomplete="username"]', (el) => el.select())
    await page.type('input[autocomplete="username"]', 'e2e-user')
    await clickText('Đăng nhập')
    await waitText(/Chọn file Excel/)
    if (!/TK 131/.test(await text())) throw new Error('TK 131 notice missing')
  })
  let t0
  await step('pre-process: upload input.xlsx → data overview', async () => {
    t0 = await page.evaluate(() => performance.now())
    const input = await page.waitForSelector('input[type="file"]')
    await input.uploadFile(INPUT)
    await waitText(/Tính toán/)
    const body = await text()
    if (body.includes('1899')) throw new Error('placeholder date 1899 shown in the overview')
    const must = ['31.965', 'HETHU2024', 'hethu2024', 'Bán mặt', 'A03', 'có thể trùng']
    const miss = must.filter((m) => !body.includes(m))
    if (miss.length) throw new Error('overview missing: ' + miss.join(', '))
    const lt = await longSince(t0)
    return `max main-thread task ${Math.max(0, ...lt.map((x) => x.d))} ms (${lt.length} tasks > 50 ms)`
  })
  await page.screenshot({ path: (process.env.E2E_OUT ?? '/tmp/e2e') + '/1-overview.png', fullPage: true })
  await step('calculate → preview with new labels', async () => {
    t0 = await page.evaluate(() => performance.now())
    await clickText('Tính toán')
    await waitText(/Lưu kỳ/)
    const body = await text()
    if (!body.includes('282.934.379.722')) throw new Error('total eligible amount not 282.934.379.722')
    for (const m of ['Tổng tiền đủ ĐK thưởng', 'Đủ ĐK mốc 1', 'Số dòng']) if (!body.includes(m)) throw new Error('label missing: ' + m)
    if (/Đối soát/.test(body)) throw new Error('reconciliation tick still shown')
    const lt = await longSince(t0)
    return `max main-thread task ${Math.max(0, ...lt.map((x) => x.d))} ms (${lt.length} tasks > 50 ms)`
  })
  await page.screenshot({ path: (process.env.E2E_OUT ?? '/tmp/e2e') + '/2-preview.png', fullPage: true })
  let customer
  await step('post-process: customer debug view', async () => {
    customer = await page.evaluate(() => {
      const cell = [...document.querySelectorAll('table tbody tr td')].find((td) => /^KH/.test(td.innerText.trim()))
      return cell ? cell.innerText.trim().split(/\s/)[0] : null
    })
    if (!customer) throw new Error('no customer code found in the top table')
    await clickText('Xem chi tiết khách hàng')
    const box = await page.waitForSelector('[role="dialog"] input')
    await box.type(customer)
    const opt = await page.waitForSelector('[role="option"]', { timeout: 10000 })
    await opt.click()
    await waitText(/Thứ tự sắp xếp FIFO/)
    const body = await page.$eval('[role="dialog"]', (d) => d.innerText)
    for (const m of ['Chi nhánh:', 'Tồn trước', 'Tồn sau', '→']) if (!body.includes(m)) throw new Error('debug missing: ' + m)
    if (!/mốc 1|mốc 2|mốc 3/.test(body)) throw new Error('no tier reason shown')
    return `customer ${customer}`
  })
  await page.screenshot({ path: (process.env.E2E_OUT ?? '/tmp/e2e') + '/3-debug.png', fullPage: true })
  await clickText('Đóng')
  await page.waitForFunction(() => !document.querySelector('[role="dialog"]'), { timeout: 10000 })
  await step('unsaved guard asks before choosing another file', async () => {
    await clickText('Chọn file khác')
    await waitText(/Kết quả chưa được lưu/)
    await clickText('Hủy')
    // wait for the dialog and its backdrop to finish closing before the next click
    await page.waitForFunction(() => !document.querySelector('[role="dialog"]') && !document.querySelector('.MuiBackdrop-root'), { timeout: 10000 })
  })
  await step('export Excel (built in the worker) downloads CKTT_<period>.xlsx', async () => {
    await clickText('Xuất Excel (Ctrl+E)')
    for (let i = 0; i < 120; i++) { const f = fs.readdirSync(DL).filter((x) => x.endsWith('.xlsx')); if (f.length) return f[0]; await new Promise((r) => setTimeout(r, 500)) }
     throw new Error('no download; worker msgs: ' + JSON.stringify(await page.evaluate(() => window.__wm.slice(-8))) + ' page: ' + (await text()).replace(/\s+/g, ' ').slice(0, 400))
  })
  await step('leaving an unsaved result triggers the browser beforeunload prompt', async () => {
    await page.goto(BASE, { waitUntil: 'load' })
    if (beforeUnloadPrompts < 1) throw new Error('no beforeunload prompt')
  })
  // Re-run quickly and save the run, then reopen it.
  await step('save run to D1', async () => {
    await waitText(/Chọn file Excel/)
    await (await page.waitForSelector('input[type="file"]')).uploadFile(INPUT)
    await waitText(/Tính toán/); await clickText('Tính toán'); await waitText(/Lưu kỳ/)
    await clickText('Lưu kỳ')
    const name = await page.waitForSelector('[role="dialog"] input')
    await name.type('E2E kỳ thử')
    await clickText('Lưu')
    await page.waitForFunction(() => !document.querySelector('[role="dialog"]'), { timeout: 60000 })
    // The run name appears in the RunListPage ("Các kỳ đã lưu" button in app bar).
    await clickText('Các kỳ đã lưu')
    await waitText(/E2E kỳ thử/, 30000)
  })
  await step('reopen saved run and debug a customer from stored data', async () => {
    await page.reload({ waitUntil: 'load' })
    // After reload the app is in initial state; navigate to the run list to find the saved run.
    await waitText(/Chọn file Excel/)
    await clickText('Các kỳ đã lưu')
    await waitText(/E2E kỳ thử/)
    await clickText('Mở')
    await waitText(/Xem chi tiết khách hàng/)
    const body = await text()
    if (!body.includes('282.934.379.722')) throw new Error('reopened total differs')
    if (/Lưu kỳ/.test(body)) throw new Error('"Lưu kỳ" shown for an opened run')
    await clickText('Xem chi tiết khách hàng')
    const box = await page.waitForSelector('[role="dialog"] input'); await box.type(customer)
    await (await page.waitForSelector('[role="option"]')).click()
    await waitText(/Thứ tự sắp xếp FIFO/)
    await clickText('Đóng')
    await page.waitForFunction(() => !document.querySelector('[role="dialog"]'), { timeout: 10000 })
  })
  await step('delete all runs', async () => {
    // "Xóa toàn bộ" is in the RunListPage; navigate there first from the preview state.
    await clickText('Các kỳ đã lưu')
    await clickText('Xóa toàn bộ')
    await clickText('Xóa tất cả')
    await page.waitForFunction(() => !document.body.innerText.includes('E2E kỳ thử'), { timeout: 30000 })
  })
  await step('logout returns to login', async () => {
    await (await page.waitForSelector('button[aria-label="Đăng xuất"]')).click()
    await waitText(/Đăng nhập/)
  })
  // — New rates / merge / run-list flow (steps 14 – 22) —————————————
  await runRatesFlow({ page, cdp, step, waitText, clickText, PW, OUT, INPUT, DL_RATES })
} finally {
  const real = consoleErrors.filter((e) => !/401|Failed to load resource/.test(e))
  console.log('console errors:', real.length ? real.slice(0, 5) : 'none')
  fs.writeFileSync((process.env.E2E_OUT ?? '/tmp/e2e') + '/results.json', JSON.stringify({ results, consoleErrors: real }, null, 2))
  await browser.close()
}
