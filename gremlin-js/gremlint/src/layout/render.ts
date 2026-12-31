/*
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements.  See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.  The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License.  You may obtain a copy of the License at
 *
 *   http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */

import { Doc } from './doc.js';

export type RenderOptions = {
  /** The line width, in UTF-16 code units. */
  width: number;
  /** The line break to write. Defaults to `\n`. */
  newline?: string;
  /** Spaces that start every line, the first included. They count against the width. Defaults to 0. */
  indentation?: number;
};

/** The first line break `text` uses (`\r\n` or `\n`), or `\n` when it has none. */
export const firstLineBreak = (text: string): string => {
  const i = text.indexOf('\n');
  return i > 0 && text[i - 1] === '\r' ? '\r\n' : '\n';
};

type Mode = 'flat' | 'break';

type Command = { ind: number; mode: Mode; doc: Doc };

const forcedCache = new WeakMap<object, boolean>();

/**
 * Whether `doc` holds a `hard`, a `suffix` or a `raw` with a newline, which breaks every group around it. The answer
 * is kept per group, so each part of a document is looked at once however often the renderer asks.
 */
const isForced = (doc: Doc): boolean => {
  if (typeof doc === 'string') return false;
  if (Array.isArray(doc)) {
    for (const part of doc) if (isForced(part)) return true;
    return false;
  }
  switch (doc.kind) {
    case 'hard':
    case 'suffix':
      return true;
    case 'raw':
      return doc.text.includes('\n');
    case 'line':
      return false;
    case 'group': {
      let forced = forcedCache.get(doc);
      if (forced === undefined) {
        forced = isForced(doc.doc);
        forcedCache.set(doc, forced);
      }
      return forced;
    }
    default:
      return isForced(doc.doc);
  }
};

/**
 * Prettier's fit rule: `next` printed flat, followed by the commands still to print up to their first possible break,
 * must fit in `remaining` columns.
 */
const fits = (next: Command, rest: Command[], remaining: number): boolean => {
  const commands: Command[] = [next];
  let restIndex = rest.length;
  while (remaining >= 0) {
    if (commands.length === 0) {
      if (restIndex === 0) return true;
      commands.push(rest[--restIndex]);
      continue;
    }
    const { ind, mode, doc } = commands.pop()!;
    if (typeof doc === 'string') {
      remaining -= doc.length;
    } else if (Array.isArray(doc)) {
      for (let i = doc.length - 1; i >= 0; i--) commands.push({ ind, mode, doc: doc[i] });
    } else {
      switch (doc.kind) {
        case 'line':
          if (mode === 'break') return true;
          remaining -= doc.flat.length;
          break;
        case 'hard':
          return true;
        case 'suffix':
          break;
        case 'raw': {
          const i = doc.text.indexOf('\n');
          if (i < 0) {
            remaining -= doc.text.length;
            break;
          }
          return remaining - (i > 0 && doc.text[i - 1] === '\r' ? i - 1 : i) >= 0;
        }
        case 'group':
          commands.push({ ind, mode: isForced(doc) ? 'break' : mode, doc: doc.doc });
          break;
        default:
          commands.push({ ind, mode, doc: doc.doc });
      }
    }
  }
  return false;
};

/**
 * Prints `doc` at `width`. Width counts UTF-16 code units. The renderer writes no space before a newline it generates
 * and never changes the text of a `raw` or a `suffix`.
 */
export const render = (doc: Doc, options: RenderOptions): string => {
  const { width } = options;
  const newline = options.newline ?? '\n';
  const base = options.indentation ?? 0;

  const out: string[] = [];
  // Trailing spaces at the end of `out` that the renderer generated (indentation and text parts), which it may trim.
  let trimmable = 0;
  let column = 0;
  let suffixes: string[] = [];

  const writeGenerated = (text: string) => {
    if (text.length === 0) return;
    out.push(text);
    column += text.length;
    let end = text.length;
    while (end > 0 && (text[end - 1] === ' ' || text[end - 1] === '\t')) end--;
    const trailing = text.length - end;
    trimmable = trailing === text.length ? trimmable + trailing : trailing;
  };

  const writeVerbatim = (text: string) => {
    if (text.length === 0) return;
    out.push(text);
    const i = text.lastIndexOf('\n');
    column = i < 0 ? column + text.length : text.length - i - 1;
    trimmable = 0;
  };

  const trim = () => {
    while (trimmable > 0) {
      const last = out[out.length - 1];
      if (last.length <= trimmable) {
        trimmable -= last.length;
        out.pop();
      } else {
        out[out.length - 1] = last.slice(0, last.length - trimmable);
        trimmable = 0;
      }
    }
  };

  const flushSuffixes = () => {
    trim();
    for (const text of suffixes) writeVerbatim(text);
    suffixes = [];
  };

  const writeNewline = (ind: number) => {
    flushSuffixes();
    trim();
    out.push(newline);
    column = 0;
    trimmable = 0;
    writeGenerated(' '.repeat(ind));
  };

  writeGenerated(' '.repeat(base));
  const commands: Command[] = [{ ind: base, mode: 'break', doc }];
  while (commands.length > 0) {
    const { ind, mode, doc } = commands.pop()!;
    if (typeof doc === 'string') {
      writeGenerated(doc);
    } else if (Array.isArray(doc)) {
      for (let i = doc.length - 1; i >= 0; i--) commands.push({ ind, mode, doc: doc[i] });
    } else {
      switch (doc.kind) {
        case 'line':
          if (mode === 'flat') writeGenerated(doc.flat);
          else writeNewline(ind);
          break;
        case 'hard':
          writeNewline(ind);
          break;
        case 'suffix':
          suffixes.push(doc.text);
          break;
        case 'raw':
          writeVerbatim(doc.text);
          break;
        case 'group': {
          let groupMode: Mode;
          if (mode === 'flat') groupMode = 'flat';
          else if (isForced(doc)) groupMode = 'break';
          else groupMode = fits({ ind, mode: 'flat', doc: doc.doc }, commands, width - column) ? 'flat' : 'break';
          commands.push({ ind, mode: groupMode, doc: doc.doc });
          break;
        }
        case 'indent':
          commands.push({ ind: ind + doc.n, mode, doc: doc.doc });
          break;
        case 'align':
          commands.push({ ind: column, mode, doc: doc.doc });
          break;
      }
    }
  }
  flushSuffixes();
  trim();
  return out.join('');
};
