"""Run the same interaction tests on a staged project subpath and the published site."""
import argparse
import subprocess
import json
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import shutil
import sys
import tempfile
from threading import Thread
from urllib.request import urlopen
from playwright.sync_api import sync_playwright, expect

sys.path.insert(0, str(Path(__file__).resolve().parent))
from release import WEB, ROOT, get
from reference import check as exact, check_witness


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass


def check(browser,url,w,h,out):
    errors=[]
    seen=set()

    def open_page():
        page=browser.new_page(viewport=dict(width=w,height=h),has_touch=w<=390)
        page.set_default_timeout(10000)
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('console',lambda m:errors.append(m.text) if m.type in ('warning','error') else None)
        page.on('requestfailed',lambda r:errors.append(r.url) if r.failure!='net::ERR_ABORTED' else None)
        page.on('response',lambda r:seen.add(r.url) if r.ok or r.status==304 else errors.append(str(r.status)))
        return page,page.locator

    page,L=open_page()

    def click(id):
        L('#'+id).click()

    def layout():
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert page.evaluate("""() => {
          const r=document.querySelector('#board').getBoundingClientRect()
          return [...document.querySelectorAll('#board text')].every(t=>{
            const b=t.getBoundingClientRect()
            return b.top>=r.top && b.bottom<=r.bottom && b.left>=r.left && b.right<=r.right
          })
        }""")
        assert not errors,errors

    board=json.loads(get('examples/board.json'))

    def download(id):
        with page.expect_download() as d:
            click(id)
        return d.value.path().read_bytes()

    def validate(job,args=(),small=False):
        assert json.loads(download('file'))==job
        data=download('json')
        report=json.loads(data)
        assert report['job']==job
        (exact if small else check_witness)(report)
        with tempfile.TemporaryDirectory() as d:
            inp=Path(d)/'input.json'
            inp.write_text(json.dumps(job,sort_keys=True))
            cli=['node','cli.mjs']
            assert data==subprocess.check_output(cli+['plan',str(inp)],cwd=ROOT)
            csv=download('csv')
            assert csv==subprocess.check_output(cli+['csv',str(inp),*map(str,args)],cwd=ROOT)
            assert len(csv.splitlines())==1+len(job['a'])+len(job['b'])-report['best']
        layout()

    def ready():
        expect(L('h1')).to_have_text('Placement alignment')
        expect(L('#stats b').first).to_have_text('13 / 14')
        expect(L('#stats b').nth(1)).to_have_text('12')
        expect(L('#stats b').nth(2)).to_have_text('1,073')
        expect(L('#status')).to_contain_text('A6 → B0')
        expect(L('#table tbody tr')).to_have_count(16)
        layout()

    def snap(lang):
        page.evaluate('scrollTo(0,0)')
        page.mouse.move(0,0)
        page.screenshot(path=out/f'{lang}-{w}.png',full_page=True)

    page.goto(url,wait_until='networkidle')
    ready()
    snap('en')
    validate(board)
    L('#next').press('Enter')
    expect(L('#status')).to_contain_text('A6 → B14')
    expect(L('#choices button')).to_have_count(2)
    L('#x').press('Home')
    L('#y').press('End')
    validate(board,[4,94984,75013,6,14])
    L('#partner').select_option('0')
    L('[data-choice="14"]').press('Enter')
    expect(L('[data-choice="14"]')).to_be_focused()
    L('[data-choice="0"]').click()
    expect(L('#status')).to_contain_text('A6 → B0')
    L('#cell').select_option('1')
    expect(L('#status')).to_contain_text('A6 → B14')
    expect(L('#choices button')).to_have_count(2)
    L('[data-row="9"]').press('Space')
    expect(L('#point')).to_be_focused()
    expect(L('#status')).to_contain_text('A9 → —')
    L('#tol').fill('5001')
    click('run')
    expect(L('#issue')).to_contain_text('5000')
    click('reset')
    ready()
    click('lang')
    expect(L('html')).to_have_attribute('lang','zh-Hans')
    expect(L('h1')).to_have_text('贴片坐标对齐')
    layout()
    snap('zh')
    click('help')
    expect(L('#guide')).to_be_visible()
    page.keyboard.press('Escape')
    click('lang')
    L('#sample').select_option('grid')
    expect(L('#stats b').nth(2)).to_have_text('8')
    validate(json.loads(get('examples/grid.json')),small=True)
    L('[data-frame="7"]').press('Enter')
    expect(L('#frame')).to_contain_text('M270')
    L('#sample').select_option('kicad')
    expect(L('#stats b').nth(1)).to_have_text('14')
    expect(L('#xv')).to_have_text('95000 µm')
    click('edit')
    L('#input').fill('0')
    click('apply')
    expect(L('#invalid')).to_be_visible()
    L('#load').set_input_files(ROOT/'evidence/damaged.json')
    expect(L('#invalid')).to_contain_text('Invalid input')
    L('#a').set_input_files(ROOT/'examples/absolute.csv')
    L('#b').set_input_files(ROOT/'examples/mirrored.csv')
    click('convert')
    expect(L('#input')).not_to_have_value('')
    click('apply')
    validate(json.loads(get('examples/kicad.json')))
    click('edit')
    L('#load').set_input_files(ROOT/'examples/board.json')
    expect(L('#input')).not_to_have_value('')
    click('apply')
    ready()
    L('#tol').fill('0')
    L('#tol').press('Enter')
    expect(L('#stats b').last).to_have_text('±0 µm')
    for stress in json.loads(get('evidence/benchmark.json'))['stress']:
        click('edit')
        job=stress['job']
        L('#input').fill(json.dumps(job))
        click('apply')
        expect(L('#stats b').first).to_have_text('28 / 28')
        validate(job)
        click('lang')
        layout()
        click('lang')
    page.reload(wait_until='networkidle')
    ready()
    assert all(url+f in seen for f in WEB if f not in ('.nojekyll','LICENSE','index.html'))
    assert all(u.startswith(url) for u in seen),seen
    assert not errors,errors
    page.close()
    print('PASS',w,h,'EN ZH, keyboard, regions, alternatives, real CSV, invalid inputs, downloads, stress, reload, console',flush=True)

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('output',type=Path)
    ap.add_argument('--live',action='store_true')
    args=ap.parse_args()
    args.output.mkdir(parents=True,exist_ok=False)
    with tempfile.TemporaryDirectory() as temp, sync_playwright() as pw:
        if args.live:
            url='https://loaff123.github.io/padparallax/'
        else:
            stage=Path(temp)/'padparallax'
            stage.mkdir()
            for f in WEB:
                (stage/f).parent.mkdir(exist_ok=True,parents=True)
                shutil.copyfile(ROOT/f,stage/f)
            srv=ThreadingHTTPServer(('127.0.0.1',0),lambda *a:Quiet(*a,directory=temp))
            Thread(target=srv.serve_forever,daemon=True).start()
            url=f'http://127.0.0.1:{srv.server_port}/padparallax/'
        for f in WEB:
            if f!='.nojekyll':
                with urlopen(url+('' if f=='index.html' else f),timeout=25) as r:
                    assert r.read()==get(f),f
        browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
        if not args.live:
            p=browser.new_page()
            p.route('**/examples/board.json',lambda route:route.fulfill(status=200,body='broken'))
            p.goto(url)
            expect(p.locator("#error")).to_contain_text("Examples unavailable")
            expect(p.locator('#edit')).to_be_disabled()

            p.unroute('**/examples/board.json')
            p.reload()
            expect(p.locator('#stats')).to_contain_text('13 / 14')
            p.close()
        print(url,browser.version,flush=True)
        for w,h in [(1366,900),(390,844),(320,720),(768,1024)]:
            check(browser,url,w,h,args.output)
        browser.close()
        if not args.live:
            srv.shutdown()
            srv.server_close()


if __name__=='__main__':
    main()
