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

/** Validate and prepare every image before any world or asset write. */
const vectorProfile = { USE_PROFILES: { svg: true, svgFilters: true } };
const forbiddenElements = ['a', 'image', 'use', 'foreignObject', 'script', 'iframe', 'object', 'embed', 'link'];
const hashSvg = (svg: string) => createHash('sha256').update(svg).digest('hex');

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
        if (!asset && !image.url.startsWith('https://')) {
            throw new Error('Portable package is missing local artwork.');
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
