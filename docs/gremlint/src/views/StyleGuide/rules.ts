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

export type StyleGuideExample = {
  verdict: 'good' | 'bad';
  maxLineLength: number;
  code: string;
};

export type StyleGuideRuleData = {
  title: string;
  explanation: string;
  example: StyleGuideExample[];
};

// Every good example is gremlint's own Groovy output at its maxLineLength (rules.test.ts checks this).
export const rules: StyleGuideRuleData[] = [
  {
    title: 'Break long queries into multiple lines',
    explanation: `What is considered too long depends on your application.
A query that fits on its line stays on one line. When it does not fit, break it after every step, but keep the first step after g.V() on the first line. A step and its modulators, like as() and by(), belong together and stay on one line when they fit.

If anonymous traversals are passed as arguments to another step, like a where()-step, they are only broken up if they are still too long once the query is broken into steps.

These layout rules apply to every Gremlin flavor, within each host language's own line rules.`,
    example: [
      {
        verdict: 'good',
        maxLineLength: 80,
        code: `g.V().hasLabel('person').where(outE("created").count().is(P.gte(2))).count()`,
      },
      {
        verdict: 'good',
        maxLineLength: 50,
        code: `g.V().hasLabel('person').
  where(outE("created").count().is(P.gte(2))).
  count()`,
      },
      {
        verdict: 'good',
        maxLineLength: 30,
        code: `g.V().hasLabel('person').
  where(outE("created").
        count().
        is(P.gte(2))).
  count()`,
      },
    ],
  },
  {
    title: 'Use soft tabs (spaces) for indentation',
    explanation: `This ensures that your code looks the same for anyone, regardless of their text editor settings. The first example below is indented using hard tabs, the second using spaces.`,
    example: [
      {
        verdict: 'bad',
        maxLineLength: 40,
        code: `g.V().
\thasLabel('person').as('person').
\tproperties('location').as('location').
\tselect('person', 'location').
\t\tby('name').
\t\tby(valueMap())`,
      },
      {
        verdict: 'good',
        maxLineLength: 40,
        code: `g.V().
  hasLabel('person').as('person').
  properties('location').as('location').
  select('person', 'location').
    by('name').
    by(valueMap())`,
      },
    ],
  },
  {
    title: 'Use two spaces for indentation',
    explanation:
      'Two spaces makes the intent of the indent clear, but does not waste too much space. Of course, more spaces are allowed when indenting from an already indented block of code. The first example below is indented using four spaces, the second using two.',
    example: [
      {
        verdict: 'bad',
        maxLineLength: 40,
        code: `g.V().
    hasLabel('person').as('person').
    properties('location').as('location').
    select('person', 'location').
        by('name').
        by(valueMap())`,
      },
      {
        verdict: 'good',
        maxLineLength: 40,
        code: `g.V().
  hasLabel('person').as('person').
  properties('location').as('location').
  select('person', 'location').
    by('name').
    by(valueMap())`,
      },
    ],
  },
  {
    title: 'Use indents wisely',
    explanation: `No newline should ever have the same indent as the line starting with the traversal source g.
Use indents when the step in the new line is a modulator of a previous line.
If an anonymous traversal passed as an argument spans multiple lines, align each of its lines with its first step, so that the step it belongs to stays clear. If an argument list spans multiple lines, put each argument on its own line, aligned one column after the opening parenthesis.
Don't break the line right after an opening parenthesis to save indentation.`,
    example: [
      {
        verdict: 'bad',
        maxLineLength: 30,
        code: `g.V().
group().
by().
by(bothE().count())`,
      },
      {
        verdict: 'bad',
        maxLineLength: 30,
        code: `g.V().
  group().
  by().
  by(bothE().count())`,
      },
      {
        verdict: 'good',
        maxLineLength: 30,
        code: `g.V().
  group().
    by().
    by(bothE().count())`,
      },
      {
        verdict: 'bad',
        maxLineLength: 40,
        code: `g.V().
  local(
    union(
      identity(),
      bothE().count()).
    fold())`,
      },
      {
        verdict: 'good',
        maxLineLength: 40,
        code: `g.V().local(union(identity(),
                  bothE().count()).
            fold())`,
      },
      {
        verdict: 'good',
        maxLineLength: 40,
        code: `g.V().has('person', 'name', 'marko').
  fold().
  coalesce(unfold(),
           addV('person').
           property('name', 'marko').
           property('age', 29))`,
      },
    ],
  },
  {
    title: 'Keep as()-steps at the end of each line',
    explanation: `The end of the line is a natural place to assign a label to a step. It's okay if the as()-step is in the middle of the line if there are multiple consecutive label assignments, or if the line is so short that a newline doesn't make sense. Maybe a better way to put it is to not start a line with an as()-step, unless you're using it inside a match()-step of course.`,
    example: [
      {
        verdict: 'bad',
        maxLineLength: 30,
        code: `g.V().
  as('a').
  out('created').
  as('b').
  select('a', 'b')`,
      },
      {
        verdict: 'good',
        maxLineLength: 30,
        code: `g.V().as('a').
  out('created').as('b').
  select('a', 'b')`,
      },
      {
        verdict: 'good',
        maxLineLength: 80,
        code: `g.V().as('a').out('created').as('b').select('a', 'b')`,
      },
    ],
  },
  {
    title: 'Add linebreak after punctuation, not before',
    explanation: `While adding the linebreak before the punctuation looks good in most cases, it introduces alignment problems when not all lines start with a punctuation. You never know if the next line should be indented relative to the punctuation of the previous line or the method of the previous line. Switching between having the punctuation at the start or the end of the line depending on whether it works in a particular case requires much brainpower (which we don't have), so it's better to be consistent. Adding the punctuation before the linebreak also means that you can know if you have reached the end of the query without reading the next line.

In the second pair of examples, punctuation at the start of the line makes the transition from filter to select to count too smooth, while keeping it at the end of each line more clearly shows the query structure.`,
    example: [
      {
        verdict: 'bad',
        maxLineLength: 30,
        code: `g.V().has('name', 'marko')
     .out('knows')
     .has('age', gt(29))
     .values('name')`,
      },
      {
        verdict: 'good',
        maxLineLength: 30,
        code: `g.V().has('name', 'marko').
  out('knows').
  has('age', gt(29)).
  values('name')`,
      },
      {
        verdict: 'bad',
        maxLineLength: 40,
        code: `g.V()
  .hasLabel("person")
  .group()
    .by(values("name", "age").fold())
  .unfold()
  .filter(select(values)
          .count(local)
          .is(gt(1)))`,
      },
      {
        verdict: 'good',
        maxLineLength: 40,
        code: `g.V().hasLabel("person").
  group().
    by(values("name", "age").fold()).
  unfold().
  filter(select(values).
         count(local).
         is(gt(1)))`,
      },
    ],
  },
  {
    title: 'Put one argument per line when the arguments of a step span multiple lines',
    explanation: `When the arguments of a step don't fit on one line, put each argument on its own line, aligned one column after the opening parenthesis. The first example below packs several arguments on one line, so they don't align. The second breaks the line after each opening parenthesis, which spends lines without making the structure clearer.`,
    example: [
      {
        verdict: 'bad',
        maxLineLength: 50,
        code: `g.V().hasLabel("person").
  groupCount().
    by(values("age").
       choose(is(lt(28)), constant("young"),
              choose(is(lt(30)), constant("old"),
                     constant("very old"))))`,
      },
      {
        verdict: 'bad',
        maxLineLength: 50,
        code: `g.V().hasLabel("person").
  groupCount().
    by(
      values("age").
      choose(
        is(lt(28)),
        constant("young"),
        choose(
          is(lt(30)),
          constant("old"),
          constant("very old"))))`,
      },
      {
        verdict: 'good',
        maxLineLength: 50,
        code: `g.V().hasLabel("person").
  groupCount().
    by(values("age").
       choose(is(lt(28)),
              constant("young"),
              choose(is(lt(30)),
                     constant("old"),
                     constant("very old"))))`,
      },
    ],
  },
  {
    title: 'Place all trailing parentheses on a single line instead of distinct lines',
    explanation:
      'Aligning the end parenthesis with the step to which the start parenthesis belongs might make it easier to check that the number of parentheses is correct, but looks ugly and wastes a lot of space.',
    example: [
      {
        verdict: 'bad',
        maxLineLength: 50,
        code: `g.V().hasLabel("person").
  groupCount().
    by(values("age").
       choose(is(lt(28)),
              constant("young"),
              choose(is(lt(30)),
                     constant("old"),
                     constant("very old")
              )
       )
    )`,
      },
      {
        verdict: 'good',
        maxLineLength: 50,
        code: `g.V().hasLabel("person").
  groupCount().
    by(values("age").
       choose(is(lt(28)),
              constant("young"),
              choose(is(lt(30)),
                     constant("old"),
                     constant("very old"))))`,
      },
    ],
  },
  {
    title: 'Use // for single line comments. Place single line comments on a newline above the subject of the comment.',
    explanation: '',
    example: [
      {
        verdict: 'bad',
        maxLineLength: 80,
        code: `g.V().has('name', 'alice').out('bought'). // Find everything that Alice has bought
  in('bought').dedup().values('name') // Find everyone who has bought some of the same things as Alice`,
      },
      {
        verdict: 'good',
        maxLineLength: 80,
        code: `g.V().
  // Find everything that Alice has bought
  has('name', 'alice').
  out('bought').
  // Find everyone who has bought some of the same things as Alice
  in('bought').
  dedup().
  values('name')`,
      },
    ],
  },
  {
    title: 'In Groovy, Python and JavaScript, use one quote style.',
    explanation:
      'The Gherkin feature files and GremlinLang use double quotes, and the string-quotes lint rule can enforce either. Java, C# and Go strings are always double-quoted.',
    example: [
      {
        verdict: 'bad',
        maxLineLength: 80,
        code: `g.V().has('Movie', "name", 'It\\'s a wonderful life')`,
      },
      {
        verdict: 'good',
        maxLineLength: 80,
        code: `g.V().has("Movie", "name", "It's a wonderful life")`,
      },
      {
        verdict: 'good',
        maxLineLength: 80,
        code: `g.V().has('Movie', 'name', 'Vertigo')`,
      },
    ],
  },
  {
    title: 'Write idiomatic Gremlin code',
    explanation: `If there is a simpler way, do it the simpler way. Use the Gremlin methods for what they're worth.`,
    example: [
      {
        verdict: 'bad',
        maxLineLength: 80,
        code: `g.V().outE().inV()`,
      },
      {
        verdict: 'good',
        maxLineLength: 80,
        code: `g.V().out()`,
      },
      {
        verdict: 'bad',
        maxLineLength: 30,
        code: `g.V().has('name', 'alice').
  outE().hasLabel('bought').inV().
  values('name')`,
      },
      {
        verdict: 'good',
        maxLineLength: 30,
        code: `g.V().has('name', 'alice').
  out('bought').
  values('name')`,
      },
      {
        verdict: 'bad',
        maxLineLength: 80,
        code: `g.V().hasLabel('person').has('name', 'alice')`,
      },
      {
        verdict: 'good',
        maxLineLength: 80,
        code: `g.V().has('person', 'name', 'alice')`,
      },
    ],
  },
];
