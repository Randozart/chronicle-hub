'use client';

import { useId, useMemo, useState } from 'react';
import { QualityType, type PlayerQualities, type QualityDefinition } from '@/engine/models';
import { evaluateText } from '@/engine/textProcessor';
import { editableArms, lookupParts, projectTextBlocks, replaceBlockSpan, type TextBlock } from '@/engine/scribescript/editorBlocks';
import styles from './ScribeBlocks.module.css';

interface Props {
    value: string;
    onChange: (value: string) => void;
    qualityDefs: QualityDefinition[];
    insertedOffset: number | null;
}

const example = '{"target_suspect":"s8","s8":{"level":4,"index":8,"person_name":"Hao Yeung"}}';

/** Convert explicitly entered values to disposable player qualities. */
function previewQualities(source: string): PlayerQualities {
    const values: unknown = JSON.parse(source);
    if (!values || typeof values !== 'object' || Array.isArray(values)) {
        throw new Error('Enter a JSON object with quality IDs as keys.');
    }
    const qualities: PlayerQualities = Object.create(null);
    for (const [qualityId, value] of Object.entries(values)) {
        if (typeof value === 'string') qualities[qualityId] = { qualityId, type: QualityType.String, stringValue: value };
        else if (typeof value === 'number' && Number.isFinite(value)) {
            qualities[qualityId] = { qualityId, type: QualityType.Counter, level: value };
        } else if (value && typeof value === 'object' && !Array.isArray(value)) {
            const { level = 0, ...properties } = value as Record<string, unknown>;
            if (typeof level !== 'number' || !Number.isFinite(level) ||
                Object.values(properties).some(prop => typeof prop !== 'string' && typeof prop !== 'number' && typeof prop !== 'boolean')) {
                throw new Error(`Enter a numeric level and scalar properties for ${qualityId}.`);
            }
            qualities[qualityId] = {
                qualityId, type: QualityType.Counter, level,
                text_variants: properties as Record<string, string | number | boolean>,
            };
        } else throw new Error(`Enter a number, string, or properties for ${qualityId}.`);
    }
    return qualities;
}

function displayLabel(fragment: string, block: TextBlock) {
    if (block.kind === 'source') return 'Source fragment';
    if (block.kind === 'conditional') return 'Conditional text';
    const { quality, property, dynamic } = lookupParts(fragment);
    return property ? `Read ${property.slice(1)} from ${dynamic ? '$' : ''}${quality}` : `Read ${quality}`;
}

export default function ScribeBlocks({ value, onChange, qualityDefs, insertedOffset }: Props) {
    const qualityOptionsId = useId();
    const blocks = useMemo(() => projectTextBlocks(value), [value]);
    const [selected, setSelected] = useState<{ offset: number; insertion: number | null } | null>(null);
    const [inputs, setInputs] = useState('{}');
    const [preview, setPreview] = useState<{ source: string; input: string; output: string; trace: string[]; errors: string[] }>();
    const offset = selected?.insertion === insertedOffset ? selected.offset : insertedOffset;
    const block = blocks.find(part => part.start === offset && part.kind !== 'prose');
    const fragment = block ? value.slice(block.start, block.end) : '';
    const lookup = block?.kind === 'lookup' ? lookupParts(fragment) : undefined;
    const arms = block?.kind === 'conditional' ? editableArms(fragment) : [];
    const nested = block?.kind === 'source' ? projectTextBlocks(fragment.slice(1, -1)).filter(part => part.kind === 'lookup') : [];

    const run = (source: string) => {
        const trace: string[] = [];
        const errors: string[] = [];
        let output = '';
        try {
            const defs = Object.fromEntries(qualityDefs.map(def => [def.id, def]));
            output = evaluateText(source, previewQualities(inputs), defs, null, 50, {}, errors,
                (message, depth) => trace.push(`${'  '.repeat(depth)}${message}`));
        } catch (error) {
            errors.push(error instanceof Error ? error.message : String(error));
        }
        setPreview({ source: value, input: inputs, output, trace, errors });
    };

    return (
        <div className={styles.root}>
            <div className={styles.prose} aria-label="Storylet text blocks">
                {blocks.map(part => {
                    const text = value.slice(part.start, part.end);
                    return part.kind === 'prose' ? <span key={part.start}>{text}</span> : (
                        <button key={part.start} type="button" className={styles.chip} title={text}
                            aria-pressed={part === block}
                            onClick={() => setSelected({ offset: part.start, insertion: insertedOffset })}>
                            {displayLabel(text, part)}
                        </button>
                    );
                })}
                {blocks.length === 0 && <span>Write prose in Source or insert an expression with Logic.</span>}
            </div>

            {block && (
                <fieldset className={styles.panel}>
                    <legend>{displayLabel(fragment, block)}</legend>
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
                    {arms.map((arm, index) => (
                        <label key={index} className={styles.field}>
                            <span>{arm.condition ? fragment.slice(arm.condition.start, arm.condition.end).trim() : 'Otherwise'}</span>
                            <textarea value={fragment.slice(arm.body.start, arm.body.end)} rows={2}
                                onChange={event => onChange(replaceBlockSpan(value,
                                    { start: block.start + arm.body.start, end: block.start + arm.body.end }, event.target.value))} />
                        </label>
                    ))}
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
                </fieldset>
            )}

            <fieldset className={styles.panel}>
                <legend>Preview state</legend>
                <label className={styles.field}>Character qualities as JSON
                    <textarea value={inputs} placeholder={example} rows={2} onChange={event => setInputs(event.target.value)} />
                </label>
                <button type="button" className={styles.chip} onClick={() => setInputs(example)}>Use example state</button>
                <div className={styles.row}>
                    <button type="button" className={styles.chip} onClick={() => run(value)}>Preview full text</button>
                    {block && <button type="button" className={styles.chip} onClick={() => run(fragment)}>Preview selected block</button>}
                </div>
                {preview && preview.source === value && preview.input === inputs && <div aria-live="polite">
                    <pre className={styles.source}>{preview.output || '(Empty)'}</pre>
                    {preview.errors.map((error, index) => <p role="alert" key={index}>{error}</p>)}
                    {preview.trace.length > 0 && <details open><summary>Evaluation trace</summary>
                        <pre className={styles.source}>{preview.trace.join('\n')}</pre>
                    </details>}
                </div>}
            </fieldset>
        </div>
    );
}
