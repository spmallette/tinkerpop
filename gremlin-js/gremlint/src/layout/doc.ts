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
 * The document the formatter builds before it prints, in the style of Wadler's "prettier printer".
 *
 * A plain string is text: it holds no newline and is printed as given. An array is the concatenation of its parts.
 */
export type Doc = string | Doc[] | DocNode;

export type DocNode = LineDoc | HardDoc | GroupDoc | IndentDoc | AlignDoc | SuffixDoc | RawDoc;

/** A break point: prints `flat` when its group is flat, and a newline plus the indentation when it is broken. */
export type LineDoc = { kind: 'line'; flat: '' | ' ' };

/** A forced newline, which breaks every enclosing group. */
export type HardDoc = { kind: 'hard' };

/** Flat if it and the rest of its line fit, otherwise broken. */
export type GroupDoc = { kind: 'group'; doc: Doc };

/** Adds `n` to the indentation of the lines that break inside `doc`. */
export type IndentDoc = { kind: 'indent'; n: number; doc: Doc };

/** Sets the indentation of the lines that break inside `doc` to the column where `doc` starts. */
export type AlignDoc = { kind: 'align'; doc: Doc };

/**
 * Text printed just before the next newline the renderer writes, or at the end of the output. It is printed as given,
 * so it carries its own leading space. It breaks every enclosing group.
 */
export type SuffixDoc = { kind: 'suffix'; text: string };

/**
 * Text printed exactly as given, newlines and trailing spaces included. One that holds a newline breaks every
 * enclosing group.
 */
export type RawDoc = { kind: 'raw'; text: string };

export const line = (flat: '' | ' ' = ''): LineDoc => ({ kind: 'line', flat });

export const hard: HardDoc = { kind: 'hard' };

export const group = (doc: Doc): GroupDoc => ({ kind: 'group', doc });

export const indent = (n: number, doc: Doc): IndentDoc => ({ kind: 'indent', n, doc });

export const align = (doc: Doc): AlignDoc => ({ kind: 'align', doc });

export const suffix = (text: string): SuffixDoc => ({ kind: 'suffix', text });

export const raw = (text: string): RawDoc => ({ kind: 'raw', text });
