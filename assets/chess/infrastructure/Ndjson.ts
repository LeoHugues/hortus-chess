/**
 * Reads a stream of JSON lines (Lichess's NDJSON): calls `onObject` for each, empty lines (keep-alives)
 * skipped, until the stream ends or the signal aborts it. `onData` hears whatever comes, keep-alives included.
 */
export async function readNdjson<T>(response: Response, onObject: (object: T) => void, signal?: AbortSignal, onData?: () => void): Promise<void> {
    if (!response.body) return;
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    signal?.addEventListener('abort', () => void reader.cancel().catch(() => undefined));
    for (;;) {
        const { done, value } = await reader.read().catch(() => ({ done: true, value: undefined }));
        if (done) break;
        onData?.();
        buffer += decoder.decode(value, { stream: true });
        let newline: number;
        while ((newline = buffer.indexOf('\n')) >= 0) {
            const line = buffer.slice(0, newline).trim();
            buffer = buffer.slice(newline + 1);
            if (line) onObject(JSON.parse(line) as T);
        }
    }
    if (buffer.trim()) onObject(JSON.parse(buffer) as T);
}
