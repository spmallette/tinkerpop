/*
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
*/

// Parses each formatted go output with go/parser.ParseExpr and reports every output it rejects. A translations.json
// entry listed in known-rejections.json is a known corpus rejection when both its output and its input are rejected;
// it is reported with the parser's message and does not fail the run. Any other rejected output fails the run, and so
// does a listed entry whose input or output parses or that is no longer in the corpus.
// Usage: go run . <go.json> <known-rejections.json>
package main

import (
	"encoding/json"
	"fmt"
	"go/parser"
	"os"
)

const flavor = "go"

type result struct {
	ID       string          `json:"id"`
	Scenario *string         `json:"scenario"`
	Index    *int            `json:"index"`
	Input    string          `json:"input"`
	Options  json.RawMessage `json:"options"`
	Output   *string         `json:"output"`
}

type knownRejection struct {
	Flavor   string `json:"flavor"`
	Scenario string `json:"scenario"`
	Index    int    `json:"index"`
	Reason   string `json:"reason"`
}

type entry struct {
	scenario string
	index    int
}

func read(path string, v any) {
	data, err := os.ReadFile(path)
	if err == nil {
		err = json.Unmarshal(data, v)
	}
	if err != nil {
		fmt.Println(err)
		os.Exit(2)
	}
}

func main() {
	var results []result
	read(os.Args[1], &results)
	var records []knownRejection
	read(os.Args[2], &records)
	known := map[entry]knownRejection{}
	for _, k := range records {
		if k.Flavor == flavor {
			known[entry{k.Scenario, k.Index}] = k
		}
	}
	var failures, rejections []string
	present := map[entry]bool{}
	for _, r := range results {
		label := fmt.Sprintf("%s %s", r.ID, r.Options)
		var listed *knownRejection
		if r.Scenario != nil && r.Index != nil {
			e := entry{*r.Scenario, *r.Index}
			present[e] = true
			if k, ok := known[e]; ok {
				listed = &k
			}
		}
		if r.Output == nil {
			failures = append(failures, fmt.Sprintf("failed: %s\n  format returned no text", label))
			continue
		}
		_, err := parser.ParseExpr(*r.Output)
		switch {
		case listed == nil:
			if err != nil {
				failures = append(failures, fmt.Sprintf("failed: %s\n%s\n  %s", label, *r.Output, err))
			}
		case err == nil:
			failures = append(failures, fmt.Sprintf("failed: %s is listed in known-rejections.json, but its output parses", label))
		default:
			if _, inputErr := parser.ParseExpr(r.Input); inputErr == nil {
				failures = append(failures, fmt.Sprintf(
					"failed: %s\n%s\n  %s\n  listed in known-rejections.json, but its input parses", label, *r.Output, err))
			} else {
				rejections = append(rejections, fmt.Sprintf("known corpus rejection: %s\n  %s\n  %s", label, err, listed.Reason))
			}
		}
	}
	for _, k := range records {
		if k.Flavor == flavor && !present[entry{k.Scenario, k.Index}] {
			failures = append(failures, fmt.Sprintf(
				"failed: translations.json %s [%s] #%d is listed in known-rejections.json, but is no longer in the corpus",
				flavor, k.Scenario, k.Index))
		}
	}
	fmt.Printf("%s: %d outputs, %d failed, %d known-rejected\n", flavor, len(results), len(failures), len(rejections))
	for _, line := range append(failures, rejections...) {
		fmt.Println(line)
	}
	if len(failures) > 0 {
		os.Exit(1)
	}
}
