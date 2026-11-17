import { Effect, FileSystem, Schedule, Schema, SchemaIssue, Stream, pipe } from "effect";
import type { AiError } from "effect/ai/AiError";
import type { PlatformError } from "effect/PlatformError";
import { implementing, type EffectGen } from "effective-modules";
import { modules } from "..";
import { DecisionCacheCorrupt, type AnswerAllOptions, type IDecisionCache } from "./interface";

// Jev's limit is 1,200 requests a minute and varies with load, so requests start at a fixed spacing
// of about 950 a minute rather than leaning on retries. Stream.throttle is not used: in effect 4.0.0 its
// token bucket refills to full whenever the balance dips below zero, which ran 16/s at about 80/s.
const REQUEST_SPACING = "63 millis";
const MAX_IN_FLIGHT = 16;
const PROGRESS_EVERY = 1_000;

const formatIssue = SchemaIssue.makeFormatterDefault();

export class DecisionCacheImpl extends implementing(modules.DecisionCache).uses(FileSystem.FileSystem) implements IDecisionCache {
  *answerAll<Item, Stored>(
    options: AnswerAllOptions<Item, Stored>,
  ): EffectGen<ReadonlyMap<string, Stored>, AiError | PlatformError | DecisionCacheCorrupt> {
    const fs = this.getDependency(FileSystem.FileSystem);
    const cached = yield* this.readCache(options);
    const missing = options.items.filter(item => !cached.has(options.itemKey(item)));
    yield* Effect.log(
      `${options.label}: ${options.items.length.toLocaleString()} items, ` +
        `${(options.items.length - missing.length).toLocaleString()} cached, ` +
        `${missing.length.toLocaleString()} to ask the decision model`,
    );

    const progress = { done: 0, inputTokens: 0 };
    yield* pipe(
      Stream.fromIterable(missing),
      Stream.schedule(Schedule.spaced(REQUEST_SPACING)),
      Stream.mapEffect(
        item =>
          pipe(
            Effect.retry(options.ask(item), {
              while: error => error.isRetryable,
              schedule: Schedule.exponential("500 millis"),
              times: 8,
            }),
            Effect.tap(({ stored }) => fs.writeFileString(options.cacheFile, `${JSON.stringify(stored)}\n`, { flag: "a" })),
            Effect.tap(({ stored, inputTokens }) => {
              cached.set(options.storedKey(stored), stored);
              progress.done++;
              progress.inputTokens += inputTokens;
              return progress.done % PROGRESS_EVERY === 0 || progress.done === missing.length
                ? Effect.log(
                    `${options.label}: ${progress.done.toLocaleString()}/${missing.length.toLocaleString()} asked, ` +
                      `${progress.inputTokens.toLocaleString()} input tokens`,
                  )
                : Effect.void;
            }),
          ),
        { concurrency: MAX_IN_FLIGHT },
      ),
      Stream.runDrain,
    );
    return cached;
  }

  private *readCache<Item, Stored>(
    options: AnswerAllOptions<Item, Stored>,
  ): EffectGen<Map<string, Stored>, PlatformError | DecisionCacheCorrupt> {
    const fs = this.getDependency(FileSystem.FileSystem);
    const cached = new Map<string, Stored>();
    if (!(yield* fs.exists(options.cacheFile))) return cached;
    const decodeLine = Schema.decodeUnknownEffect(Schema.fromJsonString(options.stored));
    const lines = (yield* fs.readFileString(options.cacheFile)).split("\n");
    for (const [index, line] of lines.entries()) {
      if (line.trim() === "") continue;
      const stored = yield* pipe(
        decodeLine(line),
        Effect.catchTag("SchemaError", error =>
          Effect.fail(new DecisionCacheCorrupt({ path: options.cacheFile, line: index + 1, description: formatIssue(error.issue) })),
        ),
      );
      cached.set(options.storedKey(stored), stored);
    }
    return cached;
  }
}
