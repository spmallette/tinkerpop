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

import initialState from './initialState';
import reducers from './reducers';
import { FORMAT_QUERY, SET_FLAVOR, SET_INDENTATION, SET_MAX_LINE_LENGTH, SET_QUERY_INPUT } from './actions';
import { State } from './types';

type Reducer = (state: State, payload?: unknown) => State;

// Applies the actions in order, each followed by FORMAT_QUERY, as the store's routines do.
const run = (...actions: [string, unknown][]): State =>
  actions.reduce<State>((state, [action, payload]) => {
    const next = (reducers[action as keyof typeof reducers] as Reducer)(state, payload);
    return (reducers[FORMAT_QUERY] as Reducer)(next);
  }, initialState);

const PYTHON_QUERY = "g.V().has_label('person').out('knows').values('name')";

test('the default flavor is canonical', () => {
  expect(initialState.flavor).toBe('canonical');
});

test('a long groovy query is formatted over several lines with no error', () => {
  const state = run(
    [SET_FLAVOR, 'groovy'],
    [
      SET_QUERY_INPUT,
      "g.V().hasLabel('person').where(outE('created').count().is(P.gte(2))).order().by('name').values('name', 'age').fold()",
    ],
  );
  expect(state.queryOutput.split('\n').length).toBeGreaterThan(1);
  expect(state.formatError).toBeNull();
  expect(state.diagnostics.filter(({ severity }) => severity === 'error')).toEqual([]);
});

test('python output is wrapped in parentheses only when it breaks', () => {
  const narrow = run([SET_QUERY_INPUT, PYTHON_QUERY], [SET_MAX_LINE_LENGTH, '40'], [SET_FLAVOR, 'python']);
  expect(narrow.queryOutput.startsWith('(')).toBe(true);
  expect(narrow.queryOutput.endsWith(')')).toBe(true);
  expect(narrow.queryOutput.split('\n').length).toBeGreaterThan(1);

  const wide = run([SET_QUERY_INPUT, PYTHON_QUERY], [SET_MAX_LINE_LENGTH, '80'], [SET_FLAVOR, 'python']);
  expect(wide.queryOutput).toBe(PYTHON_QUERY);
});

test('a statement before the query gives no output and one error on line 1', () => {
  const state = run([SET_QUERY_INPUT, 'x = g.V()']);
  expect(state.queryOutput).toBe('');
  const errors = state.diagnostics.filter(({ severity }) => severity === 'error');
  expect(errors).toHaveLength(1);
  expect(errors[0].line).toBe(1);
});

test('indentation above 1000 is clamped to 1000', () => {
  const state = run([SET_MAX_LINE_LENGTH, '2000'], [SET_INDENTATION, '1500']);
  expect(state.indentation).toBe(1000);
});
