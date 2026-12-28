const { chromium } = require('playwright')
const path = require('node:path')
const fs = require('node:fs')
const crypto = require('node:crypto')
const cache = process.env.PROMO_STORY || 'D:/ARTINXSoul-story'
const target = 'https://bbs.robomaster.com/wiki/20204847/1969149?source=7'
async function capture() {
  fs.mkdirSync(cache, { recursive: true })
  const browser = await chromium.launch({ headless:true, channel:'msedge' })
  try {
    const page = await browser.newPage({ viewport:{ width:1600, height:900 }, deviceScaleFactor:1.2 })
    await page.goto(target, { waitUntil:'domcontentloaded' })
    const doc = page.getByText('下载文件', { exact:true }).first()
    await doc.waitFor()
    await page.waitForTimeout(3200)
    await page.mouse.click(103,66)
    await page.waitForTimeout(700)
    const screenshot = await page.screenshot()
    const event = page.waitForEvent('download')
    await doc.click()
    const download = await event
    const data = fs.readFileSync(await download.path())
    const source = require('../config/rules.json').rulebook_2027.source
    if (crypto.createHash('sha256').update(data).digest('hex') !== source.sha256)
      throw Error('The official manual has changed. Check the PDF version and page layout.')
    fs.writeFileSync(path.join(cache,'manual.pdf'), data)
    fs.writeFileSync(path.join(cache,'clean.png'), screenshot)
  } finally { await browser.close() }
}
capture().catch(error => { console.error(error); process.exitCode = 1 })
