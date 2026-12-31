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

// Parses each formatted go output with go/parser.ParseExpr and reports every output it rejects. An output whose
// input ParseExpr rejects as well is listed as skipped, not failed, since formatting cannot make an invalid query
// valid.
// Usage: go run . <go.json>
package main

import (
	"encoding/json"
	"fmt"
	"go/parser"
	"os"
)

type result struct {
	ID      string          `json:"id"`
	Input   string          `json:"input"`
	Options json.RawMessage `json:"options"`
	Output  *string         `json:"output"`
}

func main() {
	data, err := os.ReadFile(os.Args[1])
	if err != nil {
		fmt.Println(err)
		os.Exit(2)
	}
	var results []result
	if err := json.Unmarshal(data, &results); err != nil {
		fmt.Println(err)
		os.Exit(2)
	}
	type failure struct {
		result
		message string
	}
	var failures, skipped []failure
	for _, r := range results {
		if r.Output == nil {
			failures = append(failures, failure{r, "format returned no text"})
			continue
		}
		if _, err := parser.ParseExpr(*r.Output); err != nil {
			if _, inputErr := parser.ParseExpr(r.Input); inputErr != nil {
				skipped = append(skipped, failure{r, err.Error()})
			} else {
				failures = append(failures, failure{r, err.Error()})
			}
		}
	}
	fmt.Printf("go: %d outputs, %d failed, %d skipped\n", len(results), len(failures), len(skipped))
	for _, f := range failures {
		output := "null"
		if f.Output != nil {
			output = *f.Output
		}
		fmt.Printf("failed: %s %s\n%s\n  %s\n", f.ID, f.Options, output, f.message)
	}
	for _, f := range skipped {
		fmt.Printf("skipped, the input is rejected too: %s %s\n  %s\n", f.ID, f.Options, f.message)
	}
	if len(failures) > 0 {
		os.Exit(1)
	}
}
