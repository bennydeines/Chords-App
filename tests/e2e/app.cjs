// Durchläuft den ganzen Arbeitsablauf im Browser. Start: npm run e2e
// Die Gruppen sind unabhängig (eigener Speicher) und laufen gleichzeitig.
// Einzeln: npm run e2e -- liste    Mit Bildern: SHOTS=ordner npm run e2e
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { readFileSync, mkdirSync } = require('node:fs');
const { spawn } = require('node:child_process');
const path = require('node:path');

const PORT = 8123, URL_ = `http://localhost:${PORT}/`;
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const fixture = f => readFileSync(path.join(__dirname, '../fixtures', f), 'utf8');

const seed = async ({ page, go }) => {
  await go('/new');
  await page.fill('#drop', fixture('ug.txt'));
  await page.click('text=Speichern');
  await page.waitForSelector('.stage .sec');
};

/** Läuft im Browser: sucht zu schwachen Kontrast, Tasten ohne Namen und zu kleine Tasten. */
function audit() {
  const out = [], cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgb = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const lum = c => { const [r, g, b] = c.map(v => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const visible = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.top < innerHeight && r.left < innerWidth && r.bottom > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.closest('.sr, .veil'); };
  const name = e => `${e.tagName.toLowerCase()}.${String(e.className.baseVal ?? e.className).trim().replace(/\s+/g, '.')}`;
  for (const e of document.querySelectorAll('#app *')) {
    if (!visible(e)) continue;
    if ([...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()) && !e.disabled) {
      let p = e, bg = null;
      while (p && !(bg && bg[3] > 0.99)) { const b = rgb(getComputedStyle(p).backgroundColor); if (b[3] > 0.99) bg = b; p = p.parentElement; }
      const cs = getComputedStyle(e), a = lum(rgb(cs.color).slice(0, 3)), b = lum((bg || [255, 255, 255]).slice(0, 3));
      const k = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), px = parseFloat(cs.fontSize), big = px >= 24 || (px >= 18.6 && +cs.fontWeight >= 700);
      if (k < (big ? 3 : 4.5)) out.push(`Kontrast ${k.toFixed(1)} ${name(e)} "${e.textContent.trim().slice(0, 20)}"`);
    }
    if (e.matches('button, a, select, input:not([type=file])')) {
      const label = e.getAttribute('aria-label') || e.textContent.trim() || e.labels?.[0]?.textContent;
      if (!label) out.push(`ohne Namen ${name(e)}`);
      const r = e.getBoundingClientRect();
      // Akkorde im Text, Zeilentypen und Textlinks folgen der Zeilenhöhe
      if (!e.closest('.prev, .gut, .stage, label') && !e.matches('.link') && (r.width < 40 || r.height < 36)) out.push(`klein ${Math.round(r.width)}x${Math.round(r.height)} ${name(e)} ${label || ''}`);
    }
  }
  return out;
}

const GROUPS = {
  lied: async ({ page, ctx, browser, step, shot, esc, go, chords }) => {

    await step('Einfügen über die Zwischenablage erkennt Titel, Kapo, Tonart', async () => {
      await page.evaluate(t => navigator.clipboard.writeText(t), fixture('ug.txt'));
      await page.click('text=Lied einfügen');
      assert.ok(!(await page.isVisible('text=Speichern')));
      await page.click('text=Aus Zwischenablage einfügen');
      await page.waitForSelector('.prev .sec');
      assert.equal(await page.inputValue('#m-title'), 'Amazing Grace');
      assert.equal(await page.inputValue('#m-artist'), 'John Newton');
      assert.equal(await page.inputValue('#m-capo'), '2');
      assert.equal(await page.inputValue('#m-key'), '7,0');
      await shot('editor');
    });

    await step('Akkord in der Vorschau ändern und verschieben', async () => {
      await page.click('.prev .t-verse .c >> nth=0');
      await page.fill('#ch-in', 'Em7');
      await page.keyboard.press('Tab');
      await shot('akkord');
      await page.click('[aria-label="Ein Zeichen nach links"]');
      await page.click('text=Fertig');
      const code = await page.inputValue('.code');
      assert.match(code, /\n Em7 +G7 +C +G\nAmazing grace/);
    });

    await step('Akkord auf ein Wort tippen', async () => {
      await page.click('.prev .t-bridge .ln.pair .t >> nth=1');
      await page.fill('#ch-in', 'D/F#');
      await page.keyboard.press('Enter');
      assert.match(await page.inputValue('.code'), /\[N\.C\.\]A \[D\/F#\]quiet/);
      await page.click('[aria-label="Rückgängig"]');
      assert.doesNotMatch(await page.inputValue('.code'), /D\/F#\]quiet/);
    });

    await step('Zeilentyp von Hand ändern', async () => {
      const i = (await page.inputValue('.code')).split('\n').findIndex(l => l.includes('quiet line without any chords'));
      await page.click(`.gut button >> nth=${i}`);
      assert.ok(i > 0);
      await shot('zeilentyp');
      await page.click('.types .g-note');
      assert.equal(await page.locator('.prev .nt').count(), 1);
      await page.click('[aria-label="Rückgängig"]');
      assert.equal(await page.locator('.prev .nt').count(), 0);
    });

    await step('Speichern und auf der Bühne zeigen', async () => {
      await page.click('text=Speichern');
      await page.waitForSelector('.stage .sec');
      assert.equal(await page.textContent('.keybtn b'), 'A');
      assert.equal(await page.textContent('.keybtn small'), 'Kapo 2');
    });

    await step('Transponieren: klingende Tonart D, ohne Kapo', async () => {
      await page.click('.keybtn');
      await page.click('.keys button:has-text("D") >> nth=0');
      await page.click('[aria-label="Kapo verringern"]');
      await page.click('[aria-label="Kapo verringern"]');
      await shot('tonart');
      await esc();
      const c = await chords();
      assert.equal(c[0], c[2]);
      assert.equal(await page.textContent('.keybtn b'), await page.textContent('.stage .c >> nth=0'));
    });

    await step('Ablauf ändern: Refrain doppelt, per Taste verschieben', async () => {
      const n = await page.locator('.stage .sec').count();
      await page.click('text=Ablauf ändern');
      await page.click('.pop [aria-label="Verdoppeln"] >> nth=0');
      await page.locator('.pop .grip').nth(0).focus();
      await page.keyboard.press('ArrowDown');
      await shot('ablauf');
      await esc();
      assert.equal(await page.locator('.stage .sec').count(), n + 1);
    });

    await step('Notizen und Hinweis pro Teil', async () => {
      await page.click('[aria-label="Notizen"]');
      await page.fill('#note-song', 'Leise anfangen');
      await page.fill('#cue1', 'nur Gesang');
      await page.keyboard.press('Tab');
      await esc();
      assert.equal(await page.textContent('.memo'), 'Leise anfangen');
      assert.ok(await page.locator('.hd mark:has-text("nur Gesang")').count());
      await shot('buehne');
    });

    await step('Griffbild öffnet sich', async () => {
      await page.click('.stage .c >> nth=0');
      assert.ok(await page.locator('.voic .dia').count() >= 2);
      await shot('griff');
      await esc();
    });

    await step('Bearbeiten behält den geänderten Ablauf', async () => {
      await go('/');
      const id = await page.evaluate(() => new Promise(r => { const o = indexedDB.open('chords'); o.onsuccess = () => { const q = o.result.transaction('songs').objectStore('songs').getAll(); q.onsuccess = () => r(q.result.find(s => s.order).id); }; }));
      await go('/song/' + id);
      const n = await page.locator('.stage .sec').count();
      await page.click('[aria-label="Bearbeiten"]');
      await page.waitForSelector('.code');
      await page.click('.prev .hd >> nth=1');
      await page.click('.pop >> text=Strophe 1');
      await page.click('text=Speichern');
      await page.waitForSelector('.stage .sec');
      assert.equal(await page.locator('.stage .sec').count(), n);
      assert.ok(await page.locator('.stage .hd:has-text("Strophe 1")').count());
    });

    await step('Akkorde auf eine Strophe ohne Akkorde übertragen', async () => {
      await go('/new');
      await page.fill('#drop', '[Strophe 1]\nG        C\nErste Zeile hier\nD        G\nZweite Zeile dort\n\n[Strophe 2]\nDritte Zeile hier\nVierte Zeile dort');
      await page.click('.sum >> text=übernehmen');
      assert.deepEqual(await page.$$eval('.prev .c', e => e.map(x => x.textContent.trim())), ['G', 'C', 'D', 'G', 'G', 'C', 'D', 'G']);
    });

    await step('Formatierte Zwischenablage behält Abstände', async () => {
      const t = await page.evaluate(async () => (await import('./js/ui/editor.js')).htmlToText('<div>[Verse]</div><pre><span>G</span>       <span>C</span><br>Amazing grace\nD</pre><p style="white-space: pre-wrap">Em   D</p>'));
      assert.equal(t, '[Verse]\nG       C\nAmazing grace\nD\nEm   D\n\n');
    });

    await step('Druckansicht', async () => {
      await page.evaluate(() => { window.print = () => { window.printed = document.querySelectorAll('#print .psheet .sec').length; }; });
      await go(await page.evaluate(() => new Promise(r => { const o = indexedDB.open('chords'); o.onsuccess = () => { const q = o.result.transaction('songs').objectStore('songs').getAll(); q.onsuccess = () => r('/song/' + q.result.find(s => s.order).id); }; })));
      await page.click('.pbar [aria-label="Mehr"]');
      await page.click('.pop >> text=/Drucken/');
      await page.waitForFunction(() => window.printed > 0);
      if (SHOTS) { await page.emulateMedia({ media: 'print' }); await shot('druck'); await page.emulateMedia({ media: 'screen' }); }
    });
  },
  liste: async ({ page, ctx, browser, step, shot, esc, go, chords }) => {

    await step('Tab tiefer und höher', async () => {
      await go('/');
      await page.click('text=Blues-Lick');
      await page.waitForSelector('.tl');
      const before = await page.textContent('.tab');
      await page.click('.keybtn');
      await page.click('.keys button >> nth=2');
      await shot('tab-tonart');
      await esc();
      const after = await page.textContent('.tab');
      assert.notEqual(before, after);
      assert.match(after, /b\d/);
      await shot('tab');
      await page.click('.keybtn');
      await page.click('text=Zurück zum Original');
      await esc();
      assert.equal(await page.textContent('.tab'), before);
    });

    await step('Ordner und Unterordner anlegen, Lied verschieben', async () => {
      await go('/');
      await page.click('[aria-label="Neuer Ordner"]');
      await page.fill('#ask-text', 'Sonntag');
      await page.keyboard.press('Enter');
      await page.click('[aria-label="Ordner Sonntag verwalten"]');
      await page.click('text=Unterordner anlegen');
      await page.fill('#ask-text', 'Advent');
      await page.keyboard.press('Enter');
      await page.waitForSelector('.nav:has-text("Advent")');
      await page.click('[aria-label="Mehr zu Zupfmuster in C"]');
      await page.click('text=In Ordner verschieben');
      await page.click('.pop button:has-text("Advent")');
      await page.waitForTimeout(100);
      await page.click('.nav:has-text("Sonntag") > button:not(.tw):not(.ib)');
      assert.equal(await page.locator('.rows .row').count(), 1);
    });

    await step('Setlist anlegen, füllen, sortieren, eigene Tonart', async () => {
      await go('/sets');
      await page.click('.mhead >> text=Neue Setlist');
      await page.fill('#ask-text', 'Heiligabend');
      await page.keyboard.press('Enter');
      await page.click('text=Lieder hinzufügen');
      for (const i of [0, 1, 2]) await page.click(`.pick .go >> nth=${i}`);
      await page.click('.pop footer .main');
      await page.click('text=Ansage oder Pause');
      await page.fill('#ask-text', 'Begrüßung');
      await page.keyboard.press('Enter');
      await page.waitForSelector('.row.talk');
      const g = await page.locator('.row.talk .grip').boundingBox(), first = await page.locator('.rows .row').first().boundingBox();
      await page.mouse.move(g.x + 15, g.y + 20);
      await page.mouse.down();
      await page.mouse.move(g.x + 15, first.y + 30, { steps: 8 });
      await page.mouse.move(g.x + 15, first.y + 8, { steps: 4 });
      await page.mouse.up();
      await page.waitForTimeout(100);
      assert.ok((await page.locator('.rows .row').first().getAttribute('class')).includes('talk'));
      await page.click('.kb >> nth=0');
      await page.click('.keys button >> nth=7');
      await esc();
      await shot('setlist');
    });

    await step('Set spielen, mit Pedal zum nächsten Lied', async () => {
      await page.click('.mhead >> text=Spielen');
      await page.waitForSelector('.talk');
      await page.keyboard.press('PageDown');
      await page.waitForSelector('.stage .sec');
      await shot('set-spielen');
      assert.match(await page.textContent('.pos'), /2 von 4/);
      await page.keyboard.press('ArrowLeft');
      await page.waitForSelector('.flow.talk');
    });

    await step('Dateien importieren, löschen, rückgängig', async () => {
      await go('/');
      await page.setInputFiles('input[type=file][multiple]', ['chordpro.cho', 'german.txt', 'tab.txt', 'hymn.txt'].map(f => path.join(__dirname, '../fixtures', f)));
      await page.waitForFunction(() => document.querySelectorAll('.rows .row').length === 7);
      await page.fill('#search', 'fruh am tag');
      await page.waitForTimeout(50);
      assert.equal(await page.locator('.rows .row').count(), 1);
      await page.click('[aria-label="Mehr zu Mein Lied"]');
      await page.click('.pop >> text=Löschen');
      await page.waitForTimeout(100);
      await page.click('.toast button');
      await page.fill('#search', '');
      await page.waitForTimeout(100);
      assert.equal(await page.locator('.rows .row').count(), 7);
    });

    await step('Sicherung auf einem leeren Gerät einlesen', async () => {
      await go('/settings');
      const [dl] = await Promise.all([page.waitForEvent('download'), page.click('text=Jetzt sichern')]);
      const ctx2 = await browser.newContext({ viewport: { width: 1180, height: 820 } }), p2 = await ctx2.newPage();
      p2.setDefaultTimeout(8000);
      await p2.goto(URL_ + '#/settings');
      await p2.setInputFiles('input[type=file]', await dl.path());
      await p2.waitForFunction(() => /7 Lieder, 1 Setlist/.test(document.body.textContent));
      await p2.goto(URL_ + '#/sets');
      await p2.click('text=Heiligabend >> nth=-1');
      assert.equal(await p2.locator('.rows .row').count(), 4);
      await ctx2.close();
    });
  },
  ansicht: async ({ page, ctx, browser, step, shot, esc, go, chords }) => {
    await seed({ page, go });
    await step('Scrollen und Darstellung', async () => {
      await go('/');
      await page.click('text=Amazing Grace >> nth=0');
      await page.click('[aria-label="Darstellung"]');
      await page.click('text=Griffbilder zeigen');
      await page.click('text=Stufen statt Akkorde');
      await shot('darstellung');
      await esc();
      assert.ok(await page.locator('.diarow figure').count());
      assert.equal(await page.textContent('.stage .ln .c >> nth=0'), '1');
      await page.click('[aria-label="Darstellung"]');
      await page.click('text=Griffbilder zeigen');
      await page.click('text=Stufen statt Akkorde');
      await page.click('.pop >> text=Scrollen');
      await esc();
      await page.click('[aria-label="Automatisch scrollen"]');
      await page.click('.pop footer .main');
      await page.waitForTimeout(900);
      assert.ok(await page.evaluate(() => document.querySelector('.stage').scrollTop) > 3);
      await page.mouse.click(500, 400);
    });

    await step('Metronom und Stimmgerät', async () => {
      await go('/');
      await page.click('.tools [aria-label="Metronom"]');
      await page.click('.pop >> text=Start');
      await page.waitForTimeout(900);
      assert.ok(await page.locator('.lamps .on').count() <= 1);
      await page.click('.pop >> text=Stopp');
      await esc();
      await page.click('.tools [aria-label="Stimmgerät"]');
      await page.click('text=Mikrofon einschalten');
      await page.waitForTimeout(500);
      await shot('stimmgeraet');
      await esc();
    });

    await step('Dunkel, Einstellungen, Sicherung', async () => {
      await go('/settings');
      await page.click('text=Dunkel >> nth=0');
      await shot('einstellungen');
      const [dl] = await Promise.all([page.waitForEvent('download'), page.click('text=Jetzt sichern')]);
      const data = JSON.parse(readFileSync(await dl.path(), 'utf8'));
      assert.equal(data.app, 'chords');
      assert.equal(data.songs.length, 4);
      await go('/');
      await page.click('text=Amazing Grace >> nth=0');
      await page.waitForSelector('.stage .sec');
      await shot('dunkel');
    });

    await step('Läuft offline', async () => {
      await page.waitForFunction(() => navigator.serviceWorker.controller || navigator.serviceWorker.ready.then(() => true));
      await page.waitForTimeout(600);
      await ctx.setOffline(true);
      await page.goto(URL_ + '#/');
      await page.reload();
      await page.waitForSelector('.row');
      assert.equal(await page.locator('.rows .row').count(), 4);
      await page.click('text=Zupfmuster');
      await page.waitForSelector('.tl');
      await ctx.setOffline(false);
    });
  },
  pruefung: async ({ page, ctx, browser, step, shot, esc, go, chords }) => {
    await seed({ page, go });
    await step('Kontrast, Beschriftung und Größe der Tasten', async () => {
      const bad = [];
      for (const theme of ['light', 'dark']) for (const color of ['red', 'blue', 'green', 'amber', 'ink']) {
        await page.evaluate(([t, c]) => { document.documentElement.dataset.theme = t; document.documentElement.dataset.color = c; }, [theme, color]);
        for (const p of ['/', '/sets', '/settings', '/new', 'song', 'edit']) {
          if (color !== 'red' && !['/', 'song'].includes(p)) continue;
          await go(p.startsWith('/') ? p : '/');
          if (p === 'song' || p === 'edit') { await page.click('text=Amazing Grace >> nth=0'); await page.waitForSelector('.stage .sec'); }
          if (p === 'edit') { await page.click('[aria-label="Bearbeiten"]'); await page.waitForSelector('.prev .sec'); }
          await page.evaluate(([t, c]) => { document.documentElement.dataset.theme = t; document.documentElement.dataset.color = c; }, [theme, color]);
          bad.push(...(await page.evaluate(audit)).map(x => `${theme}/${color} ${p}: ${x}`));
        }
      }
      assert.deepEqual([...new Set(bad)], []);
    });
  },
  groessen: async ({ page, ctx, browser, step, shot, esc, go, chords }) => {
    await seed({ page, go });
    await step('Hochformat und kleiner Bildschirm ohne seitliches Überlaufen', async () => {
      for (const [w, h_] of [[820, 1180], [744, 1133], [390, 844], [1366, 1024]]) {
        await page.setViewportSize({ width: w, height: h_ });
        for (const p of ['/', '/sets', '/settings', '/new']) {
          await go(p);
          const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
          assert.ok(over <= 0, `${p} bei ${w}: ${over}px zu breit`);
          if (w !== 1366) await shot(`w${w}${p.replace('/', '-')}`);
        }
        await go('/');
        await page.click('text=Amazing Grace >> nth=0');
        await page.waitForSelector('.stage .sec');
        await shot(`w${w}-song`);
        await page.click('[aria-label="Bearbeiten"]');
        await page.waitForSelector('.prev .sec');
        await shot(`w${w}-edit`);
      }
    });
  },
};

(async () => {
  const server = spawn('node', [path.join(__dirname, '../../scripts/serve.mjs')], { env: { ...process.env, PORT } });
  await new Promise(r => server.stdout.once('data', r));
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const only = process.argv.slice(2).filter(a => GROUPS[a]);
  const names = only.length ? only : Object.keys(GROUPS);
  let failed = 0;
  await Promise.all(names.map(async name => {
    const log = [], errors = [], t0 = Date.now();
    let bad = 0;
    try {
      const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, deviceScaleFactor: SHOTS ? 2 : 1, permissions: ['clipboard-read', 'clipboard-write', 'microphone'], acceptDownloads: true });
      const page = await ctx.newPage();
      page.setDefaultTimeout(8000);
      page.on('pageerror', e => errors.push(e.message));
      page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
      const shot = async n => { if (SHOTS) { await page.waitForTimeout(250); await page.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
      const step = async (what, fn) => {
        try { await fn(); log.push('  ok   ' + what); } catch (e) {
          bad++;
          log.push(`  FAIL ${what}\n${e.message.split('\n').slice(0, 14).join('\n')}`);
          if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `fail-${name}-${bad}.png`) });
        }
      };
      const esc = async () => { while (await page.locator('dialog[open]').count()) await page.keyboard.press('Escape'); };
      const go = async p => { await page.evaluate(p => { history.pushState({}, '', '#' + p); dispatchEvent(new Event('route')); }, p); await page.waitForTimeout(80); };
      const chords = () => page.$$eval('.stage .c', els => els.map(e => e.textContent.trim()));
      await page.goto(URL_);
      await page.waitForSelector('.row');
      await GROUPS[name]({ page, ctx, browser, step, shot, esc, go, chords });
      if (errors.length) { bad++; log.push('  FAIL Fehler in der Konsole: ' + errors.join(' | ')); }
    } catch (e) { bad++; log.push('  FAIL ' + e.message); }
    failed += bad;
    console.log(`${name} (${((Date.now() - t0) / 1000).toFixed(0)} s)\n${log.join('\n')}`);
  }));
  await browser.close();
  server.kill();
  console.log(failed ? `${failed} fehlgeschlagen` : 'alles in Ordnung');
  process.exit(failed ? 1 : 0);
})();
