#
# Licensed to the Apache Software Foundation (ASF) under one
# or more contributor license agreements.  See the NOTICE file
# distributed with this work for additional information
# regarding copyright ownership.  The ASF licenses this file
# to you under the Apache License, Version 2.0 (the
# "License"); you may not use this file except in compliance
# with the License.  You may obtain a copy of the License at
#
#   http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing,
# software distributed under the License is distributed on an
# "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
# KIND, either express or implied.  See the License for the
# specific language governing permissions and limitations
# under the License.
#

"""Parses each formatted python output with ast.parse and reports every output it rejects.

An output formatted with an indentation above 0 is parsed inside an `if 1:` block. A translations.json entry listed
in known-rejections.json is a known corpus rejection when both its output and its input are rejected; it is reported
with the parser's message and does not fail the run. Any other rejected output fails the run, and so does a listed
entry whose input or output parses or that is no longer in the corpus.
Usage: python check.py <python.json> <known-rejections.json>
"""

import ast
import json
import sys

FLAVOR = 'python'

with open(sys.argv[1], encoding='utf-8') as f:
    results = json.load(f)
with open(sys.argv[2], encoding='utf-8') as f:
    known = {(k['scenario'], k['index']): k['reason'] for k in json.load(f) if k['flavor'] == FLAVOR}


def parse(source):
    """Returns the first syntax error for the source, or None when it parses."""
    try:
        ast.parse(source)
        return None
    except SyntaxError as e:
        return f'line {e.lineno}: {e.msg}'


failures = []
rejections = []
for result in results:
    output = result['output']
    key = (result['scenario'], result['index'])
    label = f"{result['id']} {json.dumps(result['options'])}"
    if output is None:
        failures.append(f'failed: {label}\n  format returned no text')
        continue
    message = parse('if 1:\n' + output if result['options'].get('indentation', 0) > 0 else output)
    if key not in known:
        if message is not None:
            failures.append(f'failed: {label}\n{output}\n  {message}')
    elif message is None:
        failures.append(f'failed: {label} is listed in known-rejections.json, but its output parses')
    elif parse(result['input']) is None:
        failures.append(f'failed: {label}\n{output}\n  {message}\n  listed in known-rejections.json, but its input parses')
    else:
        rejections.append(f'known corpus rejection: {label}\n  {message}\n  {known[key]}')
present = {(r['scenario'], r['index']) for r in results}
for scenario, index in known:
    if (scenario, index) not in present:
        failures.append(f'failed: translations.json {FLAVOR} [{scenario}] #{index} is listed in known-rejections.json, '
                        'but is no longer in the corpus')

print(f'{FLAVOR}: {len(results)} outputs, {len(failures)} failed, {len(rejections)} known-rejected')
for line in failures + rejections:
    print(line)
sys.exit(1 if failures else 0)
