<!--
Licensed to the Apache Software Foundation (ASF) under one
or more contributor license agreements.  See the NOTICE file
distributed with this work for additional information
regarding copyright ownership.  The ASF licenses this file
to you under the Apache License, Version 2.0 (the
"License"); you may not use this file except in compliance
with the License.  You may obtain a copy of the License at

  http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing,
software distributed under the License is distributed on an
"AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
KIND, either express or implied.  See the License for the
specific language governing permissions and limitations
under the License.
-->

![Gremlint Github Header 1920x1024](https://user-images.githubusercontent.com/25663729/88488788-d5a73700-cf8f-11ea-9adb-03d62c77c1b7.png)

### What is Gremlint?

Gremlint is a linter and formatter for Gremlin queries, from [Apache TinkerPop™][tk]. It reads one query written in
one of the official Gremlin flavors (canonical Gremlin, Groovy, Java, Python, JavaScript, .NET or Go), lays it out by
one set of style rules, and reports what it finds as diagnostics with a line, a column and a span.

Gremlint never changes what a query means. Before it returns formatted text, it reads that text again and requires
the same canonical Gremlin as the input; if the two differ, it returns no text and an error. It keeps comments, Groovy
and Python sugar, lambda and closure bodies, and other host-language code as written, and reports those parts as
unchecked. Gremlint does not run queries and needs no server.

### Install

```bash
npm install gremlint
```

The package has two entries with the same exports, `gremlint` and `gremlint/check` (see below), and supports both
`import` and `require`. It needs Node.js 24 or later.

### Flavors

The second argument of `format` and `lint` names the flavor the query is written in. `FLAVOR_NAMES` lists them. Each
example below is a query that `format` returns unchanged.

| Flavor | Written as | Example |
|---|---|---|
| `canonical` | canonical Gremlin, the language of the Gremlin grammar | `g.V().has('person', 'name', 'marko').values('age')` |
| `groovy` | Groovy, as in the Gremlin Console | `g.V().has('person', 'name', 'marko').values('age').toList()` |
| `java` | Java, with gremlin-driver | `g.V().has("person", "name", "marko").values("age").toList();` |
| `python` | Python, with gremlin-python | `g.V().has('person', 'name', 'marko').values('age').to_list()` |
| `javascript` | JavaScript, with gremlin-javascript | `await g.V().has('person', 'name', 'marko').values('age').toList();` |
| `dotnet` | C#, with Gremlin.Net | `g.V().Has("person", "name", "marko").Values<int>("age").ToList();` |
| `go` | Go, with gremlin-go | `g.V().Has("person", "name", "marko").Values("age").ToList()` |

A flavor reads only its own spelling: `has_label` is a Python step, and `Has` is a .NET or Go step. A step spelled
for another flavor is a reader error (`unknown-step`) with a position.

### Format

`format(text, flavor, options?)` returns a `FormatResult`.

```typescript
import { format } from 'gremlint';

const query = `g.V().has('person','name','marko').shortestPath().with(ShortestPath.target,__.has('name','josh')).with(ShortestPath.distance,'weight')`;

const { formatted } = format(query, 'groovy');

console.log(formatted);
```

```
g.V().has('person', 'name', 'marko').
  shortestPath().
    with(ShortestPath.target, __.has('name', 'josh')).
    with(ShortestPath.distance, 'weight')
```

Each flavor keeps its host language's line rules. A Python query that breaks across lines is wrapped in parentheses,
so Python reads it as one expression:

```typescript
format(`g.V().has('person','name','marko').out('knows').has_label('person').order().by('age',Order.desc).values('name').to_list()`, 'python').formatted;
```

```
(g.V().has('person', 'name', 'marko').
  out('knows').
  has_label('person').
  order().by('age', Order.desc).
  values('name').
  to_list())
```

Go output always puts the dots at the end of a line, since Go would otherwise insert a semicolon at the break.

The options are:

| Option | Type | Default | Meaning |
|---|---|---|---|
| `maxLineLength` | integer, 0 or more | `80` | The line width. With `0` every group that can break does. |
| `indentation` | integer, 0 to 1000 | `0` | Spaces at the start of every output line. They count against the width. |
| `shouldPlaceDotsAfterLineBreaks` | boolean | `false` | Put the dots of a broken chain at the start of the next line. In `go` the option has no effect and adds an `info` diagnostic `option-not-applicable`. |
| `sourceName` | identifier | `'g'` | The name of the traversal source the query starts from. |

```typescript
format(query, 'groovy', {
  indentation: 4,
  maxLineLength: 40,
  shouldPlaceDotsAfterLineBreaks: true,
}).formatted;
```

```
    g.V().has('person', 'name', 'marko')
      .shortestPath()
        .with(ShortestPath.target,
              __.has('name', 'josh'))
        .with(ShortestPath.distance,
              'weight')
```

`format` and `lint` check their arguments before any work. A text that is not a string, an unknown flavor, an unknown
option key or an option out of range throws a `TypeError` or `RangeError` that names the problem:

```
RangeError: Unknown option "maxLinelength"; the options are indentation, maxLineLength, shouldPlaceDotsAfterLineBreaks, sourceName
```

A query gremlint cannot read gives `formatted: null`, status `invalid` and an `error` diagnostic with source `reader`:

```typescript
format(`g.V().has('person','name','marko').out('knows'`, 'groovy');
```

```json
{
  "formatted": null,
  "status": "invalid",
  "diagnostics": [
    {
      "source": "reader",
      "code": "unexpected-token",
      "severity": "error",
      "message": "The query ends where more was expected.",
      "span": {
        "start": 46,
        "end": 46
      },
      "line": 1,
      "column": 47
    }
  ],
  "checked": false
}
```

`formatted` is also `null` when the printer fails (`format-failed`) or the formatted text does not read back to the
same canonical Gremlin (`format-changed-meaning`). Gremlint never returns text it has not checked this way.

### Lint

`lint(text, flavor, options?)` runs the lint rules on a query and returns a `LintResult`. Its options are
`sourceName`, `rules` and `fix`.

```typescript
import { lint } from 'gremlint/check';

lint(`g.V().hasLabel('person').values('name').to_list()`, 'python');
```

```json
{
  "fixed": "g.V().hasLabel('person').values('name').to_list()",
  "status": "valid",
  "diagnostics": [
    {
      "source": "lint",
      "code": "deprecated-alias",
      "severity": "warning",
      "message": "`hasLabel` is deprecated in gremlin-python; use `has_label`",
      "span": {
        "start": 6,
        "end": 14
      },
      "fix": {
        "kind": "safe",
        "description": "Replace `hasLabel` with `has_label`",
        "edits": [
          {
            "span": {
              "start": 6,
              "end": 14
            },
            "text": "has_label"
          }
        ]
      },
      "line": 1,
      "column": 7
    }
  ],
  "checked": true
}
```

Without `fix`, or with `fix: false`, `fixed` is the input text. With `fix: true`, gremlint applies the safe fixes,
checks that the fixed text still reads to the same canonical Gremlin, and returns it in `fixed`, with the diagnostics
of a fresh lint of the fixed text:

```typescript
lint(`g.V().hasLabel('person').values('name').to_list()`, 'python', { fix: true });
```

```json
{
  "fixed": "g.V().has_label('person').values('name').to_list()",
  "status": "valid",
  "diagnostics": [],
  "checked": true
}
```

`fixed` is `null` only for a query gremlint cannot read. A suggestion is never applied: it is returned in the
diagnostic's `fix` for the caller to offer. If a safe fix fails the check, gremlint keeps the text without it and
reports `fix-changed-meaning`.

`options.rules` maps a rule id to a setting (`'error'`, `'warning'`, `'info'` or `'off'`) or to a
`[setting, options]` pair. A rule left out keeps its default, and a rule set for a flavor it does not apply to is
skipped, so one configuration serves every flavor:

```typescript
lint(query, 'groovy', {
  rules: {
    'string-quotes': ['warning', { prefer: 'single' }],
    'deprecated-step': 'off',
  },
});
```

An unknown rule id throws a `RangeError` that lists the rule ids. `lint` also returns the reader and check diagnostics
that `format` does, so a caller that runs only `lint` still sees why a query could not be read. To tell whether there
are findings, filter the diagnostics, for example `diagnostics.some((d) => d.source === 'lint')`.

### Lint rules

`lint(text, flavor, options?)` checks a query with the rules below. Each rule can be configured in `options.rules`
by its id, with a setting (`'error'`, `'warning'`, `'info'` or `'off'`) or a `[setting, options]` pair.

| Rule | Flavors | Default | Fix | Description |
|---|---|---|---|---|
| `deprecated-step` | all | warning | none | Reports a step form that the Gremlin grammar marks deprecated, such as `match()` with traversal arguments. |
| `deprecated-alias` | python | warning | safe | Reports a gremlin-python spelling that warns with a `DeprecationWarning`, such as `hasLabel`, and fixes it to the current spelling. |
| `python-shadowed-bare-step` | python | error | suggestion | Reports a bare gremlin-python call such as `values()` whose name `load_statics` binds to an enum member instead of the step, and suggests the `__.` prefix. |
| `string-quotes` | canonical, groovy, python, javascript | off | safe | Reports a string whose quotes differ from the `prefer` option (`'double'`, the default, or `'single'`) where both quote kinds mean the same, and fixes its quotes. Java, C# and Go are left out, since `'a'` is a character or rune there. |

### Results and diagnostics

Both results carry `status`, `diagnostics` and `checked`.

`status` says how much of the query the Gremlin grammar check covered:

| Status | Meaning |
|---|---|
| `valid` | The whole query was checked against the Gremlin grammar. |
| `partial` | The query was checked, but some spans were not, such as sugar, lambda bodies or host code. Each such span has an `info` diagnostic with code `unchecked` and a `reason`. |
| `invalid` | The query could not be read, or it is not valid Gremlin. |
| `not-run` | The grammar check did not run, as from the main entry, or it failed (`check-failed`). |

`checked` is `true` only when the status is `valid` and no error other than a lint finding was reported. Lint
findings never change it, whatever their severity, so `checked: true` says that the whole query was checked, not that
it has no findings.

Each diagnostic has a `source` (`reader`, `check`, `lint` or `format`), a `code`, a `severity` (`error`, `warning` or
`info`), a one-sentence `message`, a `span` of UTF-16 code units (0-based, end exclusive) and the 1-based `line` and
`column` of its start. Lint findings may have a `fix` with its `kind` (`safe` or `suggestion`), a `description` and
the `edits` to make. Diagnostics are sorted by position.

### gremlint/check

The main entry, `gremlint`, does not load the Gremlin grammar parser, so it stays small enough for a browser bundle.
Its results always have status `invalid` (for a query it cannot read) or `not-run`, and `checked: false`.

`gremlint/check` exports the same names with the same types. Its `format` and `lint` return the same text as the main
entry's, and also check the query against the Gremlin grammar with gremlin-javascript's parser, which sets `status`
to `valid`, `partial` or `invalid` and adds the grammar's `gremlin-syntax` errors. The same groovy query from each
entry:

```typescript
import { format } from 'gremlint';
import { format as formatChecked } from 'gremlint/check';

format(query, 'groovy').status;        // 'not-run'
formatChecked(query, 'groovy').status; // 'valid'
```

Use `gremlint/check` on a server, in a build or test step, or wherever a check against the grammar matters, as
gremlin-mcp does. Use the main entry where load size matters and layout is all that is needed. A web page can format
with the main entry and load the check later with `import('gremlint/check')`.

### Upgrading from formatQuery

`formatQuery` is gone. The option names are the same, and the flavor is now the second argument:

```js
// gremlint 3.x and 4.0 betas
const text = formatQuery(query, { maxLineLength: 60 });
// gremlint 4.0
const { formatted, diagnostics } = format(query, 'groovy', { maxLineLength: 60 });
```

`formatted` is `null` for a query gremlint cannot read, where `formatQuery` returned text. Passing an options object
as the second argument throws a `TypeError` that says the second argument is now the flavor.

### Just looking for an online Gremlin query formatter?

https://gremlint.com is a website which utilizes the Gremlint library to give users an online "living" style guide for Gremlin queries. It also serves as a platform for showcasing the features of Gremlint. Its source code is available [here](https://github.com/apache/tinkerpop/tree/master/docs/gremlint).
![Gremlint V2 Screenshot](https://user-images.githubusercontent.com/25663729/88488518-f078ac00-cf8d-11ea-9adb-03d62c77c1b7.png)

[tk]: https://tinkerpop.apache.org
