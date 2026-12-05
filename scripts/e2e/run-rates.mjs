// Extra E2E steps for the rates / merge / run-list flow.
// Called from run.mjs after the basic 13 steps (user is on the login page).
import fs from 'node:fs'
import { createReadStream } from 'node:fs'
import { makeRatesXlsx } from './make-rates-xlsx.mjs'

const { default: readXlsx } = await import(
  new URL('../../node_modules/read-excel-file/node/index.js', import.meta.url).href)

/** Round half away from zero — matches the app's formula (Dart num.round()). */
const roundHalf = n => Math.sign(n) * Math.floor(Math.abs(n) + 0.5)

/**
 * Read the rates xlsx, verify required columns, compare Summary finals against
 * an independent computation from Result rows (rate_1=1 %, rate_2=0.5 %, rate_3=0.2 %).
 * Returns a Map<customer_code, final_total> for the re-export comparison.
 */
async function checkRatesXlsx(file) {
  const sheets = await readXlsx(createReadStream(file))
  const sumS = sheets.find(s => s.sheet === 'Summary')
  const resS = sheets.find(s => s.sheet === 'Result')
  if (!sheets.find(s => s.sheet === 'Merges'))  throw new Error('Merges sheet missing from export')
  if (!sumS) throw new Error('Summary sheet missing')
  if (!resS) throw new Error('Result sheet missing')
  const sumH = sumS.data[0].map(h => String(h ?? ''))
  const resH = resS.data[0].map(h => String(h ?? ''))
  for (const c of ['rate_key', 'final_bonus_1', 'final_bonus_2', 'final_bonus_3', 'final_total'])
    if (!sumH.includes(c)) throw new Error(`Summary missing column "${c}" (cols: ${sumH.join(', ')})`)
  for (const c of ['rate_1', 'rate_2', 'rate_3'])
    if (!resH.includes(c)) throw new Error(`Result missing column "${c}"`)
  // Build per-customer bonus sums from the Result sheet.
  const ic  = resH.indexOf('customer_code')
  const ib1 = resH.indexOf('bonus_1'), ib2 = resH.indexOf('bonus_2'), ib3 = resH.indexOf('bonus_3')
  const bmap = new Map()
  for (const r of resS.data.slice(1)) {
    const code = String(r[ic] ?? ''); if (!code) continue
    const e = bmap.get(code) ?? { b1: 0, b2: 0, b3: 0 }
    e.b1 += +(r[ib1] ?? 0); e.b2 += +(r[ib2] ?? 0); e.b3 += +(r[ib3] ?? 0)
    bmap.set(code, e)
  }
  // Compare Summary finals against the independent computation.
  const sc  = sumH.indexOf('customer_code')
  const sf1 = sumH.indexOf('final_bonus_1'), sf2 = sumH.indexOf('final_bonus_2')
  const sf3 = sumH.indexOf('final_bonus_3'), sft = sumH.indexOf('final_total')
  let diffs = 0
  for (const r of sumS.data.slice(1)) {
    const code = String(r[sc] ?? ''), e = bmap.get(code)
    if (!e) continue
    // rate_1=1 %, rate_2=0.5 %, rate_3=0.2 % (the *,* row we injected)
    const exp1 = roundHalf(e.b1 / 100)
    const exp2 = roundHalf(e.b2 * 0.5 / 100)
    const exp3 = roundHalf(e.b3 * 0.2 / 100)
    if (+(r[sf1]) !== exp1 || +(r[sf2]) !== exp2 || +(r[sf3]) !== exp3) diffs++
  }
  if (diffs) throw new Error(`${diffs} customer(s): Summary finals ≠ independent computation`)
  return new Map(sumS.data.slice(1).map(r => [String(r[sc] ?? ''), +(r[sft] ?? 0)]))
}

/**
 * Run the rates / merge / run-list E2E flow.
 * Precondition: the browser is on the login page.
 * Uses DL_RATES as the download directory (separate from the basic flow's DL).
 */
export async function runRatesFlow({ page, cdp, step, waitText, clickText, PW, OUT, INPUT, DL_RATES }) {
  // Prepare the enriched workbook and the download directory.
  fs.mkdirSync(DL_RATES, { recursive: true })
  for (const f of fs.readdirSync(DL_RATES)) fs.unlinkSync(`${DL_RATES}/${f}`)
  const ratesInput = `${OUT}/rates-input.xlsx`
  makeRatesXlsx(INPUT, ratesInput)
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: DL_RATES })

  const sleep = ms => new Promise(r => setTimeout(r, ms))
  const waitDl = async () => {
    for (let i = 0; i < 120; i++) {
      const f = fs.readdirSync(DL_RATES).filter(x => x.endsWith('.xlsx'))
      if (f.length) return `${DL_RATES}/${f[0]}`
      await sleep(500)
    }
    throw new Error('timeout waiting for xlsx download in DL_RATES')
  }
  let firstFinals = null

  await step('rates: login', async () => {
    await page.type('input[autocomplete="username"]', 'e2e-user')
    await page.type('input[type="password"]', PW)
    await clickText('Đăng nhập')
    await waitText(/Chọn file Excel/)
  })

  await step('rates: upload xlsx with bonus_rates → overview shows rate rule', async () => {
    const inp = await page.waitForSelector('input[type="file"]')
    await inp.uploadFile(ratesInput)
    await waitText(/Tỷ lệ % chiết khấu/, 30000)
    if (!(await page.evaluate(() => document.body.innerText)).includes('hethu2024'))
      throw new Error('look-alike hethu2024 not shown in overview')
  })

  await step('rates: confirm look-alike merge (seasonal code Gộp\u2026 → Xác nhận gộp)', async () => {
    // Click the first "Gộp…" button (seasonalCode comes first in FIELD_ORDER).
    const btn = await page.waitForSelector(
      '::-p-xpath(//button[normalize-space(.)="Gộp\u2026"])', { timeout: 10000 })
    await btn.click()
    await waitText(/Xác nhận gộp/)
    // Track worker messages to confirm remerge was sent and processed.
    const wmBefore = await page.evaluate(() => window.__wm.length)
    await clickText('Xác nhận gộp')
    await page.waitForFunction(() => !document.querySelector('[role="dialog"]'), { timeout: 10000 })
    // Confirm the worker received the remerge message and sent back a new profile.
    // The merge itself is verified via the Merges sheet in the subsequent export step.
    await page.waitForFunction(
      (n) => window.__wm.length > n && window.__wm.slice(n).some(m => m === 'in:parsed'),
      { timeout: 15000 }, wmBefore)
  })

  await step('rates: calculate → preview shows "Tiền thưởng cuối"', async () => {
    await clickText('Tính toán')
    await waitText(/Tiền thưởng cuối/, 30000)
  })

  await step('rates: export → check columns and independent computation', async () => {
    for (const f of fs.readdirSync(DL_RATES)) fs.unlinkSync(`${DL_RATES}/${f}`)
    await clickText('Xuất Excel (Ctrl+E)')
    const file = await waitDl()
    firstFinals = await checkRatesXlsx(file)
    return `${firstFinals.size} customers verified, file ${file.split('/').pop()}`
  })

  await step('rates: back to preview and save run', async () => {
    await clickText('Quay lại kết quả')
    await waitText(/Lưu kỳ/)
    await clickText('Lưu kỳ')
    const nameInput = await page.waitForSelector('[role="dialog"] input')
    await nameInput.type('E2E kỳ có tỷ lệ')
    await clickText('Lưu')
    await page.waitForFunction(() => !document.querySelector('[role="dialog"]'), { timeout: 30000 })
  })

  await step('rates: open Các kỳ đã lưu → run listed, click Mở', async () => {
    await clickText('Các kỳ đã lưu')
    await waitText(/E2E kỳ có tỷ lệ/, 15000)
    await clickText('Mở')
    await waitText(/Xuất Excel/, 20000)
  })

  await step('rates: re-export from reopened run → finals match first export', async () => {
    for (const f of fs.readdirSync(DL_RATES)) fs.unlinkSync(`${DL_RATES}/${f}`)
    await clickText('Xuất Excel (Ctrl+E)')
    const file2 = await waitDl()
    const sheets2 = await readXlsx(createReadStream(file2))
    const sumS2 = sheets2.find(s => s.sheet === 'Summary')
    const sumH2 = sumS2.data[0].map(h => String(h ?? ''))
    const sc2 = sumH2.indexOf('customer_code'), sft2 = sumH2.indexOf('final_total')
    let mismatches = 0
    for (const r of sumS2.data.slice(1)) {
      const code = String(r[sc2] ?? ''), expected = firstFinals.get(code)
      if (expected !== undefined && +(r[sft2] ?? 0) !== expected) mismatches++
    }
    if (mismatches) throw new Error(`${mismatches} final_total mismatch(es) on re-export`)
    return `re-export OK, ${sumS2.data.length - 1} customers`
  })

  await step('rates: navigate to run list, delete all, logout', async () => {
    // We're in ExportedView; app bar "Các kỳ đã lưu" is always reachable.
    await clickText('Các kỳ đã lưu')
    await clickText('Xóa toàn bộ')
    await clickText('Xóa tất cả')
    await page.waitForFunction(
      () => !document.body.innerText.includes('E2E kỳ có tỷ lệ'), { timeout: 30000 })
    await (await page.waitForSelector('button[aria-label="Đăng xuất"]')).click()
    await waitText(/Đăng nhập/)
  })
}
