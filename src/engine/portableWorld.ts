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
export function preparePortableArt(art: PortableArt, imageDefinitions: unknown) {
    const definitions = imageSchema.parse(imageDefinitions ?? {});
    const referencedUrls = new Set(Object.values(definitions).map(image => image.url));
    const assetsByUrl = new Map<string, WorldArt>();
    for (const [url, source] of Object.entries(art.svg)) {
        if (!referencedUrls.has(url) || !/^\s*<svg[\s>]/i.test(source)) {
            throw new Error('Portable artwork must be a referenced SVG image.');
        }
        const svg = DOMPurify.sanitize(source, {
            USE_PROFILES: { svg: true, svgFilters: true },
            FORBID_TAGS: ['a', 'image', 'use', 'foreignObject', 'script', 'iframe', 'object', 'embed', 'link'],
            ALLOWED_URI_REGEXP: /^#[\w.-]+$/,
        });
        if (!/^\s*<svg[\s>]/i.test(svg)) throw new Error('Invalid SVG in portable artwork.');
        const _id = createHash('sha256').update(svg).digest('hex');
        assetsByUrl.set(url, { _id, svg });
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
        replaceUrl: (url: unknown) => {
            const asset = typeof url === 'string' ? assetsByUrl.get(url) : undefined;
            return asset ? portableAssetPrefix + asset._id : url;
        },
    };
}
