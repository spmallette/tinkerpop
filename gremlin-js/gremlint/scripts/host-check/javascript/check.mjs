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
 * reports every output TypeScript reports a syntax error for. A translations.json entry listed in
 * known-rejections.json is a known corpus rejection when both its output and its input are rejected; it is reported
 * with the parser's message and does not fail the run. Any other rejected output fails the run, and so does a listed
 * entry whose input or output parses or that is no longer in the corpus.
 * Usage: node check.mjs <javascript.json> <known-rejections.json>
 */

import fs from 'fs';
import ts from 'typescript';

const FLAVOR = 'javascript';

/** Returns TypeScript's first syntax error for the text, or undefined when it parses. */
function parse(text) {
  const file = ts.createSourceFile('q.ts', `async function q() {\n${text}\n}\n`, ts.ScriptTarget.Latest);
  const first = file.parseDiagnostics[0];
  return first === undefined ? undefined : ts.flattenDiagnosticMessageText(first.messageText, '\n');
}

const key = (scenario, index) => `${scenario} #${index}`;
const results = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const known = new Map(
  JSON.parse(fs.readFileSync(process.argv[3], 'utf8'))
    .filter((k) => k.flavor === FLAVOR)
    .map((k) => [key(k.scenario, k.index), k]),
);
const failures = [];
const rejections = [];
for (const { id, scenario, index, input, options, output } of results) {
  const label = `${id} ${JSON.stringify(options)}`;
  if (output === null) {
    failures.push(`failed: ${label}\n  format returned no text`);
    continue;
  }
  const message = parse(output);
  const listed = known.get(key(scenario, index));
  if (listed === undefined) {
    if (message !== undefined) failures.push(`failed: ${label}\n${output}\n  ${message}`);
  } else if (message === undefined) {
    failures.push(`failed: ${label} is listed in known-rejections.json, but its output parses`);
  } else if (parse(input) === undefined) {
    failures.push(`failed: ${label}\n${output}\n  ${message}\n  listed in known-rejections.json, but its input parses`);
  } else {
    rejections.push(`known corpus rejection: ${label}\n  ${message}\n  ${listed.reason}`);
  }
}
const present = new Set(results.map((r) => key(r.scenario, r.index)));
for (const { scenario, index } of known.values()) {
  if (!present.has(key(scenario, index))) {
    failures.push(
      `failed: translations.json ${FLAVOR} [${scenario}] #${index} is listed in known-rejections.json, ` +
        'but is no longer in the corpus',
    );
  }
}

console.log(`${FLAVOR}: ${results.length} outputs, ${failures.length} failed, ${rejections.length} known-rejected`);
for (const line of [...failures, ...rejections]) console.log(line);
if (failures.length > 0) process.exit(1);
