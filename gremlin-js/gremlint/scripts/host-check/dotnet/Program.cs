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

// Parses each formatted dotnet output with Roslyn as the initializer of a local variable in an async method and
// reports every output Roslyn reports an error for. A translations.json entry listed in known-rejections.json is a
// known corpus rejection when both its output and its input are rejected; it is reported with the parser's message
// and does not fail the run. Any other rejected output fails the run, and so does a listed entry whose input or output
// parses or that is no longer in the corpus.
// Usage: dotnet run --project <dir> -- <dotnet.json> <known-rejections.json>

using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;

const string Flavor = "dotnet";

var results = JsonDocument.Parse(File.ReadAllText(args[0])).RootElement;
var known = JsonDocument.Parse(File.ReadAllText(args[1])).RootElement.EnumerateArray()
    .Where(k => k.GetProperty("flavor").GetString() == Flavor)
    .ToDictionary(k => Entry(k), k => k.GetProperty("reason").GetString()!);
var failures = new List<string>();
var rejections = new List<string>();
var present = new HashSet<string>();
foreach (var result in results.EnumerateArray())
{
    var output = result.GetProperty("output");
    var text = output.ValueKind == JsonValueKind.Null ? null : output.GetString()!;
    var label = $"{result.GetProperty("id").GetString()} {result.GetProperty("options").GetRawText()}";
    var entry = Entry(result);
    present.Add(entry);
    if (text == null)
    {
        failures.Add($"failed: {label}\n  format returned no text");
        continue;
    }
    var message = Parse(text);
    if (!known.TryGetValue(entry, out var reason))
    {
        if (message != null) failures.Add($"failed: {label}\n{text}\n  {message}");
    }
    else if (message == null)
        failures.Add($"failed: {label} is listed in known-rejections.json, but its output parses");
    else if (Parse(result.GetProperty("input").GetString()!) == null)
        failures.Add($"failed: {label}\n{text}\n  {message}\n  listed in known-rejections.json, but its input parses");
    else
        rejections.Add($"known corpus rejection: {label}\n  {message}\n  {reason}");
}
foreach (var entry in known.Keys.Where(e => !present.Contains(e)))
    failures.Add($"failed: translations.json {Flavor} {entry} is listed in known-rejections.json, but is no longer in the corpus");

Console.WriteLine($"{Flavor}: {results.GetArrayLength()} outputs, {failures.Count} failed, {rejections.Count} known-rejected");
failures.ForEach(Console.WriteLine);
rejections.ForEach(Console.WriteLine);
return failures.Count > 0 ? 1 : 0;

// The translations.json entry of a result or a record, written as [scenario] #index.
static string Entry(JsonElement e) => $"[{e.GetProperty("scenario")}] #{e.GetProperty("index")}";

// Returns Roslyn's first error for the text, or null when it parses.
static string? Parse(string text)
{
    var body = Regex.Replace(text, @";\s*$", "");
    var source = "async System.Threading.Tasks.Task Q() { object q = " + body + "\n; }\n";
    var error = CSharpSyntaxTree.ParseText(source).GetDiagnostics()
        .FirstOrDefault(d => d.Severity == DiagnosticSeverity.Error);
    return error?.ToString();
}
