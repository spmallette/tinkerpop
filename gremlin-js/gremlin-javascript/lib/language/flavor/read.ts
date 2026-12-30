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

import type { FlavorName, GremlinTree, ReadOptions, ReadResult } from './types.js';
import { flavorSpec } from './spec/index.js';
import type { FlavorSpec } from './spec/index.js';
import { lex } from './lexer.js';
import { parse } from './parser.js';
import { classify } from './classify.js';

const FLAVORS = 'canonical, groovy, java, python, javascript, dotnet, go';

/** One identifier by the reader's rule for every flavor. */
const IDENTIFIER = /^[\p{L}\p{Nl}_$][\p{L}\p{Nl}_$\p{Mn}\p{Mc}\p{Nd}\p{Pc}\u200c\u200d]*$/u;

/**
 * Reads one Gremlin query written in a flavor into a lossless, classified tree. Returns the first error the lexer,
 * the parser or classification finds, positioned in the text.
 *
 * @param text the query
 * @param flavor the flavor it is written in
 * @param options the traversal source name, `g` by default
 * @throws TypeError when `text` is not a string
 * @throws RangeError when `flavor` is no flavor, or `options.sourceName` is no identifier the flavor can name a
 *   traversal source with
 */
export function readGremlin(text: string, flavor: FlavorName, options?: ReadOptions): ReadResult {
  if (typeof text !== 'string') {
    throw new TypeError(`readGremlin expects the query as a string, not ${text === null ? 'null' : typeof text}`);
  }
  const spec = typeof flavor === 'string' ? flavorSpec(flavor) : undefined;
  if (spec === undefined) {
    throw new RangeError(`readGremlin does not know the flavor ${String(flavor)}; the flavors are ${FLAVORS}`);
  }
  const sourceName = options?.sourceName === undefined ? 'g' : options.sourceName;
  checkSourceName(sourceName, spec);

  const lexed = lex(text, spec);
  if (!lexed.ok) return { ok: false, error: lexed.error };
  const parsed = parse(text, lexed.lexemes, spec, { sourceName });
  if (!parsed.ok) return { ok: false, error: parsed.error };
  const error = classify(text, parsed.root, spec, sourceName);
  if (error !== undefined) return { ok: false, error };
  const tree: GremlinTree = { flavor: spec.name, sourceName, text, anonymous: parsed.anonymous, root: parsed.root };
  return { ok: true, tree };
}

function checkSourceName(sourceName: unknown, spec: FlavorSpec): void {
  if (typeof sourceName !== 'string' || !IDENTIFIER.test(sourceName)) {
    throw new RangeError(
      `The source name must be one identifier: a letter, '_' or '$', then letters, digits, '_' or '$'; got ${JSON.stringify(sourceName)}`,
    );
  }
  if (spec.name === 'python' && sourceName.normalize('NFKC') !== sourceName) {
    throw new RangeError(`The python source name must be written in NFKC form, as Python reads it: ${sourceName}`);
  }
  const words = spec.literalWords;
  const reserved = [words.true, words.false, words.null, ...spec.anonymousRoots];
  if (spec.classQualifier !== null) reserved.push(spec.classQualifier);
  if (reserved.includes(sourceName)) {
    throw new RangeError(
      `The source name cannot be ${sourceName}, which ${spec.name} reads as a literal word, the anonymous root or a package`,
    );
  }
}
