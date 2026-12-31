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
 * Runs gremlint's corpus tests (jestconfig.corpus.json) and prints their wall-clock time. Exits non-zero when jest
 * fails, or, when the CI environment variable is set, when the run took longer than the limit below. Locally the
 * time is printed but not enforced, since machines differ.
 */

import { spawnSync } from 'child_process';
import { createRequire } from 'module';

const LIMIT_SECONDS = 180;

const jest = createRequire(import.meta.url).resolve('jest/bin/jest');
const start = process.hrtime.bigint();
const run = spawnSync(process.execPath, [jest, '--config', 'jestconfig.corpus.json', ...process.argv.slice(2)], {
  stdio: 'inherit',
});
const seconds = Number(process.hrtime.bigint() - start) / 1e9;
console.log(`corpus tests: ${seconds.toFixed(1)} s`);

if (run.error) throw run.error;
if (run.status !== 0) process.exit(run.status ?? 1);
if (process.env.CI && seconds > LIMIT_SECONDS) {
  console.error(`The corpus tests took longer than ${LIMIT_SECONDS} s.`);
  process.exit(1);
}
