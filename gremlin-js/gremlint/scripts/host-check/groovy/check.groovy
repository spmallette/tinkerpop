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

/**
 * Compiles each formatted groovy output to the CONVERSION phase as the right-hand side of `def q =` and reports
 * every output Groovy rejects. An output whose input Groovy rejects as well is listed as skipped, not failed, since
 * formatting cannot make an invalid query valid. Usage: groovy check.groovy <groovy.json>
 */

import groovy.json.JsonOutput
import groovy.json.JsonSlurper
import org.codehaus.groovy.control.CompilationFailedException
import org.codehaus.groovy.control.CompilationUnit
import org.codehaus.groovy.control.Phases

/** Returns Groovy's first error for the text, or null when it compiles. */
String parse(String text) {
    def unit = new CompilationUnit()
    unit.addSource('Q.groovy', 'def q = ' + text.replaceFirst(/;\s*$/, ''))
    try {
        unit.compile(Phases.CONVERSION)
        return null
    } catch (CompilationFailedException e) {
        return e.message.readLines().find { it.trim() && !it.startsWith('startup failed') } ?: e.message
    }
}

def results = new JsonSlurper().parse(new File(args[0]), 'UTF-8')
def failures = []
def skipped = []
results.each { result ->
    def output = result.output
    String message = output == null ? 'format returned no text' : parse(output)
    if (message == null) return
    def id = "${result.id} ${JsonOutput.toJson(result.options)}"
    if (output != null && parse(result.input) != null) skipped << "skipped, the input is rejected too: ${id}\n  ${message}"
    else failures << "failed: ${id}\n${output}\n  ${message}"
}

println "groovy: ${results.size()} outputs, ${failures.size()} failed, ${skipped.size()} skipped"
failures.each { println it }
skipped.each { println it }
if (failures) System.exit(1)
