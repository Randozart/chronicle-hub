import { createHash } from 'node:crypto';
import DOMPurify from 'isomorphic-dompurify';
import { z } from 'zod';

export const portableAssetPrefix = '/api/world-art/';
export const portableAssetLimit = 5 * 1024 * 1024;

export interface WorldArt {
    _id: string;
    svg: string;
}

export const portableArtSchema = z.object({
    version: z.literal(1),
    svg: z.record(z.string().min(1), z.string().min(1)).refine(
        assets => Object.keys(assets).length <= 1000 &&
            Object.values(assets).reduce((total, svg) => total + Buffer.byteLength(svg), 0) <= portableAssetLimit,
        'Portable artwork exceeds 1000 images or 5 MiB',
    ),
});

type PortableArt = z.infer<typeof portableArtSchema>;

const imageSchema = z.record(z.string(), z.object({ url: z.string() }).passthrough());

/** Recognize hosted images and bounded, well-formed inline WebP backups. */
export function isPortableImageReference(url: string): boolean {
    if (url.startsWith('https://')) return true;

    const prefix = 'data:image/webp;base64,';
    if (!url.startsWith(prefix)) return false;
    const encoded = url.slice(prefix.length);
    if (encoded.length > Math.ceil(portableAssetLimit / 3) * 4) return false;

    const image = Buffer.from(encoded, 'base64');
    if (image.length < 20 || image.length > portableAssetLimit || image.toString('base64') !== encoded) {
        return false;
    }

    return image.toString('latin1', 0, 4) === 'RIFF' &&
        image.readUInt32LE(4) === image.length - 8 &&
        image.toString('latin1', 8, 12) === 'WEBP' &&
        ['VP8 ', 'VP8L', 'VP8X'].includes(image.toString('latin1', 12, 16)) &&
        image.readUInt32LE(16) <= image.length - 20;
}

const vectorProfile = { USE_PROFILES: { svg: true, svgFilters: true } };
const forbiddenElements = ['a', 'image', 'use', 'foreignObject', 'script', 'iframe', 'object', 'embed', 'link'];
const hashSvg = (svg: string) => createHash('sha256').update(svg).digest('hex');

/** Validate and prepare every image before any world or asset write. */
export function preparePortableArt(art: PortableArt, imageDefinitions: unknown, repair = false) {
    const definitions = imageSchema.parse(imageDefinitions ?? {});
    const referencedUrls = new Set(Object.values(definitions).map(image => image.url));
    const assetsByUrl = new Map<string, WorldArt>();
    const legacyUrls = new Map<string, string>();
    for (const [url, source] of Object.entries(art.svg)) {
        if (!referencedUrls.has(url) || !/^\s*<svg[\s>]/i.test(source)) {
            throw new Error('Portable artwork must be a referenced SVG image.');
        }
        const svg = DOMPurify.sanitize(source, {
            ...vectorProfile,
            FORBID_TAGS: forbiddenElements,
            FORBID_ATTR: ['href', 'xlink:href', 'src'],
        });
        if (!/^\s*<svg[\s>]/i.test(svg)) throw new Error('Invalid SVG in portable artwork.');
        assetsByUrl.set(url, { _id: hashSvg(svg), svg });
        if (repair) {
            const legacySvg = DOMPurify.sanitize(source, {
                ...vectorProfile,
                FORBID_TAGS: forbiddenElements,
                ALLOWED_URI_REGEXP: /^#[\w.-]+$/,
            });
            legacyUrls.set(url, portableAssetPrefix + hashSvg(legacySvg));
        }
    }
    const images = Object.fromEntries(Object.entries(definitions).map(([id, image]) => {
        const asset = assetsByUrl.get(image.url);
        if (!asset && !isPortableImageReference(image.url)) {
            throw new Error('Portable package contains unsupported or missing artwork.');
        }
        return [id, asset ? { ...image, url: portableAssetPrefix + asset._id } : image];
    }));
    return {
        images,
        assets: [...new Map([...assetsByUrl.values()].map(asset => [asset._id, asset])).values()],
        repairImageUrl: (id: string, current: string) => {
            const source = definitions[id]?.url;
            const asset = source && assetsByUrl.get(source);
            return asset && (current === source || current === legacyUrls.get(source))
                ? portableAssetPrefix + asset._id : current;
        },
        repairCoverUrl: (source: unknown, current: unknown) => {
            if (typeof source !== 'string') return current;
            const asset = assetsByUrl.get(source);
            return asset && (current === source || current === legacyUrls.get(source))
                ? portableAssetPrefix + asset._id : current;
        },
        replaceUrl: (url: unknown) => {
            const asset = typeof url === 'string' ? assetsByUrl.get(url) : undefined;
            return asset ? portableAssetPrefix + asset._id : url;
        },
    };
}
