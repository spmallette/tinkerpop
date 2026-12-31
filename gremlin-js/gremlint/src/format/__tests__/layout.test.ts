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

import { FlavorName, readGremlin } from 'gremlin/language/flavor';
import { layoutQuery, LayoutOptions } from '../build.js';
import { FLAVOR_LAYOUTS } from '../flavorLayout.js';

const lay = (flavor: FlavorName, text: string, options: Partial<LayoutOptions> = {}): string => {
  const read = readGremlin(text, flavor);
  if (!read.ok) throw new Error(`${flavor} did not read ${text}: ${read.error.message}`);
  return layoutQuery(read.tree, {
    maxLineLength: 80,
    indentation: 0,
    shouldPlaceDotsAfterLineBreaks: false,
    ...options,
  });
};

const lines = (...l: string[]) => l.join('\n');

describe('layoutQuery', () => {
  describe('a group that fits prints flat', () => {
    test('with a space after commas and keyed colons only', () => {
      expect(lay('groovy', "g.V().has('a',1).inject([a:1,b:[:]], [ ], 1 as int)")).toBe(
        "g.V().has('a', 1).inject([a: 1, b: [:]], [], 1 as int)",
      );
    });

    test('with Python keyword arguments tight', () => {
      expect(lay('python', "g.V().has('a', x = 1).inject({'a':1}, [1,2], {1, 2})")).toBe(
        "g.V().has('a', x=1).inject({'a': 1}, [1, 2], {1, 2})",
      );
    });

    test('with JavaScript object literals tight, one space after new and await, and the semicolon kept', () => {
      expect(lay('javascript', 'await g.withStrategies(new SeedStrategy({ seed : 1 })).V().toList() ;')).toBe(
        'await g.withStrategies(new SeedStrategy({seed: 1})).V().toList();',
      );
    });

    test('with C# initializers padded inside their braces', () => {
      expect(
        lay(
          'dotnet',
          'g.Inject(new List<object>{1,2}, new List<object> {}, new Dictionary<object, object> {{"a", 1}})',
          {
            maxLineLength: 120,
          },
        ),
      ).toBe('g.Inject(new List<object>{ 1, 2 }, new List<object> { }, new Dictionary<object, object> { { "a", 1 } })');
    });

    test('with Go composite literals tight', () => {
      expect(lay('go', 'g.Inject([]interface{}{1,2}, map[interface{}]interface{}{"a":1})')).toBe(
        'g.Inject([]interface{}{1, 2}, map[interface{}]interface{}{"a": 1})',
      );
    });

    test('with the input parentheses of a Python query dropped', () => {
      expect(lay('python', "(g.V().has('name', 'marko'))")).toBe("g.V().has('name', 'marko')");
    });
  });

  describe('a query chain that does not fit breaks after every step group', () => {
    test('in every flavor, with the modulators of each spelling kept with their step', () => {
      expect(lay('groovy', "g.V().as('a').out().as('b').select('a', 'b')", { maxLineLength: 20 })).toBe(
        lines("g.V().as('a').", "  out().as('b').", "  select('a', 'b')"),
      );
      expect(lay('python', "g.V().as_('a').out().as_('b').select('a', 'b')", { maxLineLength: 20 })).toBe(
        lines("(g.V().as_('a').", "  out().as_('b').", "  select('a', 'b'))"),
      );
      expect(lay('dotnet', 'g.V().As("a").Out().As("b").Select<object>("a", "b")', { maxLineLength: 28 })).toBe(
        lines('g.V().As("a").', '  Out().As("b").', '  Select<object>("a", "b")'),
      );
      expect(lay('go', 'g.V().As("a").Out().As("b").Select("a", "b")', { maxLineLength: 20 })).toBe(
        lines('g.V().As("a").', '  Out().As("b").', '  Select("a", "b")'),
      );
    });

    test('and keeps uncalled enum and predicate links inside their step', () => {
      expect(
        lay('go', 'g.V().Has("age", gremlingo.P.Gt(1)).Order().By("age", gremlingo.Order.Desc)', { maxLineLength: 42 }),
      ).toBe(lines('g.V().Has("age", gremlingo.P.Gt(1)).', '  Order().By("age", gremlingo.Order.Desc)'));
    });

    test('and keeps a sugar link as one unit', () => {
      expect(lay('groovy', 'g.V.out.name.inject(1)', { maxLineLength: 10 })).toBe(
        lines('g.V.out.', '  name.', '  inject(1)'),
      );
    });
  });

  describe('the first line', () => {
    test('holds the source, the spawn and the first step group', () => {
      expect(lay('groovy', "g.V().has('abc').out().in()", { maxLineLength: 20 })).toBe(
        lines("g.V().has('abc').", '  out().', '  in()'),
      );
    });

    test('ends at the spawn when the first step group has modulators', () => {
      expect(lay('groovy', "g.V().group().by('a').by('b')", { maxLineLength: 25 })).toBe(
        lines('g.V().', "  group().by('a').by('b')"),
      );
      expect(lay('groovy', "g.V().group().by('a').by('b')", { maxLineLength: 24 })).toBe(
        lines('g.V().', '  group().', "    by('a').", "    by('b')"),
      );
    });

    test('ends at the spawn when the spawn has modulators', () => {
      expect(lay('python', "g.V(1).as_('a').out().as_('b')", { maxLineLength: 17 })).toBe(
        lines("(g.V(1).as_('a').", "  out().as_('b'))"),
      );
    });

    test('breaks before the spawn when its source methods do not fit beside it', () => {
      expect(lay('groovy', "g.withSideEffect('a', 1).withBulk(false).V().out()", { maxLineLength: 30 })).toBe(
        lines("g.withSideEffect('a', 1).", '  withBulk(false).', '  V().out()'),
      );
    });
  });

  describe('indentation of step lines and modulators', () => {
    test('puts step lines 2 deeper than the first line and modulators 2 deeper than their step', () => {
      expect(lay('dotnet', 'g.V().Out().Group().By("name").By(__.Count())', { maxLineLength: 20 })).toBe(
        lines('g.V().Out().', '  Group().', '    By("name").', '    By(__.Count())'),
      );
    });

    test("puts the spawn's own modulators 4 deep", () => {
      expect(
        lay('groovy', 'g.mergeV([a:1]).option(onCreate, [b:2]).option(onMatch, [c:3]).values("x")', {
          maxLineLength: 30,
        }),
      ).toBe(
        lines('g.mergeV([a: 1]).', '    option(onCreate, [b: 2]).', '    option(onMatch, [c: 3]).', '  values("x")'),
      );
    });

    test('counts the indentation option against the width', () => {
      expect(lay('groovy', "g.V().has('abc').out()", { maxLineLength: 23, indentation: 2 })).toBe(
        lines("  g.V().has('abc').", '    out()'),
      );
      expect(lay('groovy', "g.V().has('abc').out()", { maxLineLength: 24, indentation: 2 })).toBe(
        "  g.V().has('abc').out()",
      );
    });
  });

  describe('a nested chain that breaks', () => {
    test('aligns its continuation lines with its first token, with its modulators 2 deeper', () => {
      expect(lay('javascript', "g.V().where(__.as('a').out().as('b')).toList()", { maxLineLength: 20 })).toBe(
        lines("g.V().where(__.as('a').", '            out().', "              as('b')).", '  toList()'),
      );
    });

    test('makes a bare step at its head a step group of its own', () => {
      expect(lay('groovy', 'g.V().filter(select(values).count(local))', { maxLineLength: 30 })).toBe(
        lines('g.V().filter(select(values).', '             count(local))'),
      );
    });

    test('aligns with the qualified anonymous root in Go', () => {
      expect(lay('go', 'g.V().Where(gremlingo.T__.Out().Count())', { maxLineLength: 36 })).toBe(
        lines('g.V().Where(gremlingo.T__.Out().', '            Count())'),
      );
    });
  });

  describe('an argument list, collection or initializer that does not fit', () => {
    test('prints one item per line after the opening bracket, with the closing bracket on the last line', () => {
      expect(lay('groovy', "g.V().has('name',['marko','josh','vadas']).out()", { maxLineLength: 30 })).toBe(
        lines("g.V().has('name',", "          ['marko',", "           'josh',", "           'vadas']).", '  out()'),
      );
    });

    test('in a C# initializer aligns the items after the opening brace and its space', () => {
      expect(lay('dotnet', 'g.Inject(new List<object> { "marko", "josh" })', { maxLineLength: 30 })).toBe(
        lines('g.Inject(new List<object> { "marko",', '                            "josh" })'),
      );
    });

    test('in Python breaks only inside its brackets and needs no wrapper', () => {
      expect(lay('python', "g.V().has('name', 'marko')", { maxLineLength: 20 })).toBe(
        lines("g.V().has('name',", "          'marko')"),
      );
    });
  });

  describe('a trailing comma', () => {
    test('is dropped in every list', () => {
      expect(lay('groovy', "g.V().has('name', 'marko',).inject([1, 2,])")).toBe(
        "g.V().has('name', 'marko').inject([1, 2])",
      );
      expect(lay('go', 'g.V().Has("name", "marko",)')).toBe('g.V().Has("name", "marko")');
      expect(lay('python', "g.V().has('name', 'marko',)")).toBe("g.V().has('name', 'marko')");
    });
  });

  describe('dot position', () => {
    test('is trailing by default', () => {
      expect(lay('groovy', 'g.V().out().in()', { maxLineLength: 10 })).toBe(lines('g.V().out().', '  in()'));
    });

    test('is leading when asked for', () => {
      expect(lay('groovy', 'g.V().out().in()', { maxLineLength: 10, shouldPlaceDotsAfterLineBreaks: true })).toBe(
        lines('g.V().out()', '  .in()'),
      );
      expect(lay('python', 'g.V().out().in_()', { maxLineLength: 10, shouldPlaceDotsAfterLineBreaks: true })).toBe(
        lines('(g.V().out()', '  .in_())'),
      );
    });

    test('stays trailing in Go', () => {
      expect(lay('go', 'g.V().Out().In()', { maxLineLength: 10, shouldPlaceDotsAfterLineBreaks: true })).toBe(
        lines('g.V().Out().', '  In()'),
      );
    });
  });

  describe('no break between a name and what follows it', () => {
    test('at width 0 breaks only at the dots', () => {
      expect(lay('groovy', "g.V().has('a').out()", { maxLineLength: 0 })).toBe(lines("g.V().has('a').", '  out()'));
      expect(lay('groovy', 'g.V()', { maxLineLength: 0 })).toBe('g.V()');
    });

    test('keeps a Groovy closure against its name', () => {
      expect(lay('groovy', 'g.V().out().map {it.get()}', { maxLineLength: 10 })).toBe(
        lines('g.V().out().', '  map{it.get()}'),
      );
    });

    test('keeps Java type witnesses and C# type arguments against the name', () => {
      expect(lay('java', 'g.V().<Integer>map(x -> 1).toList();')).toBe('g.V().<Integer>map(x -> 1).toList();');
      expect(lay('dotnet', 'g.V().Values<int>("age")')).toBe('g.V().Values<int>("age")');
    });
  });

  describe('width', () => {
    test('counts the quotes of a string once', () => {
      expect(lay('groovy', "g.V().has('abc').out()", { maxLineLength: 22 })).toBe("g.V().has('abc').out()");
      expect(lay('groovy', "g.V().has('abc').out()", { maxLineLength: 21 })).toBe(
        lines("g.V().has('abc').", '  out()'),
      );
    });

    test('counts UTF-16 code units', () => {
      expect(lay('groovy', "g.V().has('😀').out()", { maxLineLength: 21 })).toBe("g.V().has('😀').out()");
      expect(lay('groovy', "g.V().has('😀').out()", { maxLineLength: 20 })).toBe(lines("g.V().has('😀').", '  out()'));
    });
  });

  describe('nodes the formatter does not lay out', () => {
    test('keep one space where the input had any and none where it had none', () => {
      expect(lay('java', 'g.V().has("a", (long) 1).has("b", (long)2).has("c", -  3);')).toBe(
        'g.V().has("a", (long) 1).has("b", (long)2).has("c", - 3);',
      );
      expect(lay('go', 'g.Inject(map[interface{}]interface{}{"a": 1})')).toBe(
        'g.Inject(map[interface{}]interface{}{"a": 1})',
      );
      expect(lay('groovy', "g.V().has('a', 1  as  int)")).toBe("g.V().has('a', 1 as int)");
    });

    test('print an opaque body as written', () => {
      expect(lay('python', "g.V().map(lambda:  'a').out()")).toBe("g.V().map(lambda:  'a').out()");
    });

    test('print sugar as written, breaking only at the dots around it', () => {
      expect(lay('groovy', "g.V().where(__.out('a')  |  __.out('b'))")).toBe(
        "g.V().where(__.out('a')  |  __.out('b'))",
      );
      expect(lay('groovy', "g.V().where(__.out('a')  &  __.out('b'))", { maxLineLength: 10 })).toBe(
        "g.V().where(__.out('a')  &  __.out('b'))",
      );
      expect(lay('groovy', "g.V().values('age')[ 0  ..  2 ].count()", { maxLineLength: 10 })).toBe(
        lines("g.V().values('age')[ 0  ..  2 ].", '  count()'),
      );
      expect(lay('python', 'g.V().both()[1 :  3].to_list()')).toBe('g.V().both()[1 :  3].to_list()');
      expect(lay('groovy', "g.V().out('a').age( ).count()", { maxLineLength: 10 })).toBe(
        lines("g.V().out('a').", '  age( ).', '  count()'),
      );
    });

    test('print a host call as written', () => {
      expect(lay('groovy', 'g.inject(Geometry.fromWkt( "POINT(1 2)" ))', { maxLineLength: 10 })).toBe(
        'g.inject(Geometry.fromWkt( "POINT(1 2)" ))',
      );
      expect(lay('python', 'g.inject(uuid.uuid4( ))')).toBe('g.inject(uuid.uuid4( ))');
      expect(lay('go', 'g.V().Where(Out( "a" ))')).toBe('g.V().Where(Out( "a" ))');
    });
  });

  describe('line breaks', () => {
    test('use the first line break of the input', () => {
      expect(lay('groovy', "g.V().\r\nhas('abc').out()", { maxLineLength: 10 })).toBe("g.V().has('abc').\r\n  out()");
    });
  });

  describe('worked example at width 40', () => {
    test('java', () => {
      expect(
        lay(
          'java',
          'g.V().hasLabel("person").group().by("name").by(__.outE().values("weight").sum()).order(Scope.local).by(Column.values)',
          { maxLineLength: 40 },
        ),
      ).toBe(
        lines(
          'g.V().hasLabel("person").',
          '  group().',
          '    by("name").',
          '    by(__.outE().',
          '       values("weight").',
          '       sum()).',
          '  order(Scope.local).by(Column.values)',
        ),
      );
    });

    test('python', () => {
      expect(
        lay(
          'python',
          "g.V().has_label('person').group().by('name').by(__.out_e().values('weight').sum_()).order(Scope.local).by(Column.values)",
          { maxLineLength: 40 },
        ),
      ).toBe(
        lines(
          "(g.V().has_label('person').",
          '  group().',
          "    by('name').",
          '    by(__.out_e().',
          "       values('weight').",
          '       sum_()).',
          '  order(Scope.local).by(Column.values))',
        ),
      );
    });

    test('go', () => {
      expect(
        lay(
          'go',
          'g.V().HasLabel("person").Group().By("name").By(gremlingo.T__.OutE().Values("weight").Sum()).Order(gremlingo.Scope.Local).By(gremlingo.Column.Values)',
          { maxLineLength: 40 },
        ),
      ).toBe(
        lines(
          'g.V().HasLabel("person").',
          '  Group().',
          '    By("name").',
          '    By(gremlingo.T__.OutE().',
          '       Values("weight").',
          '       Sum()).',
          '  Order(gremlingo.Scope.Local).',
          '    By(gremlingo.Column.Values)',
        ),
      );
    });
  });
});

describe('FLAVOR_LAYOUTS', () => {
  test('allows leading dots in every flavor but Go', () => {
    expect(FLAVOR_LAYOUTS.go.dots).toEqual(['trailing']);
    for (const flavor of ['canonical', 'groovy', 'java', 'python', 'javascript', 'dotnet'] as const) {
      expect(FLAVOR_LAYOUTS[flavor].dots).toEqual(['trailing', 'leading']);
    }
  });

  test('wraps only Python in parentheses and pads only C# initializers', () => {
    expect(FLAVOR_LAYOUTS.python.wrapper).toBe('parens-on-root-break');
    expect(FLAVOR_LAYOUTS.go.wrapper).toBe('none');
    expect(FLAVOR_LAYOUTS.dotnet.paddedInitializer).toBe(true);
    expect(FLAVOR_LAYOUTS.java.paddedInitializer).toBe(false);
  });

  test('gives Python a tight keyword = and two spaces before a line comment, and Go a comma before a lone bracket', () => {
    expect(FLAVOR_LAYOUTS.python.keyedEquals).toBe('=');
    expect(FLAVOR_LAYOUTS.python.lineCommentGap).toBe('  ');
    expect(FLAVOR_LAYOUTS.groovy.lineCommentGap).toBe(' ');
    expect(FLAVOR_LAYOUTS.go.commaBeforeLoneBracket).toBe(true);
    expect(FLAVOR_LAYOUTS.groovy.commaBeforeLoneBracket).toBe(false);
  });
});
