// Licensed to the Apache Software Foundation (ASF) under one
// or more contributor license agreements. See the NOTICE file
// distributed with this work for additional information
// regarding copyright ownership. The ASF licenses this file
// to you under the Apache License, Version 2.0 (the
// "License"); you may not use this file except in compliance
// with the License. You may obtain a copy of the License at
//
//   http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing,
// software distributed under the License is distributed on an
// "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
// KIND, either express or implied. See the License for the
// specific language governing permissions and limitations
// under the License.

import '../structure/graph.dart';
import 'gremlin_lang.dart';
import 'gvalue.dart';
import 'traversal_strategy.dart';

const Object _predicateUnspecified = Object();

class Traversal {
  final Graph? graph;
  final TraversalStrategies? traversalStrategies;
  final GremlinLang gremlinLang;

  // Non-private so subclasses and strategies in other files can set them.
  Stream<dynamic>? resultsStream;
  Future<void>? _strategiesApplied;

  Traversal(this.graph, this.traversalStrategies, [GremlinLang? gremlinLang])
    : gremlinLang = gremlinLang ?? GremlinLang();

  GremlinLang getGremlinLang() => gremlinLang;

  /// Whether the traversal has been submitted. No step can be added to a
  /// submitted traversal.
  bool get isLocked => _strategiesApplied != null;

  Future<void> applyStrategies() {
    _strategiesApplied ??=
        traversalStrategies?.applyStrategies(this) ?? Future.value();
    return _strategiesApplied!;
  }

  Future<List<R>> toList<R>() async {
    await applyStrategies();
    final result = <R>[];
    await for (final item in resultsStream ?? const Stream.empty()) {
      if (item is Traverser) {
        for (int i = 0; i < item.bulk; i++) {
          result.add(item.object as R);
        }
      } else {
        result.add(item as R);
      }
    }
    return result;
  }

  Future<R?> next<R>() async {
    await applyStrategies();
    if (resultsStream == null) return null;
    // For one-off next(), collect into list then take first; streaming
    // callers should use toList() or iterate() for efficiency.
    final items = await toList<R>();
    return items.isEmpty ? null : items.first;
  }

  Future<void> iterate() async {
    if (!isLocked) gremlinLang.addStep('discard');
    await applyStrategies();
    await resultsStream?.drain<void>();
  }

  @override
  String toString() => gremlinLang.getGremlin();
}

class RemoteTraversal extends Traversal {
  RemoteTraversal(Stream<dynamic> stream) : super(null, null) {
    resultsStream = stream;
  }
}

class Traverser<R> {
  final R object;
  int bulk;

  Traverser(this.object, [int? bulk]) : bulk = bulk ?? 1;
}

// ---------------------------------------------------------------------------
// Predicate
// ---------------------------------------------------------------------------

class P {
  final String operator;
  final dynamic value;
  final dynamic _other;

  /// A predicate [operator] applied to [value]. [other] is the second operand
  /// of a two-operand predicate (`between`, `inside`, `outside`, `and`, `or`);
  /// leave it out for a one-operand predicate. An explicit `null` is an
  /// operand and is sent as `null`.
  const P(this.operator, this.value, [dynamic other = _predicateUnspecified])
    : _other = other;

  /// The second operand, or null when the predicate has none.
  dynamic get other => hasOther ? _other : null;

  /// Whether the predicate has a second operand, which may be `null`.
  bool get hasOther => !identical(_other, _predicateUnspecified);

  P and_(dynamic arg) => P('and', this, arg);
  P or_(dynamic arg) => P('or', this, arg);

  static P within([
    dynamic a = _predicateUnspecified,
    dynamic b = _predicateUnspecified,
    dynamic c = _predicateUnspecified,
    dynamic d = _predicateUnspecified,
    dynamic e = _predicateUnspecified,
    dynamic f = _predicateUnspecified,
  ]) => P('within', _normalizePredicateArgs([a, b, c, d, e, f]));
  static P without([
    dynamic a = _predicateUnspecified,
    dynamic b = _predicateUnspecified,
    dynamic c = _predicateUnspecified,
    dynamic d = _predicateUnspecified,
    dynamic e = _predicateUnspecified,
    dynamic f = _predicateUnspecified,
  ]) => P('without', _normalizePredicateArgs([a, b, c, d, e, f]));
  static P between(dynamic a, dynamic b) => P('between', a, b);
  static P eq(dynamic a) => P('eq', a);
  static P neq(dynamic a) => P('neq', a);
  static P gt(dynamic a) => P('gt', a);
  static P gte(dynamic a) => P('gte', a);
  static P lt(dynamic a) => P('lt', a);
  static P lte(dynamic a) => P('lte', a);
  static P inside(dynamic a, dynamic b) => P('inside', a, b);
  static P outside(dynamic a, dynamic b) => P('outside', a, b);
  static P not_(dynamic a) => P('not', a);
  static P typeOf(dynamic a) => P('typeOf', a);

  /// Two predicates are equal when they are of the same class and have the
  /// same operator and operands. Operands compare by type as well as value,
  /// as in Java, so `P.gt(1) != P.gt(1.0)`; list operands compare element by
  /// element.
  @override
  bool operator ==(Object o) =>
      o is P &&
      o.runtimeType == runtimeType &&
      o.operator == operator &&
      _operandEquals(o.value, value) &&
      _operandEquals(o._other, _other);

  @override
  int get hashCode => Object.hash(
    runtimeType,
    operator,
    _operandHash(value),
    _operandHash(_other),
  );

  @override
  String toString() {
    final name = operator.endsWith('_')
        ? operator.substring(0, operator.length - 1)
        : operator;
    if (!hasOther) return '$name($value)';
    return '$name($value, $other)';
  }
}

bool _operandEquals(dynamic a, dynamic b) {
  if (a is List && b is List) {
    if (a.length != b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (!_operandEquals(a[i], b[i])) return false;
    }
    return true;
  }
  return a.runtimeType == b.runtimeType && a == b;
}

int _operandHash(dynamic a) => a is List
    ? Object.hashAll(a.map(_operandHash))
    : Object.hash(a.runtimeType, a);

/// A text predicate. As in Java, a TextP is a [P], so it can be used wherever
/// a predicate is expected.
class TextP extends P {
  const TextP(
    super.operator,
    super.value, [
    super.other = _predicateUnspecified,
  ]);

  /// containing, notContaining, startingWith, notStartingWith, endingWith and
  /// notEndingWith take a String, a `GValue<String>` or an anonymous
  /// traversal, as Java's TextP does; regex and notRegex take a String or a
  /// `GValue<String>`. `null` is sent as `null`.
  static TextP containing(Object? value) =>
      TextP('containing', _textOperand('containing', value, traversal: true));
  static TextP notContaining(Object? value) => TextP(
    'notContaining',
    _textOperand('notContaining', value, traversal: true),
  );
  static TextP startingWith(Object? value) => TextP(
    'startingWith',
    _textOperand('startingWith', value, traversal: true),
  );
  static TextP notStartingWith(Object? value) => TextP(
    'notStartingWith',
    _textOperand('notStartingWith', value, traversal: true),
  );
  static TextP endingWith(Object? value) =>
      TextP('endingWith', _textOperand('endingWith', value, traversal: true));
  static TextP notEndingWith(Object? value) => TextP(
    'notEndingWith',
    _textOperand('notEndingWith', value, traversal: true),
  );
  static TextP regex(Object? value) =>
      TextP('regex', _textOperand('regex', value, traversal: false));
  static TextP notRegex(Object? value) =>
      TextP('notRegex', _textOperand('notRegex', value, traversal: false));

  @override
  String toString() {
    if (!hasOther) return "$operator('$value')";
    return "$operator('$value', '$other')";
  }
}

Object? _textOperand(
  String predicate,
  Object? value, {
  required bool traversal,
}) {
  if (value == null || value is String) return value;
  if (value is GValue && value.value is String) return value;
  if (traversal && value is Traversal) return value;
  throw ArgumentError.value(
    value,
    'value',
    'TextP.$predicate takes a String, a GValue<String>${traversal ? ' or an '
              'anonymous traversal' : ''}, not ${value is GValue ? 'a GValue of '
              '${value.value.runtimeType}' : value.runtimeType}',
  );
}

List<dynamic> _normalizePredicateArgs(List<dynamic> args) {
  final values = List<dynamic>.from(args);
  while (values.isNotEmpty && identical(values.last, _predicateUnspecified)) {
    values.removeLast();
  }
  if (values.length == 1 && values.first is List) {
    return values.first as List<dynamic>;
  }
  return values;
}

// ---------------------------------------------------------------------------
// CardinalityValue
// ---------------------------------------------------------------------------

/// A value with the cardinality it is written with, as `Cardinality.single(v)`
/// builds it.
class CardinalityValue {
  final Cardinality cardinality;
  final dynamic value;

  const CardinalityValue(this.cardinality, this.value);
}

// ---------------------------------------------------------------------------
// Numeric wrappers (match JS driver typed values)
// ---------------------------------------------------------------------------

class GInt {
  final int value;
  const GInt(this.value);

  @override
  bool operator ==(Object other) => other is GInt && other.value == value;

  @override
  int get hashCode => Object.hash(GInt, value);
}

class GLong {
  final int value;
  const GLong(this.value);

  @override
  bool operator ==(Object other) => other is GLong && other.value == value;

  @override
  int get hashCode => Object.hash(GLong, value);
}

class GFloat {
  final double value;
  const GFloat(this.value);

  @override
  bool operator ==(Object other) => other is GFloat && other.value == value;

  @override
  int get hashCode => Object.hash(GFloat, value);
}

class GDouble {
  final double value;
  const GDouble(this.value);

  @override
  bool operator ==(Object other) => other is GDouble && other.value == value;

  @override
  int get hashCode => Object.hash(GDouble, value);
}

class GShort {
  final int value;
  const GShort(this.value);

  @override
  bool operator ==(Object other) => other is GShort && other.value == value;

  @override
  int get hashCode => Object.hash(GShort, value);
}

class GByte {
  final int value;
  const GByte(this.value);

  @override
  bool operator ==(Object other) => other is GByte && other.value == value;

  @override
  int get hashCode => Object.hash(GByte, value);
}

/// Wraps a single Unicode code point so it serialises as GraphBinary `char`
/// (type 0x80) rather than as a `string`. GremlinLang renders it as a char
/// literal such as `'a'c`, which holds one Java `char`: a code point outside
/// 0x0000-0xFFFF, or a surrogate (0xD800-0xDFFF), throws an [ArgumentError]
/// when the step is added.
class GChar {
  final int codePoint;
  const GChar(this.codePoint);

  @override
  bool operator ==(Object other) =>
      other is GChar && other.codePoint == codePoint;

  @override
  int get hashCode => Object.hash(GChar, codePoint);

  String toStr() => String.fromCharCode(codePoint);

  @override
  String toString() => toStr();
}

/// A Gremlin `BigDecimal`: the value is `unscaled * 10^-scale`, as in Java's
/// `BigDecimal`, so `GDecimal(2, BigInt.from(5))` is `0.05`.
class GDecimal {
  final int scale;
  final BigInt unscaled;
  const GDecimal(this.scale, this.unscaled);

  /// Two decimals are equal when they have the same scale and unscaled value,
  /// as Java's `BigDecimal.equals` does, so `1.0` and `1.00` differ.
  @override
  bool operator ==(Object other) =>
      other is GDecimal && other.scale == scale && other.unscaled == unscaled;

  @override
  int get hashCode => Object.hash(GDecimal, scale, unscaled);

  static final _decimal = RegExp(
    r'^[+-]?(?:(\d+)(?:\.(\d*))?|\.(\d+))(?:[eE]([+-]?\d+))?$',
  );

  /// Parses a decimal such as `123.45`, `-0.05`, `.5` or `12E2` the way Java's
  /// `new BigDecimal(String)` does: [scale] is the number of fraction digits
  /// minus the exponent, so `0.00` keeps scale 2 and `12E2` has scale -2.
  /// Throws a [FormatException] for any other string.
  static GDecimal parse(String source) {
    final match = _decimal.firstMatch(source);
    if (match == null) {
      throw FormatException('Invalid decimal', source);
    }
    final integer = match.group(1) ?? '';
    final fraction = match.group(2) ?? match.group(3) ?? '';
    final exponent = match.group(4) == null ? 0 : int.tryParse(match.group(4)!);
    final scale = exponent == null ? null : fraction.length - exponent;
    if (scale == null || scale < -2147483648 || scale > 2147483647) {
      throw FormatException('Decimal exponent out of range', source);
    }
    final sign = source.startsWith('-') ? '-' : '';
    return GDecimal(scale, BigInt.parse('$sign$integer$fraction'));
  }

  double toDouble() => unscaled.toDouble() / _pow10(scale);

  static double _pow10(int n) {
    double r = 1.0;
    for (var i = 0; i < n; i++) {
      r *= 10.0;
    }
    return r;
  }

  @override
  String toString() => 'GDecimal($unscaled e-$scale)';
}

// ---------------------------------------------------------------------------
// Tokens
// ---------------------------------------------------------------------------

/// A Gremlin token: an enum value that renders and serializes as
/// `typeName.gremlinName`, the name Java gives it.
abstract interface class GremlinEnum {
  /// The Java enum name, such as `Direction`.
  String get typeName;

  /// The Java constant name, such as `OUT`.
  String get gremlinName;
}

/// The barrier consumers of `barrier()`.
enum Barrier implements GremlinEnum {
  normSack('normSack');

  const Barrier(this.gremlinName);

  @override
  final String gremlinName;

  @override
  String get typeName => 'Barrier';

  @override
  String toString() => '$typeName.$gremlinName';
}

/// The cardinality of a vertex property. Call a value to give a property value the cardinality it is
/// written with: `Cardinality.single(v)`.
enum Cardinality implements GremlinEnum {
  list('list'),
  set('set'),
  single('single');

  const Cardinality(this.gremlinName);

  @override
  final String gremlinName;

  @override
  String get typeName => 'Cardinality';

  /// The [value] with this cardinality, rendered as `Cardinality.single(v)`.
  CardinalityValue call(dynamic value) => CardinalityValue(this, value);

  @override
  String toString() => '$typeName.$gremlinName';
}

/// The columns of a map entry or path. `values_` takes the underscore because an enum cannot declare a
/// member named `values`.
enum Column implements GremlinEnum {
  keys('keys'),
  values_('values');

  const Column(this.gremlinName);

  @override
  final String gremlinName;

  @override
  String get typeName => 'Column';

  @override
  String toString() => '$typeName.$gremlinName';
}

/// The direction of an edge. [from] and [to] are the same values as [out] and [in_], as in Java, so
/// `Direction.from` renders `Direction.OUT`.
enum Direction implements GremlinEnum {
  out('OUT'),
  in_('IN'),
  both('BOTH');

  const Direction(this.gremlinName);

  @override
  final String gremlinName;

  @override
  String get typeName => 'Direction';

  /// The same value as [out].
  static const from = out;

  /// The same value as [in_].
  static const to = in_;

  @override
  String toString() => '$typeName.$gremlinName';
}

/// The date units of `dateAdd()` and `dateDiff()`.
enum DT implements GremlinEnum {
  second('second'),
  minute('minute'),
  hour('hour'),
  day('day');

  const DT(this.gremlinName);

  @override
  final String gremlinName;

  @override
  String get typeName => 'DT';

  @override
  String toString() => '$typeName.$gremlinName';
}

/// The Gremlin types of `asNumber()` and `P.typeOf()`. A member renders as Java's upper case name:
/// `GType.int` renders `GType.INT`.
enum GType implements GremlinEnum {
  bigDecimal('BIGDECIMAL'),
  bigInt('BIGINT'),
  binary('BINARY'),
  boolean('BOOLEAN'),
  byte('BYTE'),
  char('CHAR'),
  datetime('DATETIME'),
  double('DOUBLE'),
  duration('DURATION'),
  edge('EDGE'),
  float('FLOAT'),
  graph('GRAPH'),
  int('INT'),
  list('LIST'),
  long('LONG'),
  map('MAP'),
  null_('NULL'),
  number('NUMBER'),
  path('PATH'),
  property('PROPERTY'),
  set('SET'),
  short('SHORT'),
  string('STRING'),
  tree('TREE'),
  uuid('UUID'),
  vertex('VERTEX'),
  vproperty('VPROPERTY');

  const GType(this.gremlinName);

  @override
  final String gremlinName;

  @override
  String get typeName => 'GType';

  @override
  String toString() => '$typeName.$gremlinName';
}

/// The option keys of `mergeV()` and `mergeE()`.
enum Merge implements GremlinEnum {
  onCreate('onCreate'),
  onMatch('onMatch'),
  outV('outV'),
  inV('inV');

  const Merge(this.gremlinName);

  @override
  final String gremlinName;

  @override
  String get typeName => 'Merge';

  @override
  String toString() => '$typeName.$gremlinName';
}

/// The operators of `sack()` and `fold()`.
enum Operator implements GremlinEnum {
  addAll('addAll'),
  and('and'),
  assign('assign'),
  div('div'),
  max('max'),
  min('min'),
  minus('minus'),
  mult('mult'),
  or('or'),
  sum('sum'),
  sumLong('sumLong');

  const Operator(this.gremlinName);

  @override
  final String gremlinName;

  @override
  String get typeName => 'Operator';

  @override
  String toString() => '$typeName.$gremlinName';
}

/// The orders of `order().by()`.
enum Order implements GremlinEnum {
  asc('asc'),
  desc('desc'),
  shuffle('shuffle');

  const Order(this.gremlinName);

  @override
  final String gremlinName;

  @override
  String get typeName => 'Order';

  @override
  String toString() => '$typeName.$gremlinName';
}

/// The special option keys of `choose()`.
enum Pick implements GremlinEnum {
  any('any'),
  none('none'),
  unproductive('unproductive');

  const Pick(this.gremlinName);

  @override
  final String gremlinName;

  @override
  String get typeName => 'Pick';

  @override
  String toString() => '$typeName.$gremlinName';
}

/// Which of several values with one label `select()` takes.
enum Pop implements GremlinEnum {
  all('all'),
  first('first'),
  last('last'),
  mixed('mixed');

  const Pop(this.gremlinName);

  @override
  final String gremlinName;

  @override
  String get typeName => 'Pop';

  @override
  String toString() => '$typeName.$gremlinName';
}

/// Whether a step applies to the traversal stream or to each object.
enum Scope implements GremlinEnum {
  global('global'),
  local('local');

  const Scope(this.gremlinName);

  @override
  final String gremlinName;

  @override
  String get typeName => 'Scope';

  @override
  String toString() => '$typeName.$gremlinName';
}

/// The element tokens.
enum T implements GremlinEnum {
  id('id'),
  key('key'),
  label('label'),
  value('value');

  const T(this.gremlinName);

  @override
  final String gremlinName;

  @override
  String get typeName => 'T';

  @override
  String toString() => '$typeName.$gremlinName';
}

/// The keys and values of the `with_()` options of `valueMap()`, `index()`,
/// `match()` and the multi-label steps.
abstract final class WithOptions {
  static const tokens = '~tinkerpop.valueMap.tokens';
  static const none = 0;
  static const ids = 1;
  static const labels = 2;
  static const keys = 4;
  static const values = 8;
  static const all = 15;
  static const indexer = '~tinkerpop.index.indexer';
  static const list = 0;
  static const map = 1;
  static const queryLanguage = 'queryLanguage';
  static const multiLabelKey = 'multilabel';
  static const singleLabelKey = 'singlelabel';
}

/// The keys and values of the `with_()` options of `io()`.
abstract final class IO {
  static const reader = '~tinkerpop.io.reader';
  static const writer = '~tinkerpop.io.writer';
  static const registry = '~tinkerpop.io.registry';
  static const gryo = 'gryo';
  static const graphson = 'graphson';
  static const graphml = 'graphml';
}
