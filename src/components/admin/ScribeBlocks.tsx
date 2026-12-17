'use client';

import { useId, useMemo, useRef, useState } from 'react';
import FormattedText from '@/components/FormattedText';
import { formatProse, markdownFormats, proseSelection } from '@/engine/scribescript/editorProse';
import type { QualityDefinition } from '@/engine/models';
import { createPreviewEngine } from './scribePreviewState';
import ScribeRuleBlocks from './ScribeRuleBlocks';
import ScribePreviewInputs from './ScribePreviewInputs';
import { editableArms, lookupParts, projectTextBlocks, replaceBlockSpan, type TextBlock } from '@/engine/scribescript/editorBlocks';
import styles from './ScribeBlocks.module.css';

interface Props {
    value: string;
    onChange: (value: string) => void;
    qualityDefs: QualityDefinition[];
    insertedOffset: number | null;
    mode?: 'text' | 'condition' | 'effect';
    contextQualityId?: string;
}

const example = '{"target_suspect":"s8","s8":{"level":4,"index":8,"person_name":"Hao Yeung"}}';

function displayLabel(fragment: string, block: TextBlock) {
    if (block.kind === 'source') return 'Source fragment';
    if (block.kind === 'conditional') return 'Conditional text';
    const { quality, property, dynamic } = lookupParts(fragment);
    return property ? `Read ${property.slice(1)} from ${dynamic ? '$' : ''}${quality}` : `Read ${quality}`;
}

export default function ScribeBlocks({ mode = 'text', ...props }: Props) {
    return mode === 'text' ? <TextBlocks {...props} /> : <ScribeRuleBlocks {...props} mode={mode} />;
}

function TextBlocks({ value, onChange, qualityDefs, insertedOffset, contextQualityId }: Props) {
    const qualityOptionsId = useId();
    const proseEditor = useRef<HTMLTextAreaElement>(null);
    const blockList = useRef<HTMLDivElement>(null);
    const blocks = useMemo(() => projectTextBlocks(value), [value]);
    const [selected, setSelected] = useState<{ offset: number; insertion: number | null } | null>(null);
    const [inputs, setInputs] = useState('{}');
    const [scopes, setScopes] = useState('{}');
    const [preview, setPreview] = useState<{ source: string; input: string; scopes: string; output: string; trace: string[]; errors: string[] }>();
    const offset = selected?.insertion === insertedOffset ? selected.offset : insertedOffset;
    const block = blocks.find(part => part.start === offset);
    const fragment = block ? value.slice(block.start, block.end) : '';
    const lookup = block?.kind === 'lookup' ? lookupParts(fragment) : undefined;
    const arms = block?.kind === 'conditional' ? editableArms(fragment) : [];
    const nested = block?.kind === 'source' ? projectTextBlocks(fragment.slice(1, -1)).filter(part => part.kind === 'lookup') : [];

    const selectBlock = (offset: number) => setSelected({ offset, insertion: insertedOffset });
    const closeBlock = () => {
        selectBlock(-1);
        blockList.current?.querySelector<HTMLButtonElement>(`[data-block-offset="${block?.start}"]`)?.focus();
    };
    const toggleBlock = (part: TextBlock) => {
        if (part === block) {
            closeBlock();
            return;
        }
        selectBlock(part.start);
        if (part.kind === 'prose') requestAnimationFrame(() => proseEditor.current?.focus());
    };
    const closeButton = <button type="button" className={styles.chip} onClick={closeBlock}>Close block</button>;
    const add = (kind: 'paragraph' | 'lookup' | 'conditional' | 'script') => {
        const quality = qualityDefs.find(def => /^[A-Za-z0-9_]+$/.test(def.id))?.id ?? 'quality_id';
        const templates = {
            paragraph: 'New paragraph',
            lookup: `{$${quality}}`,
            conditional: `{ $${quality} >= 1 : Shown when true | Otherwise }`,
            script: '{ // ScribeScript }',
        };
        const editor = proseEditor.current;
        const cursor = block?.kind === 'prose' && editor && kind !== 'paragraph'
            ? block.start + proseSelection(fragment, editor.selectionEnd, editor.selectionEnd).end
            : block?.end ?? value.length;
        const isParagraph = kind === 'paragraph';
        const prefix = isParagraph && cursor > 0 && !/\n\n$/.test(value.slice(0, cursor)) ? '\n\n'
            : cursor === value.length && cursor && !/\s$/.test(value) ? ' ' : '';
        const suffix = isParagraph && cursor < value.length && !/^\n\n/.test(value.slice(cursor)) ? '\n\n' : '';
        onChange(replaceBlockSpan(value, { start: cursor, end: cursor }, prefix + templates[kind] + suffix));
        const start = isParagraph ? blocks.find(part => part.kind === 'prose' && part.end === cursor)?.start
            ?? (block?.kind === 'prose' ? block.start : cursor) : cursor + prefix.length;
        selectBlock(start);
        if (isParagraph) requestAnimationFrame(() => {
            const field = proseEditor.current;
            if (!field) return;
            const relative = value.slice(start, cursor).replace(/\r\n?/g, '\n').length + prefix.length;
            field.focus();
            field.setSelectionRange(relative, relative + templates.paragraph.length);
        });
    };

    const run = (source: string) => {
        const trace: string[] = [];
        const errors: string[] = [];
        let output = '';
        try {
            const engine = createPreviewEngine(inputs, qualityDefs, scopes);
            engine._logger = message => trace.push(message);
            const state = contextQualityId ? engine.getEffectiveQualitiesProxy()[contextQualityId] : undefined;
            output = engine.evaluateText(source, state && contextQualityId ? { qid: contextQualityId, state } : undefined);
            errors.push(...engine.errors);
        } catch (error) {
            errors.push(error instanceof Error ? error.message : String(error));
        }
        setPreview({ source: value, input: inputs, scopes, output, trace, errors });
    };

    return (
        <div className={styles.root}>
            <div className={styles.authorToolbar} role="group" aria-label="Add block">
                <button type="button" className={styles.chip} onClick={() => add('paragraph')}>+ Paragraph</button>
                <button type="button" className={styles.chip} onClick={() => add('lookup')}>+ Quality</button>
                <button type="button" className={styles.chip} onClick={() => add('conditional')}>+ Conditional</button>
                <button type="button" className={styles.chip} onClick={() => add('script')}>+ ScribeScript</button>
            </div>
            <div ref={blockList} className={styles.prose} aria-label="Storylet text blocks">
                {blocks.map(part => {
                    const text = value.slice(part.start, part.end);
                    return part.kind === 'prose' ? (
                        <button key={part.start} type="button" className={styles.proseBlock} aria-pressed={part === block} data-block-offset={part.start}
                            onClick={() => toggleBlock(part)}>{text.trim() ? text : 'Space'}</button>
                    ) : (
                        <button key={part.start} type="button" className={styles.chip} title={text}
                            aria-pressed={part === block} data-block-offset={part.start}
                            onClick={() => toggleBlock(part)}>
                            {displayLabel(text, part)}
                        </button>
                    );
                })}
                {blocks.length === 0 && <span>Add a paragraph or a ScribeScript block to start.</span>}
            </div>

            {block?.kind === 'prose' && <fieldset className={styles.panel}>
                <legend>Edit prose</legend>
                <div className={styles.blockActions}>{closeButton}</div>
                <div className={styles.authorToolbar} role="group" aria-label="Markdown formatting">
                    {markdownFormats.map(format => <button key={format} type="button" className={styles.chip} onClick={() => {
                        const field = proseEditor.current;
                        if (!field) return;
                        const selection = proseSelection(fragment, field.selectionStart, field.selectionEnd);
                        const next = formatProse(value, { start: block.start + selection.start, end: block.start + selection.end }, format);
                        onChange(replaceBlockSpan(value, { start: block.start + selection.start, end: block.start + selection.end }, next));
                        const cursor = field.selectionStart + next.replace(/\r\n?/g, '\n').length;
                        requestAnimationFrame(() => {
                            proseEditor.current?.focus();
                            proseEditor.current?.setSelectionRange(cursor, cursor);
                        });
                    }}>{format}</button>)}
                </div>
                <label className={styles.field}>Paragraph text
                    <textarea ref={proseEditor} value={fragment} rows={5}
                        onChange={event => {
                            const updated = event.target.value;
                            const newline = fragment.includes('\r\n') && !/(^|[^\r])\n/.test(fragment) ? '\r\n' : '\n';
                            onChange(replaceBlockSpan(value, block, updated.replace(/\n/g, newline)));
                        }} />
                </label>
            </fieldset>}

            {block && block.kind !== 'prose' && (
                <fieldset className={styles.panel}>
                    <legend>{displayLabel(fragment, block)}</legend>
                    <div className={styles.blockActions}>{closeButton}</div>
                    {lookup && <div className={styles.row}>
                        <label>Quality <input key={lookup.quality} list={qualityOptionsId} defaultValue={lookup.quality} onBlur={event => {
                            const quality = event.target.value;
                            if (!/^[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)*$/.test(quality) ||
                                (!lookup.dynamic && quality.includes('.'))) {
                                event.target.value = lookup.quality;
                                return;
                            }
                            const start = block.start + fragment.indexOf('$') + (lookup.dynamic ? 3 : 1);
                            onChange(replaceBlockSpan(value, { start, end: start + lookup.quality.length }, quality));
                        }} /></label>
                        <datalist id={qualityOptionsId}>
                            {qualityDefs.map(def => <option value={def.id} key={def.id}>{def.name || def.id}</option>)}
                        </datalist>
                        <label>Property <select value={lookup.property} onChange={event => {
                            const property = event.target.value;
                            const end = block.end - 1 - (fragment.slice(1, -1).length - fragment.slice(1, -1).trimEnd().length);
                            onChange(replaceBlockSpan(value, { start: end - lookup.property.length, end }, property));
                        }}>
                            {[...new Set([lookup.property, '', '.name', '.description', '.level', '.index',
                                ...Object.keys(qualityDefs.find(def => def.id === lookup.quality)?.text_variants ?? {}).map(key => '.' + key)])]
                                .map(property => <option value={property} key={property}>{property.slice(1) || 'Value'}</option>)}
                        </select></label>
                    </div>}
                    {arms.length > 0 && <div className={styles.items}>
                        {arms.map((arm, index) => {
                            const local = (span: { start: number; end: number }) => ({
                                start: block.start + span.start, end: block.start + span.end,
                            });
                            const edit = (span: { start: number; end: number }, text: string) =>
                                onChange(replaceBlockSpan(value, local(span), text));
                            const start = arm.condition?.start ?? arm.body.start;
                            const next = arms[index + 1];
                            const end = arm.body.end;
                            return <section className={styles.rule} key={index}>
                                <strong>{arm.condition ? `Branch ${index + 1}` : 'Otherwise'}</strong>
                                {arm.condition && <label className={styles.field}>Condition
                                    <input key={fragment.slice(arm.condition.start, arm.condition.end)}
                                        defaultValue={fragment.slice(arm.condition.start, arm.condition.end)}
                                        onBlur={event => {
                                            if (arm.condition && event.target.value !== fragment.slice(arm.condition.start, arm.condition.end)) {
                                                edit(arm.condition, event.target.value);
                                            }
                                        }} />
                                </label>}
                                <label className={styles.field}>Text
                                    <textarea value={fragment.slice(arm.body.start, arm.body.end)} rows={2}
                                        onChange={event => edit(arm.body, event.target.value)} />
                                </label>
                                <div className={styles.row}>
                                    {index > 0 && !!arm.condition && <button className={styles.chip} type="button" onClick={() => {
                                        const previous = arms[index - 1];
                                        const previousStart = previous.condition?.start ?? previous.body.start;
                                        edit({ start: previousStart, end }, fragment.slice(start, end) +
                                            fragment.slice(previous.body.end, start) + fragment.slice(previousStart, previous.body.end));
                                    }}>Move branch up</button>}
                                    {(index > 0 || !!next?.condition) && <button className={styles.chip} type="button"
                                        onClick={() => edit(next ? { start, end: end + 1 } : { start: start - 1, end }, '')}>Remove branch</button>}
                                </div>
                            </section>;
                        })}
                        <div className={styles.row}>
                            <button type="button" className={styles.chip} onClick={() => {
                                const last = arms[arms.length - 1];
                                const offset = last.condition ? last.body.end : last.body.start;
                                const text = last.condition ? ' | true : New text' : ' true : New text |';
                                onChange(replaceBlockSpan(value, { start: block.start + offset, end: block.start + offset }, text));
                            }}>Add branch</button>
                            {arms[arms.length - 1].condition && <button type="button" className={styles.chip}
                                onClick={() => onChange(replaceBlockSpan(value, { start: block.end - 1, end: block.end - 1 }, ' | Otherwise'))}>
                                Add otherwise
                            </button>}
                        </div>
                    </div>}
                    {block.kind === 'source' && (
                        <label className={styles.field}>Fragment source
                            <textarea value={fragment} rows={4} onChange={event => onChange(replaceBlockSpan(value, block, event.target.value))} />
                        </label>
                    )}
                    {nested.map(part => {
                        const text = fragment.slice(part.start + 1, part.end + 1);
                        return <button type="button" className={styles.chip} key={part.start} onClick={() => run(text)}>
                            Preview {displayLabel(text, part)}
                        </button>;
                    })}
                    {block.kind !== 'source' && <code className={styles.source}>{fragment}</code>}
                    <div className={styles.row}>
                        <button type="button" className={styles.chip} onClick={() => {
                            onChange(replaceBlockSpan(value, block, ''));
                            selectBlock(-1);
                        }}>Remove block</button>
                    </div>
                </fieldset>
            )}

            <details className={styles.panel}>
                <summary>Preview text</summary>
                <ScribePreviewInputs input={inputs} setInput={setInputs} scopes={scopes} setScopes={setScopes} example={example} />
                <button type="button" className={styles.chip} onClick={() => setInputs(example)}>Use example state</button>
                <div className={styles.row}>
                    <button type="button" className={styles.chip} onClick={() => run(value)}>Preview full text</button>
                    {block && block.kind !== 'prose' && <button type="button" className={styles.chip} onClick={() => run(fragment)}>Preview selected block</button>}
                </div>
                {preview && preview.source === value && preview.input === inputs && preview.scopes === scopes && <div aria-live="polite">
                    <div className={styles.rendered}>{preview.output ? <FormattedText text={preview.output} /> : '(Empty)'}</div>
                    {preview.errors.map((error, index) => <p role="alert" key={index}>{error}</p>)}
                    {preview.trace.length > 0 && <details open><summary>Evaluation trace</summary>
                        <pre className={styles.source}>{preview.trace.join('\n')}</pre>
                    </details>}
                </div>}
            </details>
        </div>
    );
}
