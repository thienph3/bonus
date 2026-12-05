import { createRequire } from 'node:module'
import fs from 'node:fs'
import zlib from 'node:zlib'
const require = createRequire(import.meta.url)
const { default: readXlsx } = await import(new URL('../../node_modules/read-excel-file/node/index.js', import.meta.url).href)
const file = (process.env.E2E_OUT ?? '/tmp/e2e') + '/dl/' + fs.readdirSync((process.env.E2E_OUT ?? '/tmp/e2e') + '/dl').find((f) => f.endsWith('.xlsx'))
const sheets = await readXlsx(fs.createReadStream(file))
console.log('sheets', sheets.map((s) => `${s.sheet}:${s.data.length}`).join(', '))
const result = sheets.find((s) => s.sheet === 'Result').data
const header = result[0]
const col = (re) => header.findIndex((h) => re.test(String(h)))
const ib1 = col(/^bonus_1$|mốc 1|bonus1/i), ib2 = col(/^bonus_2$|mốc 2|bonus2/i), ib3 = col(/^bonus_3$|mốc 3|bonus3/i)
console.log('header', JSON.stringify(header).slice(0, 400), 'idx', ib1, ib2, ib3)
const ref = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL('../../data/dart_reference.json.gz', import.meta.url).pathname)).toString())
const rows = result.slice(1)
const sum = (i) => rows.reduce((a, r) => a + Number(r[i] ?? 0), 0)
console.log('rows', rows.length, 'ref rows', ref.rows.length)
console.log('export sums', sum(ib1), sum(ib2), sum(ib3), 'total', sum(ib1) + sum(ib2) + sum(ib3), 'ref total', ref.stats.total_bonus)
let diff = 0
ref.rows.forEach((r, i) => { const x = rows[i]; if (!x || Number(x[ib1] ?? 0) !== r[8] || Number(x[ib2] ?? 0) !== r[9] || Number(x[ib3] ?? 0) !== r[10]) diff++ })
console.log('per-row differences vs Dart (Result sheet in import order):', diff)
const md = sheets.find((s) => /Matching/i.test(s.sheet)).data
console.log('matching rows', md.length - 1, 'ref', ref.matching.length)
