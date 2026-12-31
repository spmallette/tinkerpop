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

import type { SourceSpan } from 'gremlin/language/flavor';

/**
 * The input's margin: the number of spaces and tabs before the first non-whitespace character of the input, on that
 * character's line. A tab counts as one.
 */
export const inputMargin = (text: string): number => {
  const first = text.search(/\S/);
  if (first < 0) return 0;
  let start = first;
  while (start > 0 && (text[start - 1] === ' ' || text[start - 1] === '\t')) start--;
  return first - start;
};

/**
 * The margin rule for an opaque body or a multi-line block comment, `text`, which starts at offset `start` of the
 * input. After each newline that is not inside one of the `keep` spans (the string tokens of a body, in input
 * offsets), the run of `k` spaces becomes `indentation + max(0, k - margin)` spaces. Only spaces form the run: a tab
 * ends it and is kept, with everything after it. Nothing else changes, so at indentation 0 and margin 0 the text comes
 * back as given, and a second pass over the output (whose margin is `indentation`) changes nothing.
 */
export const reindent = (
  text: string,
  margin: number,
  indentation: number,
  keep: readonly SourceSpan[] = [],
  start = 0,
): string => {
  const parts: string[] = [];
  let copied = 0;
  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) {
    const at = start + i;
    if (keep.some((span) => span.start <= at && at < span.end)) continue;
    let end = i + 1;
    while (end < text.length && text[end] === ' ') end++;
    const k = end - i - 1;
    parts.push(text.slice(copied, i + 1), ' '.repeat(indentation + Math.max(0, k - margin)));
    copied = end;
  }
  parts.push(text.slice(copied));
  return parts.join('');
};
