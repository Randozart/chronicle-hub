import styles from './ScribeBlocks.module.css';

export default function ScribePreviewInputs({ input, setInput, scopes, setScopes, example }: {
    input: string;
    setInput: (value: string) => void;
    scopes: string;
    setScopes: (value: string) => void;
    example?: string;
}) {
    return <>
        <label className={styles.field}>Character qualities as JSON
            <textarea value={input} placeholder={example} rows={2} onChange={event => setInput(event.target.value)} />
        </label>
        <details>
            <summary>World, target, account, equipment and roll</summary>
            <label className={styles.field}>Additional state as JSON
                <textarea value={scopes} rows={3}
                    placeholder='{"world":{},"target":{},"targetName":"","account":{},"equipment":{},"roll":50,"ending":false}'
                    onChange={event => setScopes(event.target.value)} />
            </label>
        </details>
    </>;
}
