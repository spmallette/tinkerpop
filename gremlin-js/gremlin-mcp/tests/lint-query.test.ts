/*
 *  Licensed to the Apache Software Foundation (ASF) under one
 *  or more contributor license agreements.  See the NOTICE file
 *  distributed with this work for additional information
 *  regarding copyright ownership.  The ASF licenses this file
 *  to you under the Apache License, Version 2.0 (the
 *  "License"); you may not use this file except in compliance
 *  with the License.  You may obtain a copy of the License at
 *
 *    http://www.apache.org/licenses/LICENSE-2.0
 *
 *  Unless required by applicable law or agreed to in writing,
 *  software distributed under the License is distributed on an
 *  "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 *  KIND, either express or implied.  See the License for the
 *  specific language governing permissions and limitations
 *  under the License.
 */

import { describe, it, expect } from '@jest/globals';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { createMcpServer } from '../src/server-setup.js';
import {
  lintGremlinQuery,
  lintQueryInputSchema,
  type LintQueryInput,
} from '../src/handlers/lint-query.js';
import { connectClient, emptyDocsStore, stubRuntime, testConfig } from './server-fixtures.js';

const run = (input: LintQueryInput) => lintGremlinQuery(lintQueryInputSchema.parse(input));

const diagnosticsOf = (input: LintQueryInput) => {
  const result = run(input);
  if (!('diagnostics' in result)) throw new Error('expected diagnostics');
  return result.diagnostics;
};

describe('lintGremlinQuery', () => {
  it('reports a deprecated step in groovy as a warning', () => {
    const input = { query: `g.V().match(__.as('a').out().as('b'))`, flavor: 'groovy' } as const;
    expect(run(input).success).toBe(true);
    expect(diagnosticsOf(input)).toContainEqual(
      expect.objectContaining({ source: 'lint', code: 'deprecated-step', severity: 'warning' })
    );
  });

  it('reports a shadowed bare step in python as an error with a suggested fix', () => {
    const diagnostics = diagnosticsOf({ query: `g.V().where(values('name'))`, flavor: 'python' });
    const finding = diagnostics.find(d => d.code === 'python-shadowed-bare-step');
    expect(finding).toMatchObject({ source: 'lint', severity: 'error' });
    expect(finding?.fix?.kind).toBe('suggestion');
  });

  it('reports a deprecated python alias as a warning with a safe fix', () => {
    const diagnostics = diagnosticsOf({ query: `g.V().hasLabel('person')`, flavor: 'python' });
    const finding = diagnostics.find(d => d.code === 'deprecated-alias');
    expect(finding).toMatchObject({ source: 'lint', severity: 'warning' });
    expect(finding?.fix?.kind).toBe('safe');
  });

  it('reports a statement as a reader error on line 1', () => {
    const result = run({ query: 'x = g.V()', flavor: 'groovy' });
    expect(result.success).toBe(false);
    if (!('diagnostics' in result)) throw new Error('expected diagnostics');
    const errors = result.diagnostics.filter(d => d.source === 'reader' && d.severity === 'error');
    expect(errors).toHaveLength(1);
    expect(errors[0].line).toBe(1);
    expect(result.error.message).toBe(
      `${errors[0].message} (line ${errors[0].line}, column ${errors[0].column})`
    );
  });

  it('rejects the traversal source __ with gremlint message and no stack', () => {
    const result = run({ query: 'g.V()', flavor: 'groovy', traversalSource: '__' });
    expect(result.success).toBe(false);
    expect(result).not.toHaveProperty('status');
    if (!('error' in result)) throw new Error('expected an error');
    expect(result.error.message).toContain('The source name cannot be __');
    expect(result.error).not.toHaveProperty('stack');
  });
});

describe('lintQueryInputSchema', () => {
  it('requires a flavor', () => {
    expect(lintQueryInputSchema.safeParse({ query: 'g.V()' }).success).toBe(false);
  });

  it('rejects an unknown key', () => {
    expect(
      lintQueryInputSchema.safeParse({ query: 'g.V()', flavor: 'groovy', fix: true }).success
    ).toBe(false);
  });
});

describe('lint_gremlin_query registration', () => {
  it('is listed offline and lints a query', async () => {
    const { server } = createMcpServer(
      testConfig({ endpoint: false }),
      stubRuntime(),
      emptyDocsStore
    );
    const client: Client = await connectClient(server);
    try {
      const { tools } = await client.listTools();
      expect(tools.map(t => t.name)).toContain('lint_gremlin_query');
      const response = await client.callTool({
        name: 'lint_gremlin_query',
        arguments: { query: 'g.V()', flavor: 'groovy' },
      });
      const [content] = response.content as { type: string; text: string }[];
      expect(JSON.parse(content.text)).toMatchObject({ success: true, status: 'valid' });
    } finally {
      await client.close();
    }
  });
});
