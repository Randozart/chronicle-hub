import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { portableAssetPrefix, preparePortableArt } from '../src/engine/portableWorld';

const first = '/uploads/misc/banner.svg';
const second = '/uploads/misc/icon.svg';
const definitions = { banner: { url: first }, icon: { url: second } };
const svg = (width: number) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} 40" width="${width}" height="40"><rect width="${width}" height="40" fill="#ff9900"/></svg>`;

test('portable SVG retains geometry and discards active content', () => {
    const art = preparePortableArt({
        version: 1,
        svg: { [first]: svg(120).replace('</svg>', '<script>bad()</script><use href="#local"/><rect onload="bad()"/></svg>') },
    }, { banner: definitions.banner });
    assert.match(art.assets[0].svg, /viewBox="0 0 120 40"/);
    assert.match(art.assets[0].svg, /width="120" height="40" fill="#ff9900"/);
    assert.doesNotMatch(art.assets[0].svg, /<script|<use|\shref=|\sonload=/);
});

test('artwork repair uses the image ID when legacy SVGs share a hash', () => {
    const legacy = '<svg xmlns="http://www.w3.org/2000/svg"><rect fill="#ff9900"></rect></svg>';
    const previous = portableAssetPrefix + createHash('sha256').update(legacy).digest('hex');
    const art = preparePortableArt({ version: 1, svg: { [first]: svg(120), [second]: svg(40) } }, definitions, true);
    assert.notEqual(art.images.banner.url, art.images.icon.url);
    assert.equal(art.repairImageUrl('banner', previous), art.images.banner.url);
    assert.equal(art.repairImageUrl('icon', previous), art.images.icon.url);
    assert.equal(art.repairCoverUrl(first, previous), art.images.banner.url);
    assert.equal(art.repairImageUrl('banner', '/uploads/misc/custom.svg'), '/uploads/misc/custom.svg');
    assert.equal(art.repairImageUrl('banner', art.images.banner.url), art.images.banner.url);
});
