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
import { FLAVOR_NAMES } from 'gremlint';
import type { FlavorName } from 'gremlint';
import { inputTextColor, textColor } from '../styleVariables';

const FLAVOR_LABELS: Readonly<Record<FlavorName, string>> = {
  canonical: 'Canonical (gremlin-language)',
  groovy: 'Groovy',
  java: 'Java',
  python: 'Python',
  javascript: 'JavaScript / TypeScript',
  dotnet: 'C# (.NET)',
  go: 'Go',
};

const FlavorSelectorWrapper = styled.div`
  padding: 10px;
`;

const FlavorSelectorLabel = styled.label`
  display: block;
  height: 20px;
  line-height: 20px;
  font-size: 15px;
  color: ${textColor};
`;

const FlavorSelectorSelect = styled.select`
  border-radius: 5px;
  background: rgba(0, 0, 0, 0.05);
  outline: none;
  font-size: 16px;
  padding: 0 10px;
  border: none;
  box-shadow: inset rgba(0, 0, 0, 0.5) 0 0 10px -5px;
  color: ${inputTextColor};
  box-sizing: border-box;
  height: 40px;
  width: 320px;
`;

type FlavorSelectorProps = {
  value: FlavorName;
  onChange: (flavor: FlavorName) => void;
};

const FlavorSelector = ({ value, onChange }: FlavorSelectorProps) => (
  <FlavorSelectorWrapper>
    <FlavorSelectorLabel htmlFor="flavor-selector">Flavor</FlavorSelectorLabel>
    <FlavorSelectorSelect
      id="flavor-selector"
      value={value}
      onChange={({ target }) => onChange(target.value as FlavorName)}
    >
      {FLAVOR_NAMES.map((flavor) => (
        <option key={flavor} value={flavor}>
          {FLAVOR_LABELS[flavor]}
        </option>
      ))}
    </FlavorSelectorSelect>
  </FlavorSelectorWrapper>
);

export default FlavorSelector;
