import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import * as cheerio from 'cheerio';
import { buildLocalizedPageInventory, isTranslatedInto, localizedPath, rewriteAvailablePageLinks, rewriteLocalizedLinks } from '../lib/localized-paths.mjs';
import { localizedAssetPrefix } from '../lib/localized-asset-paths.mjs';

test('calculates the shared-asset prefix from the translated page depth', () => {
    assert.equal(localizedAssetPrefix('de/index.html'), '../');
    assert.equal(localizedAssetPrefix('de/mcp/index.html'), '../../');
    assert.equal(localizedAssetPrefix('lang/fr/blog/post.html'), '../../../');
    assert.equal(localizedAssetPrefix('index.html'), '');
});

test('rewrites links to pages present in the locale inventory', () => {
    const docs = fs.mkdtempSync(path.join(os.tmpdir(), 'localized-pages-'));
    const write = (file, englishUrl) => {
        const absolute = path.join(docs, file);
        fs.mkdirSync(path.dirname(absolute), { recursive: true });
        fs.writeFileSync(absolute, `<link rel="alternate" hreflang="en" href="https://kaivou.byphil.eu${englishUrl}">`);
    };

    try {
        write('de/blog/index.html', '/blog/');
        write('de/bildung/index.html', '/education/');
        write('de/blog/ki-apps-mcp.html', '/blog/ai-apps-mcp.html');
        const inventory = buildLocalizedPageInventory({
            locales: { de: { dir: 'de' } },
            content: ['blog/ai-apps-mcp.html'],
        }, docs);
        const $ = cheerio.load(
            '<a href="../../education/">Bildung</a>' +
            '<a href="../../bildung/">Bildung with an escaped locale path</a>' +
            '<a href="../../blog/ai-apps-mcp.html?ref=blog#setup">MCP</a>' +
            '<a href="../../blog/not-translated.html">Untranslated</a>' +
            '<a href="../blog/">Blog</a>'
        );

        rewriteAvailablePageLinks($, 'de/blog/index.html', 'de', inventory, 'de');

        assert.equal($('a').eq(0).attr('href'), '../bildung/');
        assert.equal($('a').eq(1).attr('href'), '../bildung/');
        assert.equal($('a').eq(2).attr('href'), 'ki-apps-mcp.html?ref=blog#setup');
        assert.equal($('a').eq(3).attr('href'), '../../blog/not-translated.html');
        assert.equal($('a').eq(4).attr('href'), './');
        assert.equal(localizedPath('blog/ai-apps-mcp.html', 'de'), 'blog/ki-apps-mcp.html');

        // the translate step runs rewriteLocalizedLinks first ('education/' → 'bildung/'), and rewriteAvailablePageLinks afterwards must leave
        // that link alone: it once turned it into the English-root form ../bildung/ from /de/ (a missing page, the sitemap check failed)
        const own = cheerio.load('<a href="bildung/">Bildung</a>');
        rewriteAvailablePageLinks(own, 'de/index.html', 'de', inventory, 'de');
        assert.equal(own('a').attr('href'), 'bildung/', 'a link to the locale\'s own page stays as it is');

        // links written for the English page to a page this locale does not have go to the English page at the root
        const missing = cheerio.load('<a href="bookmarklet.html#try">Try</a><a href="pocket-alternative/">Pocket</a><a href="../bookmarklet.html">Already right</a>');
        rewriteAvailablePageLinks(missing, 'de/index.html', 'de', inventory, 'de');
        assert.deepEqual(missing('a').map((_, a) => missing(a).attr('href')).get(), ['../bookmarklet.html#try', '../pocket-alternative/', '../bookmarklet.html']);
        const deep = cheerio.load('<a href="../bookmarklet.html">Try</a>');
        rewriteAvailablePageLinks(deep, 'de/blog/ki-apps-mcp.html', 'de', inventory, 'de');
        assert.equal(deep('a').attr('href'), '../../bookmarklet.html', 'from a page one folder down');

        const demo = cheerio.load('<a href="../demo/index.html">Demo</a>');
        rewriteAvailablePageLinks(demo, 'de/pdf-summarizer/index.html', 'de', inventory, 'de');
        assert.equal(demo('a').attr('href'), '../../demo/index.html');

        const source = cheerio.load(
            '<a href="../education/">Bildung</a>' +
            '<a href="ai-apps-mcp.html">MCP</a>' +
            '<a href="not-translated.html">Untranslated</a>'
        );
        rewriteLocalizedLinks(source, 'blog/index.html', 'de', inventory);
        assert.equal(source('a').eq(0).attr('href'), '../bildung/');
        assert.equal(source('a').eq(1).attr('href'), 'ki-apps-mcp.html');
        assert.equal(source('a').eq(2).attr('href'), 'not-translated.html');
    } finally {
        fs.rmSync(docs, { recursive: true, force: true });
    }
});

test('a page limited by onlyLocales redirects to English elsewhere and is linked there directly', () => {
    const docs = path.resolve(import.meta.dirname, '..', '..', 'docs');
    const config = JSON.parse(fs.readFileSync(path.join(docs, 'i18n', 'locales.json'), 'utf8'));
    for (const [page, only] of Object.entries(config.onlyLocales)) {
        for (const code of only) assert.ok(config.locales[code], `${code} is a configured locale`);
        for (const [code, { dir }] of Object.entries(config.locales)) {
            const redirects = (rel) => fs.readFileSync(path.join(docs, dir, rel), 'utf8').includes(`<meta name="aish:redirect" content="https://kaivou.byphil.eu/${page}">`);
            assert.equal(redirects(localizedPath(page, code)), !isTranslatedInto(config, page, code), `${dir}/${localizedPath(page, code)}`);
            if (isTranslatedInto(config, page, code)) continue;
            assert.ok(redirects(page), `${dir}/${page}`);
            const home = cheerio.load(fs.readFileSync(path.join(docs, dir, 'index.html'), 'utf8'));
            const links = home('a[href]').map((_, a) => home(a).attr('href')).get();
            assert.ok(links.includes(`../${page}`), `${dir}/index.html links to the English ${page}`);
            assert.ok(!links.includes(page) && !links.includes(localizedPath(page, code)), `${dir}/index.html has no link to the redirect`);
        }
    }
});
