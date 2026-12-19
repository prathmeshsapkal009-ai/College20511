from playwright.sync_api import sync_playwright
from pathlib import Path
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=__import__('os').getenv('CHROMIUM'),args=['--no-sandbox'])
 page=b.new_page(viewport={'width':1440,'height':960})
 errors=[]
 page.on('pageerror',lambda x:errors.append(str(x)))
 page.set_default_timeout(4000)
 page.goto(Path('SentinelX.html').resolve().as_uri())
 page.wait_for_timeout(900)
 print(errors,page.locator('body').inner_text()[:200])
 page.screenshot(path='/tmp/d.png')
 page.locator('tbody tr').first.click()
 page.wait_for_selector('.react-flow__node')
 page.get_by_text('Create case',exact=True).click()
 page.get_by_text('Review & notes').first.click()
 page.locator('textarea').fill('test review')
 page.get_by_text('Submit feedback').click()
 page.reload()
 for i in range(13):
  page.locator('aside button').nth(i).click()
  if i==8:assert 'test review' in page.locator('body').inner_text()
  if i==10:
   page.get_by_text('Start',exact=True).click()
   page.wait_for_timeout(550)
   page.get_by_text('Pause',exact=True).click()
  if i==11:
   page.locator('input[type=file]').set_input_files('SentinelX/datasets/sample.csv')
   page.get_by_text('Process & score batch').click()
   assert 'sample.csv' in page.locator('body').inner_text()
 page.set_viewport_size({'width':390,'height':850})
 page.reload()
 page.wait_for_timeout(450)
 print(page.evaluate('document.body.scrollWidth'),errors)
 assert not errors
