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

import com.sun.source.util.JavacTask;

import javax.tools.Diagnostic;
import javax.tools.DiagnosticCollector;
import javax.tools.JavaCompiler;
import javax.tools.JavaFileObject;
import javax.tools.SimpleJavaFileObject;
import javax.tools.ToolProvider;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Parses each formatted java output with javac as the initializer of a local variable and reports every output javac
 * reports a syntax error for. A translations.json entry listed in known-rejections.json is a known corpus rejection
 * when both its output and its input are rejected; it is reported with the parser's message and does not fail the
 * run. Any other rejected output fails the run, and so does a listed entry whose input or output parses or that is no
 * longer in the corpus. Usage: {@code java Check.java <java.json> <known-rejections.json>}
 */
public class Check {

    private static final String FLAVOR = "java";

    public static void main(final String[] args) throws Exception {
        final List<?> results = (List<?>) new Json(Files.readString(Path.of(args[0]), StandardCharsets.UTF_8)).value();
        final Map<String, String> known = new LinkedHashMap<>();
        for (final Object item : (List<?>) new Json(Files.readString(Path.of(args[1]), StandardCharsets.UTF_8)).value()) {
            final Map<?, ?> k = (Map<?, ?>) item;
            if (FLAVOR.equals(k.get("flavor"))) known.put(key(k), (String) k.get("reason"));
        }
        final JavaCompiler compiler = ToolProvider.getSystemJavaCompiler();
        final List<String> failures = new ArrayList<>();
        final List<String> rejections = new ArrayList<>();
        final Set<String> present = new HashSet<>();
        for (final Object item : results) {
            final Map<?, ?> result = (Map<?, ?>) item;
            final String output = (String) result.get("output");
            final String label = result.get("id") + " " + Json.write(result.get("options"));
            final String entry = key(result);
            present.add(entry);
            if (output == null) {
                failures.add("failed: " + label + "\n  format returned no text");
                continue;
            }
            final String message = parse(compiler, output);
            if (!known.containsKey(entry)) {
                if (message != null) failures.add("failed: " + label + "\n" + output + "\n  " + message);
            } else if (message == null) {
                failures.add("failed: " + label + " is listed in known-rejections.json, but its output parses");
            } else if (parse(compiler, (String) result.get("input")) == null) {
                failures.add("failed: " + label + "\n" + output + "\n  " + message +
                        "\n  listed in known-rejections.json, but its input parses");
            } else {
                rejections.add("known corpus rejection: " + label + "\n  " + message + "\n  " + known.get(entry));
            }
        }
        for (final String entry : known.keySet()) {
            if (!present.contains(entry))
                failures.add("failed: translations.json " + FLAVOR + " " + entry +
                        " is listed in known-rejections.json, but is no longer in the corpus");
        }
        System.out.println(FLAVOR + ": " + results.size() + " outputs, " + failures.size() + " failed, " +
                rejections.size() + " known-rejected");
        failures.forEach(System.out::println);
        rejections.forEach(System.out::println);
        if (!failures.isEmpty()) System.exit(1);
    }

    /** The translations.json entry of a result or a record, written as {@code [scenario] #index}. */
    private static String key(final Map<?, ?> m) {
        final Object index = m.get("index");
        return "[" + m.get("scenario") + "] #" + (index == null ? "null" : String.valueOf(((Double) index).intValue()));
    }

    /** Returns the first error javac reports for the output, or null when it parses. */
    private static String parse(final JavaCompiler compiler, final String output) throws Exception {
        final String body = output.replaceFirst(";\\s*$", "");
        final String source = "class Q { void q() throws Exception { Object q = " + body + "\n; } }\n";
        final JavaFileObject file = new SimpleJavaFileObject(URI.create("string:///Q.java"), JavaFileObject.Kind.SOURCE) {
            @Override
            public CharSequence getCharContent(final boolean ignoreEncodingErrors) {
                return source;
            }
        };
        final DiagnosticCollector<JavaFileObject> diagnostics = new DiagnosticCollector<>();
        final JavacTask task = (JavacTask) compiler.getTask(null, null, diagnostics, List.of("-proc:none"), null, List.of(file));
        task.parse();
        for (final Diagnostic<? extends JavaFileObject> d : diagnostics.getDiagnostics()) {
            if (d.getKind() == Diagnostic.Kind.ERROR) return "line " + d.getLineNumber() + ": " + d.getMessage(null);
        }
        return null;
    }

    /** Just enough JSON to read the formatted outputs: objects, arrays, strings, numbers, booleans and null. */
    private static final class Json {
        private final String text;
        private int at;

        Json(final String text) {
            this.text = text;
        }

        Object value() {
            skip();
            final char c = text.charAt(at);
            switch (c) {
                case '{': {
                    final Map<String, Object> map = new LinkedHashMap<>();
                    at++;
                    skip();
                    if (text.charAt(at) == '}') { at++; return map; }
                    while (true) {
                        skip();
                        final String key = (String) value();
                        skip();
                        expect(':');
                        map.put(key, value());
                        skip();
                        if (text.charAt(at++) == '}') return map;
                    }
                }
                case '[': {
                    final List<Object> list = new ArrayList<>();
                    at++;
                    skip();
                    if (text.charAt(at) == ']') { at++; return list; }
                    while (true) {
                        list.add(value());
                        skip();
                        if (text.charAt(at++) == ']') return list;
                    }
                }
                case '"': {
                    final StringBuilder sb = new StringBuilder();
                    at++;
                    while (true) {
                        final char ch = text.charAt(at++);
                        if (ch == '"') return sb.toString();
                        if (ch != '\\') { sb.append(ch); continue; }
                        final char esc = text.charAt(at++);
                        switch (esc) {
                            case 'b': sb.append('\b'); break;
                            case 'f': sb.append('\f'); break;
                            case 'n': sb.append('\n'); break;
                            case 'r': sb.append('\r'); break;
                            case 't': sb.append('\t'); break;
                            case 'u': sb.append((char) Integer.parseInt(text.substring(at, at + 4), 16)); at += 4; break;
                            default: sb.append(esc);
                        }
                    }
                }
                default: {
                    final int start = at;
                    while (at < text.length() && ",}] \t\r\n".indexOf(text.charAt(at)) < 0) at++;
                    final String word = text.substring(start, at);
                    if (word.equals("null")) return null;
                    if (word.equals("true")) return Boolean.TRUE;
                    if (word.equals("false")) return Boolean.FALSE;
                    return Double.valueOf(word);
                }
            }
        }

        private void skip() {
            while (at < text.length() && Character.isWhitespace(text.charAt(at))) at++;
        }

        private void expect(final char c) {
            if (text.charAt(at++) != c) throw new IllegalArgumentException("expected " + c + " at " + (at - 1));
        }

        static String write(final Object value) {
            if (value instanceof Map) {
                final StringBuilder sb = new StringBuilder("{");
                for (final Map.Entry<?, ?> e : ((Map<?, ?>) value).entrySet()) {
                    if (sb.length() > 1) sb.append(',');
                    sb.append('"').append(e.getKey()).append("\":").append(write(e.getValue()));
                }
                return sb.append('}').toString();
            }
            if (value instanceof Double && ((Double) value) % 1 == 0) return String.valueOf(((Double) value).longValue());
            if (value instanceof String) return '"' + (String) value + '"';
            return String.valueOf(value);
        }
    }
}
