const {chromium} = require('playwright')
const assert = require('node:assert/strict')

async function smoke(){
  const browser = await chromium.launch({channel:'chrome'})
  try {
    const page = await browser.newPage()
    page.setDefaultTimeout(10000)
    const click = name => page.getByRole('button',{name,exact:true}).click()
    const credentials = async name => {
      await page.locator('[name=username]').fill(name)
      await page.locator('[name=password]').fill(process.env.ADMIN_PASSWORD)
    }
    await page.goto('http://127.0.0.1:8000')
    await credentials('admin')
    await click('Sign in')
    await click('Add user')
    await credentials('employee1')
    await click('Create account')
    await page.getByText('Created employee1').waitFor()
    await click('Assets')
    await click('+ Register asset')
    await page.getByLabel('Asset tag').fill('PC1')
    await page.getByLabel('Device name').fill('Desktop')
    await click('Save')
    await page.getByText('Desktop').waitFor()
    await click('Sign out')
    await credentials('employee1')
    await click('Sign in')
    await click('+ New ticket')
    await page.getByLabel('Subject').fill('Printer offline')
    await click('Save')
    await page.getByText('Printer offline').waitFor()
    assert.equal(await page.getByText('Desktop').count(),0)
    await click('Sign out')
    await page.getByText('Sign in to VAY Desk').waitFor()
  } finally {await browser.close()}
}
smoke().catch(error=>{console.error(error);process.exitCode=1})
