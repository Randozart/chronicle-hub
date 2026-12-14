'use client';

import { useId, useMemo, useState } from 'react';
import type { QualityDefinition } from '@/engine/models';
import { replaceBlockSpan } from '@/engine/scribescript/editorBlocks';
import { appendListItem, projectEffects, projectGate, removeListItem, swapAdjacent, trimSpan, type GateNode } from '@/engine/scribescript/editorRules';
import { createPreviewEngine, previewEffects, type PreviewStep } from './scribePreviewState';
import styles from './ScribeBlocks.module.css';
import ScribePreviewInputs from './ScribePreviewInputs';

type Span = Pick<GateNode, 'start' | 'end'>;
type Results = Map<string, boolean>;
const keyFor = (node: GateNode) => `${node.kind}:${node.start}:${node.end}`;

function button(label: string, action: () => void, disabled = false, accessibleLabel?: string) {
    return <button type="button" className={styles.chip} onClick={action} disabled={disabled} aria-label={accessibleLabel}>{label}</button>;
}

const qualityPath = '\\$\\$?[A-Za-z0-9_]+(?:\\.[A-Za-z0-9_]+)*';
const comparison = new RegExp(`^(${qualityPath})(\\s*)(==|!=|>=|<=|>|<|=)(\\s*)(-?\\d+(?:\\.\\d+)?|true|false|"[^"{}\\n]*"|'[^'{}\\n]*')$`);
const simpleQuality = new RegExp(`^${qualityPath}$`);
const assignment = new RegExp(`^(${qualityPath})(\\s*)([+*/%\\-]=|=)(\\s*)([\\s\\S]+)$`);
const increment = new RegExp(`^(${qualityPath})(\\s*)(\\+\\+|--)$`);

function ExpressionFields({ source, span, patch, mode, qualityOptions }: {
    source: string;
    span: Span;
    patch: (span: Span, value: string) => void;
    mode: 'condition' | 'effect';
    qualityOptions: string;
}) {
    const fragment = source.slice(span.start, span.end);
    const match = mode === 'condition' ? fragment.match(comparison) : fragment.match(assignment) ?? fragment.match(increment);
    const operators = mode === 'condition' ? ['==', '!=', '>=', '<=', '>', '<', '='] : ['=', '+=', '-=', '*=', '/=', '%=', '++', '--'];
    if (!match) {
        return <label className={styles.field}>{mode === 'condition' ? 'Check expression' : 'Command source'}
            <textarea rows={2} defaultValue={fragment} key={fragment} onBlur={event => {
                if (event.target.value !== fragment) patch(span, event.target.value);
            }} />
        </label>;
    }
    const [, quality, before, operator, after, value] = match;
    const operatorStart = span.start + quality.length + before.length;
    return <div className={styles.expression}>
        <label className={styles.field}>Quality
            <input list={qualityOptions} defaultValue={quality} key={quality} onBlur={event => {
                const next = event.target.value.trim();
                if (next !== quality && simpleQuality.test(next)) {
                    patch({ start: span.start, end: span.start + quality.length }, next);
                } else event.target.value = quality;
            }} />
        </label>
        <label className={styles.field}>{mode === 'condition' ? 'Comparison' : 'Operation'}
            <select value={operator} onChange={event => {
                const next = event.target.value;
                if (next === '++' || next === '--') patch({ start: operatorStart, end: span.end }, next);
                else patch({ start: operatorStart, end: operatorStart + operator.length }, value === undefined ? next + ' 1' : next);
            }}>
                {operators.map(op => <option key={op} value={op}>{op}</option>)}
            </select>
        </label>
        {value !== undefined && <label className={styles.field}>Value
            <input defaultValue={value} key={value} onBlur={event => {
                if (event.target.value !== value) patch({ start: operatorStart + operator.length + after.length, end: span.end }, event.target.value);
            }} />
        </label>}
    </div>;
}

function GateCard({ source, node, change, results, defaultCheck, qualityOptions, canNest = true }: {
    source: string;
    node: GateNode;
    change: (value: string) => void;
    results?: Results;
    defaultCheck: string;
    qualityOptions: string;
    canNest?: boolean;
}) {
    const span = trimSpan(source, node);
    const fragment = source.slice(span.start, span.end);
    const patch = (target: Span, value: string) => change(replaceBlockSpan(source, target, value));
    const status = results?.get(keyFor(node));
    if (node.kind === 'group') {
        return <GateCard source={source} node={node.child} change={change} results={results}
            defaultCheck={defaultCheck} qualityOptions={qualityOptions} canNest={canNest} />;
    }
    const nested = node.kind === 'not';
    const list = node.kind === 'and' || node.kind === 'or' || node.kind === 'implicit';
    const title = node.kind === 'not' ? 'Not' : node.kind === 'or' ? 'Any' : list ? 'All' : node.kind === 'depth-limit' ? 'Source fragment' : 'Check';
    const delimiter = node.kind === 'or' ? '||' : node.kind === 'implicit' ? ',' : '&&';
    const childProps = { source, change, results, defaultCheck, qualityOptions };

    return <section className={styles.rule}>
        <div className={styles.ruleHeading}>
            <strong>{title}</strong>
            {results && node.kind !== 'implicit' && <span className={styles.status} data-status={status === undefined ? 'skipped' : status ? 'passed' : 'failed'}>
                {status === undefined ? 'Skipped' : status ? 'Passed' : 'Failed'}
            </span>}
        </div>
        {list && <>
            <ol className={styles.items}>
                {node.children.map((child, index) => <li key={index} className={styles.ruleItem}>
                    <GateCard {...childProps} node={child} canNest={canNest} />
                    <div className={styles.itemActions}>
                        {button('Remove', () => change(removeListItem(source, node.children.map(part => trimSpan(source, part)), index)), false, `Remove check ${index + 1}`)}
                    </div>
                </li>)}
            </ol>
            <div className={styles.row}>
                {button('Add check', () => change(appendListItem(source, span, delimiter, defaultCheck)))}
                {node.kind !== 'implicit' && button(node.kind === 'or' ? 'Require all' : 'Allow any', () => {
                    const operator = node.kind === 'or' ? ' && ' : ' || ';
                    patch(span, node.children.map(child => `(${source.slice(child.start, child.end).trim()})`).join(operator));
                })}
            </div>
        </>}
        {nested && <>
            <GateCard {...childProps} node={node.child} canNest={false} />
            {node.kind === 'not' && <div className={styles.row}>
                {button('Remove Not', () => patch(span, `(${source.slice(node.child.start, node.child.end).trim()})`))}
            </div>}
        </>}
        {!list && !nested && <ExpressionFields source={source} span={span} patch={patch} mode="condition" qualityOptions={qualityOptions} />}
        {!list && canNest && node.kind !== 'depth-limit' && !!fragment && <div className={styles.row}>
            {button('Add All group', () => patch(span, `((${fragment}) && ${defaultCheck})`))}
            {button('Add Any group', () => patch(span, `((${fragment}) || ${defaultCheck})`))}
            {node.kind !== 'not' && button('Negate', () => patch(span, `!(${fragment})`))}
        </div>}
    </section>;
}

function EffectCards({ spans, source, change, qualityOptions, defaultEffect }: {
    spans: Span[];
    source: string;
    change: (value: string) => void;
    qualityOptions: string;
    defaultEffect: string;
}) {
    return <>
        <ol className={styles.items} aria-label="Ordered effects">
            {spans.map((span, index) => <li key={index} className={styles.ruleItem}>
                <section className={styles.rule}>
                    <div className={styles.ruleHeading}><strong>Effect {index + 1}</strong></div>
                    <ExpressionFields source={source} span={span} patch={(target, value) => change(replaceBlockSpan(source, target, value))}
                        mode="effect" qualityOptions={qualityOptions} />
                </section>
                <div className={styles.itemActions}>
                    {button('↑', () => change(swapAdjacent(source, spans[index - 1], span)), index === 0, `Move effect ${index + 1} up`)}
                    {button('↓', () => change(swapAdjacent(source, span, spans[index + 1])), index === spans.length - 1, `Move effect ${index + 1} down`)}
                    {button('Remove', () => change(removeListItem(source, spans, index)), false, `Remove effect ${index + 1}`)}
                </div>
            </li>)}
        </ol>
        <div className={styles.row}>{button('Add effect', () => change(spans.length
            ? appendListItem(source, spans[spans.length - 1], ',', defaultEffect)
            : source + defaultEffect))}</div>
    </>;
}

/** Display the common scalar state changes while retaining full state in the details. */
function displayState(value: unknown): string {
    if (value === undefined) return 'Absent';
    if (value && typeof value === 'object') {
        if ('level' in value && Object.keys(value).every(key => ['qualityId', 'type', 'level', 'text_variants'].includes(key)) &&
            (!('text_variants' in value) || !value.text_variants || Object.keys(value.text_variants).length === 0)) return String(value.level);
        if ('stringValue' in value && Object.keys(value).length === 3) return JSON.stringify(value.stringValue);
    }
    return JSON.stringify(value);
}

type Preview = {
    source: string;
    input: string;
    scopes: string;
    gate?: { passed: boolean; results: Results };
    effects?: PreviewStep[];
    errors: string[];
};

export default function ScribeRuleBlocks({ mode, value, onChange, qualityDefs, contextQualityId }: {
    mode: 'condition' | 'effect';
    value: string;
    onChange: (value: string) => void;
    qualityDefs: QualityDefinition[];
    contextQualityId?: string;
}) {
    const [input, setInput] = useState('{}');
    const [scopes, setScopes] = useState('{}');
    const [preview, setPreview] = useState<Preview>();
    const gate = useMemo(() => mode === 'condition' ? projectGate(value) : null, [mode, value]);
    const effects = useMemo(() => mode === 'effect' ? projectEffects(value) : null, [mode, value]);
    const qualityOptions = useId();
    const defaultQuality = qualityDefs.find(quality => /^[A-Za-z0-9_]+$/.test(quality.id) && quality.type !== 'S');
    const defaultCheck = defaultQuality ? `$${defaultQuality.id} >= 1` : 'true';
    const defaultEffect = `$${defaultQuality?.id ?? 'quality_id'} += 1`;
    const current = preview?.source === value && preview.input === input && preview.scopes === scopes ? preview : undefined;
    const run = () => {
        const next: Preview = { source: value, input, scopes, errors: [] };
        try {
            const engine = createPreviewEngine(input, qualityDefs, scopes);
            next.errors = engine.errors;
            if (mode === 'condition') {
                const results: Results = new Map();
                const state = contextQualityId ? engine.getEffectiveQualitiesProxy()[contextQualityId] : undefined;
                const passed = engine.evaluateCondition(value, state && contextQualityId ? { qid: contextQualityId, state } : undefined,
                    (node, passed) => results.set(keyFor(node), passed));
                next.gate = { passed, results };
            } else {
                next.effects = previewEffects(engine, value);
                next.errors = [];
            }
        } catch (error) {
            next.errors.push(error instanceof Error ? error.message : String(error));
        }
        setPreview(next);
    };

    return <div className={styles.root}>
        <datalist id={qualityOptions}>{qualityDefs.map(def => <option key={def.id} value={'$' + def.id}>{def.name}</option>)}</datalist>
        {gate && <GateCard source={value} node={gate} change={onChange} results={current?.gate?.results}
            defaultCheck={defaultCheck} qualityOptions={qualityOptions} />}
        {gate && <div className={styles.row}>{button('Clear condition', () => onChange(''))}</div>}
        {effects && <EffectCards spans={effects} source={value} change={onChange} qualityOptions={qualityOptions} defaultEffect={defaultEffect} />}
        {mode === 'condition' && !value.trim() && <div className={styles.row}>
            <span>Always passes.</span>{button('Add check', () => onChange(value + defaultCheck))}
        </div>}
        {!gate && !effects && !!value.trim() && <label className={styles.field}>Source fragment
            <textarea value={value} rows={4} onChange={event => onChange(event.target.value)} />
        </label>}
        <fieldset className={styles.panel}>
            <legend>Preview state</legend>
            <ScribePreviewInputs input={input} setInput={setInput} scopes={scopes} setScopes={setScopes} />
            <div className={styles.row}>{button(mode === 'condition' ? 'Test condition' : 'Run effects', run)}</div>
            {current && <div aria-live="polite">
                {current.gate && <p className={styles.status} data-status={current.gate.passed ? 'passed' : 'failed'}>
                    Condition {current.gate.passed ? 'passes' : 'fails'}
                </p>}
                {current.errors.map((error, index) => <p role="alert" key={index}>{error}</p>)}
                {current.effects?.length === 0 && <p>No effects ran.</p>}
                {current.effects && <ol className={styles.items}>
                    {current.effects.map((step, index) => <li className={styles.rule} key={index}>
                        <strong>Effect {index + 1}</strong><code className={styles.source}>{step.command}</code>
                        {step.changes.length
                            ? <ul className={styles.changes}>{step.changes.map(change => <li key={change.path}>
                                <code>{change.path}</code>{' '}
                                <span className={styles.transition}>{displayState(change.before)} → {displayState(change.after)}</span>
                            </li>)}</ul>
                            : <p>No state changes.</p>}
                        {step.errors.map((error, index) => <p role="alert" key={index}>{error}</p>)}
                        {!!step.trace.length && <details><summary>Execution trace and state details</summary>
                            <pre className={styles.source}>{step.trace.join('\n')}</pre>
                            {!!step.changes.length && <pre className={styles.source}>{JSON.stringify(step.changes, null, 2)}</pre>}
                        </details>}
                    </li>)}
                </ol>}
            </div>}
        </fieldset>
    </div>;
}
