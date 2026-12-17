interface Selection {
    start: number;
    end: number;
}

export const markdownFormats = ['Bold', 'Italic', 'Highlight', 'Heading', 'Quote', 'List', 'Link', 'Divider'] as const;
type MarkdownFormat = typeof markdownFormats[number];

/** Translate browser textarea offsets back to the original source line endings. */
export function proseSelection(source: string, start: number, end: number): Selection {
    const originalOffset = (offset: number) => {
        let index = 0;
        for (let count = 0; count < offset && index < source.length; count++, index++) {
            if (source[index] === '\r' && source[index + 1] === '\n') index++;
        }
        return index;
    };
    return { start: originalOffset(start), end: originalOffset(end) };
}

/** Return a single Markdown replacement for the selected range. */
export function formatProse(source: string, selection: Selection, format: MarkdownFormat) {
    const { start, end } = selection;
    const excerpt = source.slice(start, end);
    const newline = source.includes('\r\n') ? '\r\n' : '\n';
    const wrap = (open: string, close: string, placeholder: string) => open + (excerpt || placeholder) + close;
    if (format === 'Bold') return wrap('**', '**', 'Bold text');
    if (format === 'Italic') return wrap('*', '*', 'Italic text');
    if (format === 'Highlight') return wrap('[', ']', 'Highlighted text');
    if (format === 'Link') return wrap('[', '](https://example.com)', 'Link text');

    const before = source.slice(0, start);
    const after = source.slice(end);
    const blockBreak = (text: string, side: 'start' | 'end') => {
        if (!text || (side === 'start' ? /(?:\r?\n){2}$/.test(text) : /^(?:\r?\n){2}/.test(text))) return '';
        return (side === 'start' ? /[\r\n]$/.test(text) : /^[\r\n]/.test(text)) ? newline : newline.repeat(2);
    };
    const markers = { Heading: '## ', Quote: '> ', List: '- ', Divider: '---' };
    const body = format === 'Divider' ? markers.Divider + (excerpt ? newline.repeat(2) + excerpt : '')
        : (excerpt || (format === 'List' ? 'List item' : format)).split(/\r?\n/).map(line => markers[format] + line).join(newline);
    return blockBreak(before, 'start') + body + blockBreak(after, 'end');
}
