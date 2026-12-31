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

An output formatted with an indentation above 0 is parsed inside an `if 1:` block. An output whose input
ast.parse rejects as well is listed as skipped, not failed, since formatting cannot make an invalid query valid.
Usage: python check.py <python.json>
"""

import ast
import json
import sys

with open(sys.argv[1], encoding='utf-8') as f:
    results = json.load(f)



def parse(source):
    """Returns the first syntax error for the source, or None when it parses."""
    try:
        ast.parse(source)
        return None
    except SyntaxError as e:
        return f'line {e.lineno}: {e.msg}'


failures = []
skipped = []
for result in results:
    output = result['output']
    if output is None:
        failures.append((result, 'format returned no text'))
        continue
    message = parse('if 1:\n' + output if result['options'].get('indentation', 0) > 0 else output)
    if message is not None:
        (skipped if parse(result['input']) is not None else failures).append((result, message))

print(f'python: {len(results)} outputs, {len(failures)} failed, {len(skipped)} skipped')
for result, message in failures:
    print(f"failed: {result['id']} {json.dumps(result['options'])}\n{result['output']}\n  {message}")
for result, message in skipped:
    print(f"skipped, the input is rejected too: {result['id']} {json.dumps(result['options'])}\n  {message}")
sys.exit(1 if failures else 0)
