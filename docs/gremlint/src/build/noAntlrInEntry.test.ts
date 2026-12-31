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

import type { Rolldown } from 'vite';
import { antlrModulesInEntry } from '../../vite.config';

const ANTLR = '/app/node_modules/antlr4ng/dist/index.mjs';

const chunk = (fileName: string, fields: Partial<Rolldown.OutputChunk>): Rolldown.OutputChunk =>
  ({
    type: 'chunk',
    fileName,
    isEntry: false,
    imports: [],
    dynamicImports: [],
    moduleIds: [],
    ...fields,
  }) as Rolldown.OutputChunk;

const bundleOf = (...chunks: Rolldown.OutputChunk[]): Rolldown.OutputBundle =>
  Object.fromEntries(chunks.map((c) => [c.fileName, c])) as Rolldown.OutputBundle;

test('reports antlr4ng in a chunk the entry imports statically', () => {
  const bundle = bundleOf(
    chunk('index.js', { isEntry: true, moduleIds: ['/app/src/index.tsx'], imports: ['check.js'] }),
    chunk('check.js', { moduleIds: [ANTLR] }),
  );
  expect(antlrModulesInEntry(bundle)).toEqual([ANTLR]);
});

test('does not report antlr4ng in a chunk the entry imports only dynamically', () => {
  const bundle = bundleOf(
    chunk('index.js', { isEntry: true, moduleIds: ['/app/src/index.tsx'], dynamicImports: ['check.js'] }),
    chunk('check.js', { moduleIds: [ANTLR] }),
  );
  expect(antlrModulesInEntry(bundle)).toEqual([]);
});
