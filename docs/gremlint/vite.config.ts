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

/// <reference types="vitest" />
import { execFileSync } from 'child_process';
import path from 'path';
import { defineConfig, type Plugin, type Rolldown } from 'vite';
import react from '@vitejs/plugin-react';

const commit = (() => {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    return 'unknown';
  }
})();

const ANTLR_MODULE = [/[\\/]antlr4ng[\\/]/, /[\\/]language[\\/]grammar[\\/]/];
const CHECK_MODULE = /[\\/]gremlint[\\/]lib[\\/]esm[\\/]check\.js$/;

/** Module ids of antlr4ng or the generated Gremlin grammar that would load with the entry chunk. */
export function antlrModulesInEntry(bundle: Rolldown.OutputBundle): string[] {
  const seen = new Set<string>();
  const pending = Object.values(bundle)
    .filter((output): output is Rolldown.OutputChunk => output.type === 'chunk' && output.isEntry)
    .map((chunk) => chunk.fileName);
  const found: string[] = [];
  while (pending.length > 0) {
    const fileName = pending.pop() as string;
    if (seen.has(fileName)) continue;
    seen.add(fileName);
    const chunk = bundle[fileName];
    if (chunk === undefined || chunk.type !== 'chunk') continue;
    found.push(...chunk.moduleIds.filter((id) => ANTLR_MODULE.some((pattern) => pattern.test(id))));
    pending.push(...chunk.imports);
  }
  return found;
}

/** True when some chunk loads gremlint/check through a dynamic import. */
function checkIsDynamicImport(bundle: Rolldown.OutputBundle): boolean {
  return Object.values(bundle).some(
    (output) =>
      output.type === 'chunk' &&
      output.dynamicImports.some((fileName) => {
        const target = bundle[fileName];
        return target?.type === 'chunk' && target.moduleIds.some((id) => CHECK_MODULE.test(id));
      }),
  );
}

/** Fails the build when ANTLR would load with the app's entry chunk instead of the lazily loaded check chunk. */
const noAntlrInEntry = (): Plugin => ({
  name: 'gremlint-no-antlr-in-entry',
  apply: 'build',
  generateBundle(_, bundle) {
    const modules = antlrModulesInEntry(bundle);
    if (modules.length > 0) {
      this.error(`The entry chunk must not load ANTLR, but it loads:\n  ${modules.join('\n  ')}`);
    }
    if (!checkIsDynamicImport(bundle)) {
      this.error('No chunk loads gremlint/check through a dynamic import; it was bundled statically or left out.');
    }
  },
});

export default defineConfig({
  plugins: [react(), noAntlrInEntry()],
  define: {
    __GREMLINT_COMMIT__: JSON.stringify(commit),
  },
  base: '/gremlint',
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: {
      react: path.resolve('./node_modules/react'),
      'react-dom': path.resolve('./node_modules/react-dom'),
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/setupTests.ts'],
    globals: true,
    server: {
      deps: {
        inline: ['sharp-router'],
      },
    },
  },
});
