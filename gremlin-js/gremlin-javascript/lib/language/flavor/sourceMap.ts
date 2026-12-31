/*
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements.  See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.  The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License.  You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */

/**
 * The source map of canonicalize: segments `{ cStart, cEnd, sStart, sEnd, kind }` that cover the canonical text
 * exactly once and in order, and the mapping of a canonical range back to a span of the source.
 *
 * In a `copy` segment the canonical text equals the source text, so each character maps to its own source
 * character. In a `token` segment the text respells one source token, and every character maps to the whole token.
 * In a `synth` segment the text was generated (a stand-in, the `()` of a sugar link), and every character maps to
 * the span of the source node it was generated for.
 */

import type { CanonicalResult, GremlinTree, MapSegment, SourceSpan } from './types.js';

/**
 * Appends a segment for canonical text `[cStart, cEnd)` written for `span` of the source. A `copy` segment that
 * continues the previous `copy` in both texts, or a `token` or `synth` segment for the same source span as the
 * previous segment of its kind, extends the previous segment instead.
 */
export function appendSegment(
  map: MapSegment[],
  cStart: number,
  cEnd: number,
  span: SourceSpan,
  kind: MapSegment['kind'],
): void {
  if (cEnd === cStart) return;
  const last = map[map.length - 1];
  if (last !== undefined && last.kind === kind && last.cEnd === cStart) {
    if (kind === 'copy' && last.sEnd === span.start && span.end - span.start === cEnd - cStart) {
      last.cEnd = cEnd;
      last.sEnd = span.end;
      return;
    }
    if (kind !== 'copy' && last.sStart === span.start && last.sEnd === span.end) {
      last.cEnd = cEnd;
      return;
    }
  }
  map.push({ cStart, cEnd, sStart: span.start, sEnd: span.end, kind });
}

/**
 * Maps a canonical range (UTF-16, half-open) to a source span.
 *
 * A range with width maps to the union of the source ranges of the segments it overlaps: the matching characters
 * of a `copy` segment, the whole source span of a `token` or `synth` segment.
 *
 * A zero-width range at `c` is an insertion point. Inside a `copy` segment it maps exactly. Otherwise it maps to
 * the source start of the segment that begins at or encloses `c` (left bias: a point inside a respelled token goes
 * to the token's start), or to that segment's whole node when it is `synth`. At the end of the text it maps to the
 * end of the query's last token before the wrapper end (Python's closing `)` or a `;`), trivia excluded.
 *
 * @param tree the query the canonical result was made from
 * @param canonical the result of canonicalize for that tree
 * @param start the start of the range in the canonical text
 * @param end the end of the range in the canonical text
 * @returns the source span the range stands for
 * @throws TypeError when the tree or the canonical result is not one
 * @throws RangeError when the range is not inside the canonical text
 */
export function toSourceSpan(tree: GremlinTree, canonical: CanonicalResult, start: number, end: number): SourceSpan {
  if (tree === null || typeof tree !== 'object' || typeof tree.text !== 'string' || tree.root?.kind !== 'Query') {
    throw new TypeError('toSourceSpan expects a tree returned by readGremlin');
  }
  if (
    canonical === null ||
    typeof canonical !== 'object' ||
    typeof canonical.text !== 'string' ||
    !Array.isArray(canonical.map)
  ) {
    throw new TypeError('toSourceSpan expects the result of canonicalize');
  }
  const length = canonical.text.length;
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start > end || end > length) {
    throw new RangeError(`[${start}, ${end}) is not a range of the canonical text, whose length is ${length}`);
  }
  const map = canonical.map;
  if (start === end) {
    if (start === length) {
      const offset = tree.root.body.span.end;
      return { start: offset, end: offset };
    }
    const segment = map[segmentAt(map, start)];
    if (segment.kind === 'copy') {
      const offset = segment.sStart + (start - segment.cStart);
      return { start: offset, end: offset };
    }
    if (segment.kind === 'synth') return { start: segment.sStart, end: segment.sEnd };
    return { start: segment.sStart, end: segment.sStart };
  }
  let sStart = Infinity;
  let sEnd = -Infinity;
  for (let i = segmentAt(map, start); i < map.length && map[i].cStart < end; i++) {
    const segment = map[i];
    let from = segment.sStart;
    let to = segment.sEnd;
    if (segment.kind === 'copy') {
      from = segment.sStart + (Math.max(start, segment.cStart) - segment.cStart);
      to = segment.sStart + (Math.min(end, segment.cEnd) - segment.cStart);
    }
    sStart = Math.min(sStart, from);
    sEnd = Math.max(sEnd, to);
  }
  return { start: sStart, end: sEnd };
}

/** The index of the segment that holds canonical offset `c`, which is less than the text's length. */
function segmentAt(map: readonly MapSegment[], c: number): number {
  let low = 0;
  let high = map.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (map[mid].cStart <= c) low = mid;
    else high = mid - 1;
  }
  return low;
}
