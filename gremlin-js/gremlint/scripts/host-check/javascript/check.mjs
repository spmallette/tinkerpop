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

/**
 * Parses each formatted javascript output with TypeScript as a statement in the body of an async function and
 * reports every output TypeScript reports a syntax error for. An output whose input TypeScript rejects as well is
 * listed as skipped, not failed, since formatting cannot make an invalid query valid.
 * Usage: node check.mjs <javascript.json>
 */

import fs from 'fs';
import ts from 'typescript';

/** Returns TypeScript's first syntax error for the text, or undefined when it parses. */
function parse(text) {
  const file = ts.createSourceFile('q.ts', `async function q() {\n${text}\n}\n`, ts.ScriptTarget.Latest);
  const first = file.parseDiagnostics[0];
  return first === undefined ? undefined : ts.flattenDiagnosticMessageText(first.messageText, '\n');
}

const results = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const failures = [];
const skipped = [];
for (const { id, input, options, output } of results) {
  const message = output === null ? 'format returned no text' : parse(output);
  if (message === undefined) continue;
  (output !== null && parse(input) !== undefined ? skipped : failures).push({ id, options, output, message });
}

console.log(`javascript: ${results.length} outputs, ${failures.length} failed, ${skipped.length} skipped`);
for (const { id, options, output, message } of failures) {
  console.log(`failed: ${id} ${JSON.stringify(options)}\n${output}\n  ${message}`);
}
for (const { id, options, message } of skipped) {
  console.log(`skipped, the input is rejected too: ${id} ${JSON.stringify(options)}\n  ${message}`);
}
if (failures.length > 0) process.exit(1);
