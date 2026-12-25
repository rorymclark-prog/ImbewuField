"""Chrome integration test. Run against a local ImbewuField server with Playwright.

    python tests/site-simulation-offline.py http://127.0.0.1:4391
"""
import sys
from playwright.sync_api import expect, sync_playwright  # ty: ignore[unresolved-import]

base = sys.argv[1].rstrip('/')
path = '/samples/farm/simulate'

with sync_playwright() as playwright, playwright.chromium.launch(
    channel='chrome', args=['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist']
) as browser:
    context = browser.new_context(viewport={'width': 390, 'height': 850}, has_touch=True, reduced_motion='reduce')
    # Returning English-speaking guest; do not grant consent or exercise onboarding here.
    context.add_init_script("""
        localStorage.setItem('permamap_lang', 'en');
        localStorage.setItem('permamap_onboarded', '1');
        localStorage.setItem('permamap_onboarded::imbewu-owner::guest', '1');
        localStorage.setItem('imbewu_popia', JSON.stringify({consent:false,shareNgo:false}));
    """)
    failures = []
    context.on('requestfailed', lambda r: failures.append((r.failure, r.url)) if '/_next/static/' in r.url else None)
    page = context.new_page()
    page.goto(base + path, wait_until='domcontentloaded')
    expect(page.locator('canvas').first).to_be_visible(timeout=30_000)
    page.wait_for_function('Boolean(navigator.serviceWorker.controller)', timeout=90_000)
    # The installer opens its shell before it checks startup assets. A failed
    # install may leave an empty newer shell while the working worker stays active.
    page.evaluate("caches.open('imbewufield-shell-test-failed-install').then(() => null)")
    page.get_by_role('button', name='Save simulation for offline use', exact=True).click(timeout=4_000)
    expect(page.get_by_text('Simulation saved for this app version.', exact=True)).to_be_visible(timeout=15_000)
    page.close()

    page = context.new_page()
    cdp = context.new_cdp_session(page)
    cdp.send('Network.enable')
    sources = []
    cdp.on('Network.responseReceived', lambda e: sources.append(e['response'].get('serviceWorkerResponseSource'))
           if e.get('type') == 'Document' and e['response']['url'] == base + path else None)
    cdp.send('Network.setCacheDisabled', {'cacheDisabled': True})
    context.set_offline(True)
    cdp.send('Network.emulateNetworkConditions', {
        'offline': True, 'latency': 0, 'downloadThroughput': 0, 'uploadThroughput': 0,
    })
    response = page.goto(base + path, wait_until='domcontentloaded')
    assert response and response.from_service_worker, 'Route must come from the service worker, not the HTTP cache'
    assert 'cache-storage' in sources, f'Expected Cache Storage for saved document, got {sources}'
    assert page.evaluate('navigator.onLine') is False
    assert page.evaluate("fetch('/api/build-info?offline-check', {cache:'no-store'}).then(() => false,() => true)"), 'Live API unexpectedly reachable'
    try:
        expect(page.get_by_role('heading', name='Simulate the design', level=1)).to_have_count(1)
        expect(page.locator('canvas').first).to_be_visible(timeout=18_000)
        expect(page.get_by_text('Simulation saved for this app version.', exact=True)).to_be_visible()
        page.get_by_role('button', name='Rain', exact=True).click()
        expect(page.get_by_role('button', name='Rain', exact=True)).to_have_attribute('aria-pressed', 'true')
        page.get_by_role('button', name='Read the words first', exact=True).click()
        expect(page.get_by_role('dialog').locator('article')).to_have_count(9)
        page.keyboard.press('Escape')
        with page.expect_download(timeout=55_000) as pending:
            page.get_by_role('button', name='Download A3 review PDF', exact=True).click()
        report = pending.value
        assert report.failure() is None, report.failure()
        body = report.path().read_bytes()
        assert report.suggested_filename == 'Ubhejane-Creche-A3-review.pdf', report.suggested_filename
        assert body.startswith(b'%PDF-') and len(body) > 100_000, (report.suggested_filename, len(body))
        print(f'Offline PDF: {report.suggested_filename} ({len(body):,} bytes)', flush=True)
    finally:
        if sys.exc_info()[0] and failures:
            print('Asset request failures:', failures[:12], flush=True)
    print('PASS: provisioned online; reopened with network and HTTP cache off; exercised 3D rain, all nine tour stops, and A3 export.', flush=True)
