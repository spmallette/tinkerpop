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
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Parses each formatted java output with javac as the initializer of a local variable and reports every output javac
 * reports a syntax error for. An output whose input javac rejects as well is listed as skipped, not failed, since
 * formatting cannot make an invalid query valid. Usage: {@code java Check.java <java.json>}
 */
public class Check {

    public static void main(final String[] args) throws Exception {
        final String json = Files.readString(Path.of(args[0]), StandardCharsets.UTF_8);
        final List<?> results = (List<?>) new Json(json).value();
        final JavaCompiler compiler = ToolProvider.getSystemJavaCompiler();
        final List<String> failures = new ArrayList<>();
        final List<String> skipped = new ArrayList<>();
        for (final Object item : results) {
            final Map<?, ?> result = (Map<?, ?>) item;
            final String output = (String) result.get("output");
            final String message = output == null ? "format returned no text" : parse(compiler, output);
            if (message == null) continue;
            final String id = result.get("id") + " " + Json.write(result.get("options"));
            if (output != null && parse(compiler, (String) result.get("input")) != null)
                skipped.add("skipped, the input is rejected too: " + id + "\n  " + message);
            else
                failures.add("failed: " + id + "\n" + output + "\n  " + message);
        }
        System.out.println("java: " + results.size() + " outputs, " + failures.size() + " failed, " + skipped.size() + " skipped");
        failures.forEach(System.out::println);
        skipped.forEach(System.out::println);
        if (!failures.isEmpty()) System.exit(1);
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
