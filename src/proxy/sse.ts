import { Transform, type TransformCallback } from 'node:stream';

export type SseEvent = {
  data?: string;
  event?: string;
  id?: string;
  retry?: string;
  comments?: string[];
};

export type SseTransformOptions = {
  onEvent?: (event: SseEvent) => Promise<SseEvent | null> | SseEvent | null;
  encoding?: BufferEncoding;
};

type MutableSseEvent = {
  dataLines: string[];
  event?: string;
  id?: string;
  retry?: string;
  comments: string[];
  hasFields: boolean;
};

class SseTransform extends Transform {
  private pendingText = '';
  private pendingEvent = createMutableEvent();

  constructor(private readonly options: SseTransformOptions) {
    super();
  }

  override _transform(chunk: Buffer | string, _encoding: BufferEncoding, callback: TransformCallback): void {
    void this.processChunk(chunk, callback);
  }

  override _flush(callback: TransformCallback): void {
    void this.flushPending(callback);
  }

  private async processChunk(chunk: Buffer | string, callback: TransformCallback): Promise<void> {
    try {
      this.pendingText += typeof chunk === 'string' ? chunk : chunk.toString(this.options.encoding || 'utf8');

      while (true) {
        const newlineIndex = this.pendingText.indexOf('\n');
        if (newlineIndex === -1) {
          break;
        }

        let line = this.pendingText.slice(0, newlineIndex);
        this.pendingText = this.pendingText.slice(newlineIndex + 1);

        if (line.endsWith('\r')) {
          line = line.slice(0, -1);
        }

        await this.processLine(line);
      }

      callback();
    } catch (error) {
      callback(toError(error));
    }
  }

  private async flushPending(callback: TransformCallback): Promise<void> {
    try {
      if (this.pendingText.length > 0) {
        await this.processLine(this.pendingText.endsWith('\r') ? this.pendingText.slice(0, -1) : this.pendingText);
        this.pendingText = '';
      }

      await this.emitEventIfNeeded();
      callback();
    } catch (error) {
      callback(toError(error));
    }
  }

  private async processLine(line: string): Promise<void> {
    if (line.length === 0) {
      await this.emitEventIfNeeded();
      return;
    }

    if (line.startsWith(':')) {
      this.pendingEvent.comments.push(line.slice(1).trimStart());
      this.pendingEvent.hasFields = true;
      return;
    }

    const separatorIndex = line.indexOf(':');
    const field = separatorIndex === -1 ? line : line.slice(0, separatorIndex);
    let value = separatorIndex === -1 ? '' : line.slice(separatorIndex + 1);

    if (value.startsWith(' ')) {
      value = value.slice(1);
    }

    switch (field) {
      case 'data':
        this.pendingEvent.dataLines.push(value);
        this.pendingEvent.hasFields = true;
        return;
      case 'event':
        this.pendingEvent.event = value;
        this.pendingEvent.hasFields = true;
        return;
      case 'id':
        this.pendingEvent.id = value;
        this.pendingEvent.hasFields = true;
        return;
      case 'retry':
        this.pendingEvent.retry = value;
        this.pendingEvent.hasFields = true;
        return;
      default:
        return;
    }
  }

  private async emitEventIfNeeded(): Promise<void> {
    if (!this.pendingEvent.hasFields) {
      this.pendingEvent = createMutableEvent();
      return;
    }

    const event = toSseEvent(this.pendingEvent);
    const transformedEvent = this.options.onEvent ? await this.options.onEvent(event) : event;
    const nextEvent = transformedEvent === undefined ? event : transformedEvent;

    if (nextEvent !== null) {
      this.push(encodeSseEvent(nextEvent));
    }

    this.pendingEvent = createMutableEvent();
  }
}

export function createSseTransform(options: SseTransformOptions = {}): Transform {
  return new SseTransform(options);
}

function createMutableEvent(): MutableSseEvent {
  return {
    dataLines: [],
    comments: [],
    hasFields: false,
  };
}

function toSseEvent(event: MutableSseEvent): SseEvent {
  return {
    data: event.dataLines.length > 0 ? event.dataLines.join('\n') : undefined,
    event: event.event,
    id: event.id,
    retry: event.retry,
    comments: event.comments.length > 0 ? [...event.comments] : undefined,
  };
}

function encodeSseEvent(event: SseEvent): string {
  const lines: string[] = [];

  event.comments?.forEach((comment) => {
    lines.push(`: ${comment}`);
  });

  if (event.event !== undefined) {
    lines.push(`event: ${event.event}`);
  }

  if (event.id !== undefined) {
    lines.push(`id: ${event.id}`);
  }

  if (event.retry !== undefined) {
    lines.push(`retry: ${event.retry}`);
  }

  if (event.data !== undefined) {
    const dataLines = event.data.split('\n');
    dataLines.forEach((line) => {
      lines.push(`data: ${line}`);
    });
  }

  return `${lines.join('\n')}\n\n`;
}

function toError(error: unknown): Error {
  if (error instanceof Error) {
    return error;
  }

  return new Error(String(error));
}
