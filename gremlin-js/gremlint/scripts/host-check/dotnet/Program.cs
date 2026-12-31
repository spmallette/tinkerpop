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
// reports every output Roslyn reports an error for. An output whose input Roslyn rejects as well is listed as skipped,
// not failed, since formatting cannot make an invalid query valid. Usage: dotnet run --project <dir> -- <dotnet.json>

using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;

var results = JsonDocument.Parse(File.ReadAllText(args[0])).RootElement;
var failures = new List<string>();
var skipped = new List<string>();
foreach (var result in results.EnumerateArray())
{
    var output = result.GetProperty("output");
    var text = output.ValueKind == JsonValueKind.Null ? null : output.GetString()!;
    var message = text == null ? "format returned no text" : Parse(text);
    if (message == null) continue;
    var id = $"{result.GetProperty("id").GetString()} {result.GetProperty("options").GetRawText()}";
    if (text != null && Parse(result.GetProperty("input").GetString()!) != null)
        skipped.Add($"skipped, the input is rejected too: {id}\n  {message}");
    else
        failures.Add($"failed: {id}\n{text ?? "null"}\n  {message}");
}

Console.WriteLine($"dotnet: {results.GetArrayLength()} outputs, {failures.Count} failed, {skipped.Count} skipped");
failures.ForEach(Console.WriteLine);
skipped.ForEach(Console.WriteLine);
return failures.Count > 0 ? 1 : 0;

// Returns Roslyn's first error for the text, or null when it parses.
static string? Parse(string text)
{
    var body = Regex.Replace(text, @";\s*$", "");
    var source = "async System.Threading.Tasks.Task Q() { object q = " + body + "\n; }\n";
    var error = CSharpSyntaxTree.ParseText(source).GetDiagnostics()
        .FirstOrDefault(d => d.Severity == DiagnosticSeverity.Error);
    return error?.ToString();
}
