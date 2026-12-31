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

import React from 'react';
import styled from 'styled-components';
import type { CheckStatus, GremlintDiagnostic } from 'gremlint';
import { textColor } from '../styleVariables';
import { State } from '../store/types';

const STATUS_TEXTS: Readonly<Record<Exclude<CheckStatus, 'not-run'>, string>> = {
  valid: 'Checked against the Gremlin grammar.',
  partial: 'Checked, except the parts listed below that gremlint cannot check.',
  invalid: 'Not valid Gremlin: see the errors below.',
};

const statusText = (status: CheckStatus, checkModule: State['checkModule'], formatError: string | null): string => {
  if (formatError !== null) return formatError;
  if (status !== 'not-run') return STATUS_TEXTS[status];
  if (checkModule === 'failed') return 'The grammar check could not be loaded. Formatting still works.';
  return 'Checking against the Gremlin grammar...';
};

const DiagnosticsWrapper = styled.div`
  padding: 10px;
  color: ${textColor};
  line-height: 20px;
  font-size: 15px;
`;

const DiagnosticList = styled.ul`
  list-style: none;
  margin: 10px 0 0;
  padding: 0;
`;

const DiagnosticPosition = styled.span`
  font-family: 'Courier New', Courier, monospace;
`;

type DiagnosticsProps = {
  status: CheckStatus;
  checkModule: State['checkModule'];
  formatError: string | null;
  diagnostics: readonly GremlintDiagnostic[];
};

const Diagnostics = ({ status, checkModule, formatError, diagnostics }: DiagnosticsProps) => (
  <DiagnosticsWrapper>
    <div role="status">{statusText(status, checkModule, formatError)}</div>
    {diagnostics.length > 0 ? (
      <DiagnosticList>
        {diagnostics.map((diagnostic, index) => (
          <li key={index}>
            <DiagnosticPosition>
              {diagnostic.line}:{diagnostic.column}
            </DiagnosticPosition>{' '}
            {diagnostic.severity} {diagnostic.message}
          </li>
        ))}
      </DiagnosticList>
    ) : null}
  </DiagnosticsWrapper>
);

export default Diagnostics;
